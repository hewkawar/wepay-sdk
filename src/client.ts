import { inspect } from 'node:util';
import {
  WEPAY_DEFAULT_BASE_URL,
  WEPAY_DEFAULT_CASHCARD_REF1,
  WEPAY_JSON_PATH,
  WEPAY_REFUND_PATH,
} from './constants.js';
import {
  WePayApiError,
  WePayParseError,
  WePayRefundError,
  WePayValidationError,
} from './errors.js';
import { isRecord, resolveFetch, resolveTimeoutMs, sendHttpRequest } from './http.js';
import {
  getServiceCatalog as fetchServiceCatalog,
  inquireOneOnePayment as fetchOneOnePayment,
  inquireRazerPayment as fetchRazerPayment,
} from './public.js';
import type {
  BalanceInquiryResult,
  BillPayParams,
  CashCardParams,
  CreatePaymentParams,
  CreatePaymentResult,
  GameTopupParams,
  GetPaymentOutputResult,
  MobileTopupParams,
  OptionalRespUrl,
  PayeeInfoParams,
  PayeeInfoResult,
  PayeeRefSpec,
  PaymentCallbackPayload,
  RawApiErrorResponse,
  RawBalanceInquiryResponse,
  RawCreatePaymentResponse,
  RawGetPaymentOutputResponse,
  RawPayeeInfoResponse,
  RawPayeeRefSpec,
  RequestOptions,
  RequestRefundParams,
  RequestRefundResult,
  RequiredRespUrl,
  VerifyPaymentCallbackResult,
  WePayCatalog,
  WePayClientOptions,
  WePayFetch,
  WePayOrderInquiryResult,
  WePayPublicRequestOptions,
  WePayRespUrlMode,
} from './types.js';
import {
  assertHttpUrl,
  formatDiscountValidation,
  formatPaymentAmount,
  hashPasswordMd5,
  isValidDestRef,
  parseRefundResponse,
} from './utils.js';
import { parsePaymentCallback } from './webhooks.js';

function mapRefSpec(raw: RawPayeeRefSpec | undefined): PayeeRefSpec {
  return {
    title: raw?.title ?? null,
    minLength: raw?.min_length ?? null,
    maxLength: raw?.max_length ?? null,
  };
}

/**
 * Client หลักสำหรับเชื่อมต่อ wePAY API (`client_api.json.php`, `mtopup_refund_api.php`,
 * และ Endpoint สาธารณะ `comp_export.php?json` / `Inquiry/*`)
 *
 * หมายเหตุ: ระบบ wePAY รองรับคำขอสูงสุดไม่เกิน 4 requests ต่อวินาที (`WEPAY_MAX_REQUESTS_PER_SECOND`)
 */
class WePayClientImpl<TRespUrl extends WePayRespUrlMode = RequiredRespUrl> {
  readonly #username: string;
  readonly #secretValue: string;
  readonly #usernameField: string;
  readonly #passwordField: string;
  readonly #baseUrl: string;
  readonly #jsonEndpoint: string;
  readonly #refundEndpoint: string;
  readonly #defaultRespUrl: string | undefined;
  readonly #timeoutMs: number;
  readonly #fetchImpl: WePayFetch;
  readonly #headers: Record<string, string>;
  readonly #payeeInfoAsBoolean: boolean;
  readonly #validateInputs: boolean;
  readonly #cashcardRef1: string;

  constructor(options: WePayClientOptions) {
    this.#validateInputs = options.validateInputs ?? true;

    if (!options.username || !options.username.trim()) {
      throw new WePayValidationError('username is required', 'username');
    }

    const authMode = options.authMode ?? 'password_hash';
    const shouldHash = options.hashPassword ?? authMode === 'password_hash';

    this.#username = options.username;
    this.#usernameField = options.usernameField ?? 'username';
    this.#passwordField =
      options.passwordField ?? (authMode === 'password_hash' ? 'password_hash' : 'password');

    if ('passwordHash' in options && options.passwordHash !== undefined) {
      if (authMode === 'password' && options.hashPassword === undefined) {
        throw new WePayValidationError(
          'cannot use passwordHash with authMode "password"; provide raw password instead',
          'passwordHash',
        );
      }
      if (!options.passwordHash.trim()) {
        throw new WePayValidationError('passwordHash is required', 'passwordHash');
      }
      this.#secretValue = options.passwordHash.trim();
    } else if ('password' in options && options.password !== undefined) {
      if (!options.password) {
        throw new WePayValidationError('password is required', 'password');
      }
      this.#secretValue = shouldHash ? hashPasswordMd5(options.password) : options.password;
    } else {
      throw new WePayValidationError('either password or passwordHash is required', 'password');
    }

    const baseUrl = (options.baseUrl ?? WEPAY_DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.#baseUrl = baseUrl;
    this.#jsonEndpoint = options.jsonEndpoint ?? `${baseUrl}${WEPAY_JSON_PATH}`;
    this.#refundEndpoint = options.refundEndpoint ?? `${baseUrl}${WEPAY_REFUND_PATH}`;

    if (this.#validateInputs) {
      assertHttpUrl(this.#baseUrl, 'baseUrl');
      assertHttpUrl(this.#jsonEndpoint, 'jsonEndpoint');
      assertHttpUrl(this.#refundEndpoint, 'refundEndpoint');
      if (options.defaultRespUrl !== undefined) {
        assertHttpUrl(options.defaultRespUrl, 'defaultRespUrl');
      }
    }

    const timeoutMs = resolveTimeoutMs(options.timeoutMs);
    const fetchImpl = resolveFetch(options.fetch);

    this.#defaultRespUrl = options.defaultRespUrl;
    this.#timeoutMs = timeoutMs;
    this.#fetchImpl = fetchImpl;
    this.#headers = options.headers ? { ...options.headers } : {};
    this.#payeeInfoAsBoolean = options.payeeInfoAsBoolean ?? false;
    this.#cashcardRef1 = options.cashcardRef1 ?? WEPAY_DEFAULT_CASHCARD_REF1;
  }

  /** ป้องกันการรั่วไหลของรหัสผ่านเมื่อถูก inspect หรือ log */
  [inspect.custom](): string {
    return this.toString();
  }

  toJSON(): Record<string, string> {
    return {
      username: this.#username,
      jsonEndpoint: this.#jsonEndpoint,
      refundEndpoint: this.#refundEndpoint,
    };
  }

  toString(): string {
    return `WePayClient(username=${this.#username}, endpoint=${this.#jsonEndpoint})`;
  }

  /** หัวข้อ 1: ตรวจสอบยอดเงินคงเหลือในบัญชี (`balance_inquiry`) */
  async getBalance(options?: RequestOptions): Promise<BalanceInquiryResult> {
    const raw = await this.#postJson<RawBalanceInquiryResponse>(
      { type: 'balance_inquiry' },
      options,
    );
    const ledgerBalance = String(raw.ledger_balance);
    const availableBalance = String(raw.available_balance);
    return {
      code: '00000',
      ledgerBalance,
      availableBalance,
      ledgerBalanceNumber: Number(ledgerBalance),
      availableBalanceNumber: Number(availableBalance),
      raw,
    };
  }

  /** หัวข้อ 2: ตรวจสอบข้อมูลและเงื่อนไขของบริการที่รับชำระ (`payee_info`) */
  async getPayeeInfo(
    params: PayeeInfoParams,
    options?: RequestOptions,
  ): Promise<PayeeInfoResult> {
    if (this.#validateInputs && !params.payToCompany.trim()) {
      throw new WePayValidationError('payToCompany is required', 'payToCompany');
    }

    const raw = await this.#postJson<RawPayeeInfoResponse>(
      {
        type: params.type,
        pay_to_company: params.payToCompany,
        payee_info: this.#payeeInfoAsBoolean ? true : 'true',
      },
      options,
    );

    return {
      code: '00000',
      serviceName: raw.service_name,
      discount: Number(raw.discount),
      fee: Number(raw.fee),
      refs: {
        ref1: mapRefSpec(raw.ref1),
        ref2: mapRefSpec(raw.ref2),
        ref3: mapRefSpec(raw.ref3),
        ref4: mapRefSpec(raw.ref4),
        ref5: mapRefSpec(raw.ref5),
        ref6: mapRefSpec(raw.ref6),
      },
      sofMin: raw.sof_min ?? null,
      sofMax: raw.sof_max ?? null,
      sofDefinedAmounts: Array.isArray(raw.sof_defined_amounts)
        ? raw.sof_defined_amounts.map(Number)
        : [],
      raw,
    };
  }

  /**
   * หัวข้อ 3: ส่งคำขอชำระเงิน / เติมเงินมือถือ / ซื้อบัตรเงินสด / เติมเงินเกมออนไลน์
   *
   * หมายเหตุ: การได้ `code: '00000'` หมายถึง wePAY รับรายการเข้าคิวแล้วเท่านั้น
   * ผลสำเร็จจริงจะส่งกลับมาทาง Callback URL (`respUrl`) ใน 1-5 นาที
   */
  async createPayment(
    params: CreatePaymentParams<TRespUrl>,
    options?: RequestOptions,
  ): Promise<CreatePaymentResult> {
    const respUrl = this.#resolveRespUrl(params.respUrl);
    const amount = this.#validateInputs
      ? formatPaymentAmount(params.payToAmount, 'payToAmount')
      : String(params.payToAmount);

    if (this.#validateInputs) {
      if (!isValidDestRef(params.destRef)) {
        throw new WePayValidationError(
          'destRef must be 1-20 ASCII alphanumeric characters (a-z, A-Z, 0-9)',
          'destRef',
        );
      }
      if (!params.payToCompany.trim()) {
        throw new WePayValidationError('payToCompany is required', 'payToCompany');
      }
    }

    const ref1 =
      params.type === 'cashcard' ? (params.payToRef1 ?? this.#cashcardRef1) : params.payToRef1;

    if (this.#validateInputs && !ref1.trim()) {
      throw new WePayValidationError('payToRef1 is required', 'payToRef1');
    }

    const payload: Record<string, unknown> = {
      resp_url: respUrl,
      dest_ref: params.destRef,
      type: params.type,
      pay_to_amount: amount,
      pay_to_company: params.payToCompany,
      pay_to_ref1: ref1,
    };

    if (params.payToRef2 !== undefined) {
      payload['pay_to_ref2'] = params.payToRef2;
    }
    if (params.payToRef3 !== undefined) {
      payload['pay_to_ref3'] = params.payToRef3;
    }
    if (params.discountValidation !== undefined) {
      payload['discount_validation'] = this.#validateInputs
        ? formatDiscountValidation(params.discountValidation)
        : params.discountValidation;
    }

    if (params.type === 'billpay' && params.payToBarcode1 !== undefined) {
      payload['pay_to_barcode1'] = params.payToBarcode1;
    }

    if ((params.type === 'billpay' || params.type === 'gtopup') && params.extraRefs) {
      for (const [key, value] of Object.entries(params.extraRefs)) {
        if (value !== undefined) {
          payload[key] = value;
        }
      }
    }

    const raw = await this.#postJson<RawCreatePaymentResponse>(payload, options);
    const transactionId = String(raw.transaction_id);

    return {
      code: '00000',
      billId: Number(raw.bill_id),
      transactionId,
      transactionIdNumber: Number(transactionId),
      queueId: Number(raw.queue_id),
      totalAmount: Number(raw.total_amount),
      balance: Number(raw.balance),
      raw,
    };
  }

  /** ตัวช่วยสำหรับชำระใบแจ้งหนี้ (`type: 'billpay'`) */
  payBill(
    params: Omit<BillPayParams, 'type'> & TRespUrl,
    options?: RequestOptions,
  ): Promise<CreatePaymentResult> {
    return this.createPayment(
      { ...params, type: 'billpay' } as CreatePaymentParams<TRespUrl>,
      options,
    );
  }

  /** ตัวช่วยสำหรับเติมเงินมือถือ (`type: 'mtopup'`) */
  topupMobile(
    params: Omit<MobileTopupParams, 'type'> & TRespUrl,
    options?: RequestOptions,
  ): Promise<CreatePaymentResult> {
    return this.createPayment(
      { ...params, type: 'mtopup' } as CreatePaymentParams<TRespUrl>,
      options,
    );
  }

  /** ตัวช่วยสำหรับซื้อบัตรเงินสด (`type: 'cashcard'`, ตั้งค่า `pay_to_ref1` เริ่มต้นเป็น `'0000000000'`) */
  buyCashCard(
    params: Omit<CashCardParams, 'type'> & TRespUrl,
    options?: RequestOptions,
  ): Promise<CreatePaymentResult> {
    return this.createPayment(
      { ...params, type: 'cashcard' } as CreatePaymentParams<TRespUrl>,
      options,
    );
  }

  /** ตัวช่วยสำหรับเติมเงินเกมออนไลน์ (`type: 'gtopup'`) */
  topupGame(
    params: Omit<GameTopupParams, 'type'> & TRespUrl,
    options?: RequestOptions,
  ): Promise<CreatePaymentResult> {
    return this.createPayment(
      { ...params, type: 'gtopup' } as CreatePaymentParams<TRespUrl>,
      options,
    );
  }

  /** หัวข้อ 5: ส่งคำขอดึงเงินคืนจากการเติมเงินมือถือผิดพลาด (`mtopup_refund_api.php`) */
  async requestRefund(
    params: RequestRefundParams<TRespUrl>,
    options?: RequestOptions,
  ): Promise<RequestRefundResult> {
    const respUrl = this.#resolveRespUrl(params.respUrl);
    const transactionId = String(params.transactionId).trim();

    if (this.#validateInputs) {
      if (!transactionId) {
        throw new WePayValidationError('transactionId is required', 'transactionId');
      }
      if (!isValidDestRef(params.destRef)) {
        throw new WePayValidationError(
          'destRef must be 1-20 ASCII alphanumeric characters (a-z, A-Z, 0-9)',
          'destRef',
        );
      }
      if (!params.payToCompany.trim()) {
        throw new WePayValidationError('payToCompany is required', 'payToCompany');
      }
    }

    const form = new URLSearchParams();
    form.set('transaction_id', transactionId);
    form.set(this.#usernameField, this.#username);
    form.set(this.#passwordField, this.#secretValue);
    form.set('resp_url', respUrl);
    form.set('dest_ref', params.destRef);
    form.set('pay_to_company', params.payToCompany);
    if (params.newMsisdn !== undefined && params.newMsisdn !== '') {
      form.set('new_msisdn', params.newMsisdn);
    }

    const rawText = await this.#sendRequest(
      this.#refundEndpoint,
      'application/x-www-form-urlencoded',
      form.toString(),
      options,
    );

    const parsed = parseRefundResponse(rawText);
    if (!parsed.ok) {
      throw new WePayRefundError(parsed.raw);
    }

    return { refundId: parsed.refundId, raw: parsed.raw };
  }

  /**
   * หัวข้อ 7: ขอข้อมูลผลการชำระเงินย้อนหลัง (`get_output`)
   *
   * หมายเหตุ: ไม่รวมการเปลี่ยนแปลงสถานะที่เกิดภายหลังจากการดึงเงินคืน
   */
  async getPaymentOutput(
    transactionId: string | number,
    options?: RequestOptions,
  ): Promise<GetPaymentOutputResult> {
    const txId = String(transactionId).trim();
    if (this.#validateInputs && !txId) {
      throw new WePayValidationError('transactionId is required', 'transactionId');
    }

    const raw = await this.#postJson<RawGetPaymentOutputResponse>(
      {
        type: 'get_output',
        transaction_id: txId,
      },
      options,
    );

    if (typeof raw.output !== 'string') {
      throw new WePayParseError('get_output response is missing string "output" field', JSON.stringify(raw));
    }

    return {
      code: '00000',
      rawOutput: raw.output,
      output: parsePaymentCallback(raw.output),
      raw,
    };
  }

  /**
   * ตรวจสอบความตรงกันของ Payment Callback โดยเรียก `get_output` ยืนยันซ้ำกับ wePAY
   * (เหมาะสำหรับเสริมความปลอดภัยเนื่องจากเอกสาร wePAY ไม่ได้ระบุ Callback Signature)
   */
  async verifyPaymentCallback(
    callback: PaymentCallbackPayload,
    options?: RequestOptions,
  ): Promise<VerifyPaymentCallbackResult> {
    const { output: remote, rawOutput } = await this.getPaymentOutput(
      callback.transactionId,
      options,
    );

    if (remote.destRef !== callback.destRef) {
      return { verified: false, reason: 'destRef mismatch', remote, rawOutput };
    }
    if (remote.transactionId !== callback.transactionId) {
      return { verified: false, reason: 'transactionId mismatch', remote, rawOutput };
    }
    if (remote.status !== callback.status) {
      return { verified: false, reason: 'status mismatch', remote, rawOutput };
    }
    if (callback.cashcardRef1 !== remote.cashcardRef1 || callback.cashcardRef2 !== remote.cashcardRef2) {
      return { verified: false, reason: 'cashcard credentials mismatch', remote, rawOutput };
    }

    return { verified: true, remote, rawOutput };
  }

  /** ดึงรายชื่อบริการ ราคา รายการเซิร์ฟเวอร์เกม และสถานะ `product_availability` จาก `comp_export.php?json` */
  getServiceCatalog(options?: RequestOptions): Promise<WePayCatalog> {
    return fetchServiceCatalog(this.#buildPublicOptions(options));
  }

  /** ตรวจสอบยอดเงินคำสั่งซื้อ RazerPayment (`Inquiry/RazerPayment.php?ref1=<orderId>`) */
  inquireRazerPayment<TData = Record<string, unknown>>(
    orderId: string,
    options?: RequestOptions,
  ): Promise<WePayOrderInquiryResult<TData>> {
    return fetchRazerPayment<TData>(orderId, this.#buildPublicOptions(options));
  }

  /** ตรวจสอบยอดเงินคำสั่งซื้อ OneOnePayment (`Inquiry/OneOnePayment.php?ref1=<orderToken>`) */
  inquireOneOnePayment<TData = Record<string, unknown>>(
    orderToken: string,
    options?: RequestOptions,
  ): Promise<WePayOrderInquiryResult<TData>> {
    return fetchOneOnePayment<TData>(orderToken, this.#buildPublicOptions(options));
  }

  #buildPublicOptions(options?: RequestOptions): WePayPublicRequestOptions {
    const merged = new Headers(this.#headers);
    if (options?.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        merged.set(key, value);
      }
    }
    const headers: Record<string, string> = {};
    merged.forEach((value, key) => {
      headers[key] = value;
    });

    return {
      baseUrl: this.#baseUrl,
      fetch: this.#fetchImpl,
      timeoutMs: options?.timeoutMs ?? this.#timeoutMs,
      signal: options?.signal,
      headers,
    };
  }

  #resolveRespUrl(respUrl: string | undefined): string {
    const resolved = respUrl ?? this.#defaultRespUrl;
    if (!resolved) {
      throw new WePayValidationError(
        'respUrl is required when defaultRespUrl is not configured',
        'respUrl',
      );
    }
    return this.#validateInputs ? assertHttpUrl(resolved, 'respUrl') : resolved;
  }

  async #postJson<TResponse extends { code: '00000' }>(
    payload: Record<string, unknown>,
    options?: RequestOptions,
  ): Promise<TResponse> {
    const body = JSON.stringify({
      [this.#usernameField]: this.#username,
      [this.#passwordField]: this.#secretValue,
      ...payload,
    });

    const rawText = await this.#sendRequest(
      this.#jsonEndpoint,
      'application/json',
      body,
      options,
    );

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      throw new WePayParseError('Failed to parse JSON response from wePAY', rawText, {
        cause: error,
      });
    }

    if (!isRecord(parsed) || typeof parsed['code'] !== 'string') {
      throw new WePayParseError('wePAY JSON response is missing string "code" field', rawText);
    }

    if (parsed['code'] !== '00000') {
      throw new WePayApiError(parsed as RawApiErrorResponse);
    }

    return parsed as TResponse;
  }

  #sendRequest(
    endpoint: string,
    contentType: string,
    body: string,
    options?: RequestOptions,
  ): Promise<string> {
    return sendHttpRequest({
      url: endpoint,
      method: 'POST',
      fetchImpl: this.#fetchImpl,
      timeoutMs: options?.timeoutMs ?? this.#timeoutMs,
      signal: options?.signal,
      baseHeaders: this.#headers,
      headers: options?.headers,
      contentType,
      body,
    });
  }
}

export type WePayClient<TRespUrl extends WePayRespUrlMode = RequiredRespUrl> =
  WePayClientImpl<TRespUrl>;

export interface WePayClientConstructor {
  new (options: WePayClientOptions & { defaultRespUrl: string }): WePayClient<OptionalRespUrl>;
  new (options: WePayClientOptions & { defaultRespUrl?: undefined }): WePayClient<RequiredRespUrl>;
  new (options: WePayClientOptions): WePayClient<RequiredRespUrl>;
  readonly prototype: WePayClient;
}

export const WePayClient: WePayClientConstructor = WePayClientImpl as unknown as WePayClientConstructor;

/** ฟังก์ชันโรงงาน (factory) สำหรับสร้าง `WePayClient` พร้อมบังคับ/ผ่อนปรน `respUrl` ตาม `defaultRespUrl` */
export function createWePayClient(
  options: WePayClientOptions & { defaultRespUrl: string },
): WePayClient<OptionalRespUrl>;
export function createWePayClient(
  options: WePayClientOptions & { defaultRespUrl?: undefined },
): WePayClient<RequiredRespUrl>;
export function createWePayClient(options: WePayClientOptions): WePayClient<RequiredRespUrl>;
export function createWePayClient(options: WePayClientOptions): WePayClient {
  return new WePayClient(options);
}
