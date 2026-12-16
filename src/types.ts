import type { WePayError } from './errors.js';

/**
 * ประเภทบริการที่ wePAY รองรับ (หัวข้อ 2 และ 3)
 *
 * หมายเหตุ: ตารางพารามิเตอร์ใน PDF ฉบับ 27 ส.ค. 2569 ระบุ `mtopup`, `cashcard`, `gtopup`
 * แต่ยังคงมีตัวอย่าง `billpay` (หน้า 7) และหมวด `billpay` ใน `comp_export.php?json`
 */
export type WePayServiceType = 'billpay' | 'mtopup' | 'cashcard' | 'gtopup';

/** รหัสบริการ (`pay_to_company`) ตัวอย่างที่ปรากฏในเอกสาร PDF ต้นฉบับ */
export type WePayKnownCompanyCode =
  | 'MEA'
  | 'PEA'
  | '12CALL'
  | 'TRMV'
  | 'TMVH'
  | 'HAPPY'
  | 'TMN';

/** รหัสบริการ (`pay_to_company`) รองรับทั้ง autocomplete และรหัสอื่นของ wePAY */
export type WePayCompanyCode = WePayKnownCompanyCode | (string & {});

/** รหัสสถานะผลการทำรายการใน Payment Callback (2 = สำเร็จ, 4 = ล้มเหลว) */
export type WePayPaymentStatus = 2 | 4;

/** รูปแบบการส่งรหัสผ่าน (PDF ฉบับ 27 ส.ค. 2569 ใช้ `password_hash = MD5(password)` ทั้งตารางและตัวอย่าง; คง `'password'` ไว้เผื่อบัญชี/เซิร์ฟเวอร์รุ่นเก่า) */
export type WePayAuthMode = 'password_hash' | 'password';

/** ชนิดของฟังก์ชัน `fetch` ที่รองรับการ inject (ค่าเริ่มต้นคือ `globalThis.fetch`) */
export type WePayFetch = typeof globalThis.fetch;

/** รหัสสถานะทั้งหมด 27 รหัสของ `client_api.json.php` (PDF หน้า 14) */
export type WePayStatusCode =
  | '00000'
  | '10001'
  | '10002'
  | '10003'
  | '10004'
  | '20001'
  | '20003'
  | '20004'
  | '20005'
  | '30001'
  | '30002'
  | '30003'
  | '30004'
  | '30005'
  | '30006'
  | '30007'
  | '30008'
  | '30009'
  | '30010'
  | '30011'
  | '30012'
  | '30013'
  | '30016'
  | '30017'
  | '30018'
  | '30019'
  | '30020';

/** รหัสข้อผิดพลาดทั้งหมด 16 รหัส (รูปแบบ `ERROR|...`) ของ `mtopup_refund_api.php` (PDF หน้า 10-11) */
export type WePayRefundErrorCode =
  | 'ERROR|ACCESS_DENIED'
  | 'ERROR|INVALID_USERNAME'
  | 'ERROR|INCORRECT_USERNAME'
  | 'ERROR|INVALID_PASSWORD'
  | 'ERROR|INCORRECT_PASSWORD'
  | 'ERROR|NOT_ALLOWED_API'
  | 'ERROR|INVALID_RESP_URL'
  | 'ERROR|INVALID_DEST_REF'
  | 'ERROR|INVALID_COMPANY'
  | 'ERROR|THIS_COMPANY_DOES_NOT_ALLOW_REFUND'
  | 'ERROR|THIS_COMPANY_REQUIRES_NEW_MSISDN'
  | 'ERROR|INVALID_TRANSACTION_ID'
  | 'ERROR|TRANSACTION_NOT_FOUND'
  | 'ERROR|TRANSACTION_IS_BEING_PROCESSED'
  | 'ERROR|TRANSACTION_IS_NOT_SUCCESS'
  | 'ERROR|EXCESS_THE_TIME_LIMIT';

export type WePayStatusCategory = 'success' | 'internal' | 'auth' | 'validation';

export interface WePayStatusCodeInfo {
  readonly code: WePayStatusCode;
  readonly category: WePayStatusCategory;
  readonly descriptionTh: string;
  readonly descriptionEn: string;
  readonly note?: string;
}

export type WePayRefundErrorCategory = 'auth' | 'validation' | 'company' | 'transaction';

export interface WePayRefundErrorInfo {
  readonly code: WePayRefundErrorCode;
  readonly category: WePayRefundErrorCategory;
  readonly descriptionTh: string;
  readonly descriptionEn: string;
}

export type WePayAuthCredentials =
  | {
      /** Username ของคู่ค้าบนระบบ wePAY */
      username: string;
      /** รหัสผ่านปกติ (ระบบจะคำนวณ MD5 ให้อัตโนมัติเมื่อ `authMode` เป็น `'password_hash'`) */
      password: string;
      passwordHash?: never;
    }
  | {
      /** Username ของคู่ค้าบนระบบ wePAY */
      username: string;
      /** ค่า MD5 hash 32 ตัวอักษรที่คำนวณไว้ล่วงหน้า */
      passwordHash: string;
      password?: never;
    };

export type WePayClientOptions = WePayAuthCredentials & {
  /** โหมดการส่งรหัสผ่าน (ค่าเริ่มต้น: `'password_hash'` ตามตารางพารามิเตอร์ใน PDF) */
  authMode?: WePayAuthMode | undefined;
  /** ชื่อคีย์ username ใน payload (ค่าเริ่มต้น: `'username'`) */
  usernameField?: string | undefined;
  /** ชื่อคีย์รหัสผ่านใน payload (ค่าเริ่มต้นตาม `authMode`: `'password_hash'` หรือ `'password'`) */
  passwordField?: string | undefined;
  /** กำหนดว่าจะแฮช `password` ด้วย MD5 หรือไม่ (ค่าเริ่มต้นตาม `authMode`) */
  hashPassword?: boolean | undefined;
  /** Base URL ของ wePAY (ค่าเริ่มต้น: `'https://www.wepay.in.th'`) */
  baseUrl?: string | undefined;
  /** กำหนด URL เต็มของ JSON API endpoint เอง (ค่าเริ่มต้น: `${baseUrl}/client_api.json.php`) */
  jsonEndpoint?: string | undefined;
  /** กำหนด URL เต็มของ Refund API endpoint เอง (ค่าเริ่มต้น: `${baseUrl}/mtopup_refund_api.php`) */
  refundEndpoint?: string | undefined;
  /** Callback URL เริ่มต้น หากระบุไว้จะไม่ต้องส่ง `respUrl` ซ้ำในทุกคำขอ */
  defaultRespUrl?: string | undefined;
  /** Timeout เริ่มต้นเป็นมิลลิวินาที (ค่าเริ่มต้น: `30000`) */
  timeoutMs?: number | undefined;
  /** ฟังก์ชัน `fetch` แบบกำหนดเอง (ค่าเริ่มต้น: `globalThis.fetch`) */
  fetch?: WePayFetch | undefined;
  /** HTTP headers เพิ่มเติมที่จะส่งไปกับทุกคำขอ */
  headers?: Record<string, string> | undefined;
  /** ส่ง `payee_info` เป็น boolean `true` แทนสตริง `'true'` (ค่าเริ่มต้น: `false` ตามตัวอย่าง PDF หน้า 6) */
  payeeInfoAsBoolean?: boolean | undefined;
  /** ตรวจสอบรูปแบบข้อมูลฝั่ง client ก่อนยิงคำขอ (ค่าเริ่มต้น: `true`) */
  validateInputs?: boolean | undefined;
  /** ค่าเริ่มต้นของ `pay_to_ref1` สำหรับ `cashcard` (ค่าเริ่มต้น: `'0000000000'`) */
  cashcardRef1?: string | undefined;
};

export interface RequestOptions {
  /** AbortSignal สำหรับยกเลิกคำขอ */
  signal?: AbortSignal | undefined;
  /** Timeout เฉพาะคำขอนี้เป็นมิลลิวินาที */
  timeoutMs?: number | undefined;
  /** HTTP headers เพิ่มเติมเฉพาะคำขอนี้ */
  headers?: Record<string, string> | undefined;
}

/** ตัวเลือกสำหรับเรียก Endpoint สาธารณะของ wePAY ที่ไม่ต้องใช้ `username`/`password` */
export interface WePayPublicRequestOptions extends RequestOptions {
  /** Base URL ของ wePAY (ค่าเริ่มต้น: `'https://www.wepay.in.th'`) */
  baseUrl?: string | undefined;
  /** ฟังก์ชัน `fetch` แบบกำหนดเอง (ค่าเริ่มต้น: `globalThis.fetch`) */
  fetch?: WePayFetch | undefined;
}

export interface RequiredRespUrl {
  /** Callback URL สำหรับรับผลการทำรายการจาก wePAY */
  respUrl: string;
}

export interface OptionalRespUrl {
  /** Callback URL (หากไม่ระบุจะใช้ `defaultRespUrl` ของ client) */
  respUrl?: string | undefined;
}

export type WePayRespUrlMode = RequiredRespUrl | OptionalRespUrl;

// --- Section 1: Balance Inquiry ---

export interface RawBalanceInquiryResponse {
  code: '00000';
  /** ในตัวอย่าง PDF หน้า 5 ส่งกลับมาเป็น string */
  ledger_balance: string | number;
  /** ในตัวอย่าง PDF หน้า 5 ส่งกลับมาเป็น number */
  available_balance: string | number;
  [key: string]: unknown;
}

export interface BalanceInquiryResult {
  code: '00000';
  ledgerBalance: string;
  availableBalance: string;
  ledgerBalanceNumber: number;
  availableBalanceNumber: number;
  raw: RawBalanceInquiryResponse;
}

// --- Section 2: Payee Info ---

export interface PayeeInfoParams {
  type: WePayServiceType;
  payToCompany: WePayCompanyCode;
}

export interface RawPayeeRefSpec {
  title: string | null;
  min_length: number | null;
  max_length: number | null;
}

export interface PayeeRefSpec {
  title: string | null;
  minLength: number | null;
  maxLength: number | null;
}

export interface RawPayeeInfoResponse {
  code: '00000';
  service_name: string;
  discount: number;
  fee: number;
  ref1: RawPayeeRefSpec;
  ref2: RawPayeeRefSpec;
  ref3: RawPayeeRefSpec;
  ref4: RawPayeeRefSpec;
  ref5: RawPayeeRefSpec;
  ref6: RawPayeeRefSpec;
  sof_min: number | null;
  sof_max: number | null;
  sof_defined_amounts: number[];
  [key: string]: unknown;
}

export interface PayeeInfoResult {
  code: '00000';
  serviceName: string;
  discount: number;
  fee: number;
  refs: {
    ref1: PayeeRefSpec;
    ref2: PayeeRefSpec;
    ref3: PayeeRefSpec;
    ref4: PayeeRefSpec;
    ref5: PayeeRefSpec;
    ref6: PayeeRefSpec;
  };
  sofMin: number | null;
  sofMax: number | null;
  sofDefinedAmounts: number[];
  raw: RawPayeeInfoResponse;
}

// --- Section 3: Create Payment ---

export interface BasePaymentParams {
  /** รหัสอ้างอิงที่คู่ค้ากำหนด (`a-z`, `A-Z`, `0-9` ยาวไม่เกิน 20 ตัวอักษร และห้ามซ้ำ) */
  destRef: string;
  /** จำนวนเงินที่ต้องการชำระ เช่น `10`, `158.55`, `'1054.50'` */
  payToAmount: number | string;
  /** รหัสบริการที่ต้องการชำระ เช่น `'12CALL'`, `'TMN'`, `'FREEFIRE'`, `'TRMV'` */
  payToCompany: WePayCompanyCode;
  /** Reference 2 ที่ต้องการชำระ (Optional) */
  payToRef2?: string | undefined;
  /** Reference 3 ที่ต้องการชำระ (Optional) */
  payToRef3?: string | undefined;
  /** ค่าส่วนลดที่คาดหวัง (`discount_validation` เช่น `16`) — หากส่วนลดเปลี่ยน wePAY จะปฏิเสธรายการ (Optional) */
  discountValidation?: number | string | undefined;
}

export interface BillPayParams extends BasePaymentParams {
  type: 'billpay';
  payToRef1: string;
  payToBarcode1?: string | undefined;
  /** ตัวแปรเสริมสำหรับบริการที่ต้องส่ง `pay_to_ref4`-`pay_to_ref6` (หาก wePAY รองรับ) */
  extraRefs?: Partial<Record<'pay_to_ref4' | 'pay_to_ref5' | 'pay_to_ref6', string>> | undefined;
}

export interface MobileTopupParams extends BasePaymentParams {
  type: 'mtopup';
  /** หมายเลขโทรศัพท์ที่ต้องการเติมเงิน (ไม่ใส่ขีด เช่น `'0812345678'`) */
  payToRef1: string;
}

export interface CashCardParams extends BasePaymentParams {
  type: 'cashcard';
  /** หากไม่ระบุ ระบบจะส่งค่าเริ่มต้น `'0000000000'` ตามเอกสาร PDF หน้า 7 */
  payToRef1?: string | undefined;
}

export interface GameTopupParams extends BasePaymentParams {
  type: 'gtopup';
  /** รหัสผู้เล่น/ข้อมูลอ้างอิงตามเงื่อนไขของเกม (ตรวจรูปแบบและเซิร์ฟเวอร์ได้จาก `getServiceCatalog()`) */
  payToRef1: string;
  /** ตัวแปรเสริมสำหรับบริการที่ต้องส่ง `pay_to_ref4`-`pay_to_ref6` (หาก wePAY รองรับ) */
  extraRefs?: Partial<Record<'pay_to_ref4' | 'pay_to_ref5' | 'pay_to_ref6', string>> | undefined;
}

export type CreatePaymentParams<TRespUrl extends WePayRespUrlMode = RequiredRespUrl> =
  | (BillPayParams & TRespUrl)
  | (MobileTopupParams & TRespUrl)
  | (CashCardParams & TRespUrl)
  | (GameTopupParams & TRespUrl);

export interface RawCreatePaymentResponse {
  code: '00000';
  bill_id: number;
  transaction_id: number | string;
  queue_id: number;
  total_amount: number | string;
  balance: number | string;
  [key: string]: unknown;
}

export interface CreatePaymentResult {
  code: '00000';
  billId: number;
  transactionId: string;
  transactionIdNumber: number;
  queueId: number;
  totalAmount: number;
  balance: number;
  raw: RawCreatePaymentResponse;
}

// --- Section 4: Payment Callback ---

export interface CashCardCredentials {
  ref1: string;
  ref2: string | null;
}

interface PaymentCallbackBase {
  destRef: string;
  transactionId: string;
  sms: string;
  /** จะเป็น `null` หาก wePAY ส่งสตริง `'null'` หรือค่าว่างมา */
  operatorTransactionId: string | null;
  cashcardRef1: string | null;
  cashcardRef2: string | null;
  cashcard: CashCardCredentials | null;
  raw: Record<string, string>;
}

export interface PaymentCallbackSuccess extends PaymentCallbackBase {
  status: 2;
  isSuccess: true;
  isFailed: false;
}

export interface PaymentCallbackFailed extends PaymentCallbackBase {
  status: 4;
  isSuccess: false;
  isFailed: true;
}

export type PaymentCallbackPayload = PaymentCallbackSuccess | PaymentCallbackFailed;

// --- Section 5: Refund Request ---

export interface RequestRefundBaseParams {
  transactionId: string | number;
  payToCompany: WePayCompanyCode;
  /** รหัสอ้างอิงคำขอดึงเงินคืน (`a-z`, `A-Z`, `0-9` ยาวไม่เกิน 20 ตัวอักษร ไม่จำเป็นต้องตรงกับตอนชำระเงิน) */
  destRef: string;
  /** หมายเลขโทรศัพท์ใหม่ สำหรับบริการที่รองรับเฉพาะการย้ายค่าโทร */
  newMsisdn?: string | undefined;
}

export type RequestRefundParams<TRespUrl extends WePayRespUrlMode = RequiredRespUrl> =
  RequestRefundBaseParams & TRespUrl;

export interface RequestRefundResult {
  refundId: string;
  raw: string;
}

// --- Section 6: Refund Callback ---

export interface RefundCallbackPayload {
  destRef: string;
  transactionId: string;
  refundId: string;
  /** ยอดเงินที่ดึงคืนได้ในรูป string เพื่อรักษาความแม่นยำทศนิยม (เช่น `'50.00'`, `'30.00'`, `'0.00'`) */
  drawnAmount: string;
  drawnAmountNumber: number;
  /** `true` เมื่อ `drawnAmountNumber > 0` */
  isRefunded: boolean;
  raw: Record<string, string>;
}

// --- Section 7: Get Payment Output ---

export interface RawGetPaymentOutputResponse {
  code: '00000';
  output: string;
  [key: string]: unknown;
}

export interface GetPaymentOutputResult {
  code: '00000';
  rawOutput: string;
  output: PaymentCallbackPayload;
  raw: RawGetPaymentOutputResponse;
}

export interface VerifyPaymentCallbackResult {
  verified: boolean;
  reason?: string | undefined;
  remote: PaymentCallbackPayload;
  rawOutput: string;
}

// --- Generic Webhook Helper Types ---

export type CallbackInput =
  | string
  | Uint8Array
  | URLSearchParams
  | Readonly<Record<string, unknown>>;

export interface CallbackHandlerOptions {
  /** IP ของผู้ส่ง Request (เช่น `req.socket.remoteAddress`) */
  clientIp?: string | undefined;
  /** รายการ IP ที่อนุญาตให้ยิง Callback (หากไม่ระบุจะไม่ตรวจ IP) */
  allowedIps?: readonly string[] | undefined;
  /** HTTP status code เมื่อ handler โยน error (ค่าเริ่มต้น: `200` พร้อม body `ERROR|...`) */
  errorHttpStatus?: number | undefined;
  /** ข้อความต่อท้าย `ERROR|` เมื่อ handler โยน error (ค่าเริ่มต้น: `'INTERNAL_ERROR'`) */
  errorDetail?: string | ((error: unknown) => string) | undefined;
}

export type CallbackHandlerResult<TPayload> =
  | {
      ok: true;
      httpStatus: 200;
      contentType: 'text/plain; charset=utf-8';
      body: string;
      payload: TPayload;
    }
  | {
      ok: false;
      httpStatus: number;
      contentType: 'text/plain; charset=utf-8';
      body: string;
      payload?: TPayload | undefined;
      error: WePayError | unknown;
    };

/** รูปแบบ Raw error JSON response จาก `client_api.json.php` */
export interface RawApiErrorResponse {
  code: string;
  desc?: string;
  [key: string]: unknown;
}

// --- Public Service Catalog (`comp_export.php?json`) ---

export interface RawWePayCatalogDenomination {
  price: number;
  description: string | null;
  [key: string]: unknown;
}

export interface RawWePayCatalogStockDenomination extends RawWePayCatalogDenomination {
  product_availability: boolean;
}

export interface RawWePayCatalogMobileTopup {
  company_id: string | number;
  company_name: string;
  fee: number;
  minimum_amount: number;
  maximum_amount: number;
  refundable: boolean;
  denomination: RawWePayCatalogDenomination[];
  [key: string]: unknown;
}

export interface RawWePayCatalogCashCard {
  company_id: string | number;
  company_name: string;
  fee: number;
  denomination: RawWePayCatalogStockDenomination[];
  [key: string]: unknown;
}

export interface WePayCatalogGameServer {
  value: string;
  name: string;
}

export interface RawWePayCatalogGameTopup {
  company_id: string | number;
  company_name: string;
  fee: number;
  denomination: RawWePayCatalogStockDenomination[];
  gameservers: WePayCatalogGameServer[];
  congestion: unknown[];
  /** โดยทั่วไปเป็น object เช่น `{ ref1: '/^\\d{7,11}$/' }` แต่บางรายการใน API จริงส่งเป็นตัวเลข (เช่น `8`) */
  refs_format: Record<string, string> | number | null;
  [key: string]: unknown;
}

export interface WePayCatalogBillPayRef {
  key: string;
  name: string | null;
}

export interface RawWePayCatalogBillPay {
  /** บางรายการใน `comp_export.php?json` ส่งเป็นตัวเลข (เช่น `123`) */
  company_id: string | number;
  company_name: string;
  fee: number;
  minimum_amount: number;
  maximum_amount: number;
  barcode_only: boolean;
  refs: WePayCatalogBillPayRef[];
  additional_info: string;
  [key: string]: unknown;
}

export interface RawWePayCatalogResponse {
  data: {
    mtopup?: RawWePayCatalogMobileTopup[];
    cashcard?: RawWePayCatalogCashCard[];
    gtopup?: RawWePayCatalogGameTopup[];
    billpay?: RawWePayCatalogBillPay[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface WePayCatalogDenomination {
  price: number;
  description: string | null;
}

export interface WePayCatalogStockDenomination extends WePayCatalogDenomination {
  /** สถานะความพร้อมจำหน่ายของรายการนั้น (`product_availability`) */
  productAvailability: boolean;
}

export interface WePayCatalogMobileTopup {
  companyId: string;
  companyName: string;
  fee: number;
  minimumAmount: number;
  maximumAmount: number;
  refundable: boolean;
  denominations: WePayCatalogDenomination[];
  raw: RawWePayCatalogMobileTopup;
}

export interface WePayCatalogCashCard {
  companyId: string;
  companyName: string;
  fee: number;
  denominations: WePayCatalogStockDenomination[];
  raw: RawWePayCatalogCashCard;
}

export interface WePayCatalogGameTopup {
  companyId: string;
  companyName: string;
  fee: number;
  denominations: WePayCatalogStockDenomination[];
  gameServers: WePayCatalogGameServer[];
  congestion: unknown[];
  /** โดยทั่วไปเป็น object เช่น `{ ref1: '/^\\d{7,11}$/' }` แต่บางรายการส่งเป็นตัวเลข (เช่น `8`) */
  refsFormat: Record<string, string> | number | null;
  raw: RawWePayCatalogGameTopup;
}

export interface WePayCatalogBillPay {
  companyId: string;
  companyName: string;
  fee: number;
  minimumAmount: number;
  maximumAmount: number;
  barcodeOnly: boolean;
  refs: WePayCatalogBillPayRef[];
  additionalInfo: string;
  raw: RawWePayCatalogBillPay;
}

export interface WePayCatalog {
  mtopup: WePayCatalogMobileTopup[];
  cashcard: WePayCatalogCashCard[];
  gtopup: WePayCatalogGameTopup[];
  billpay: WePayCatalogBillPay[];
  raw: RawWePayCatalogResponse;
}

// --- Public Order Amount Inquiry (`Inquiry/RazerPayment.php`, `Inquiry/OneOnePayment.php`) ---

export type WePayInquiryProvider = 'razer' | 'oneone';

export interface WePayOrderInquiryResult<TData = Record<string, unknown>> {
  provider: WePayInquiryProvider;
  data: TData;
  raw: Record<string, unknown>;
}
