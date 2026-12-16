import { WEPAY_REFUND_ERROR_CODES, WEPAY_STATUS_CODES } from './constants.js';
import type {
  RawApiErrorResponse,
  WePayRefundErrorCategory,
  WePayRefundErrorCode,
  WePayStatusCategory,
  WePayStatusCode,
} from './types.js';

/** Base error สำหรับข้อผิดพลาดทั้งหมดใน `wepay-sdk` */
export class WePayError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/** ข้อผิดพลาดเมื่อ `client_api.json.php` ตอบกลับ `code` ที่ไม่ใช่ `'00000'` */
export class WePayApiError extends WePayError {
  readonly code: WePayStatusCode | (string & {});
  readonly desc: string | undefined;
  readonly category: WePayStatusCategory | 'unknown';
  readonly descriptionTh: string;
  readonly descriptionEn: string;
  readonly raw: RawApiErrorResponse;

  constructor(raw: RawApiErrorResponse) {
    const info = Object.prototype.hasOwnProperty.call(WEPAY_STATUS_CODES, raw.code)
      ? WEPAY_STATUS_CODES[raw.code as WePayStatusCode]
      : undefined;

    const descriptionTh = info?.descriptionTh ?? `รหัสข้อผิดพลาดไม่ทราบความหมาย (${raw.code})`;
    const descriptionEn = info?.descriptionEn ?? `Unknown status code (${raw.code})`;
    const detail = raw.desc ? `${descriptionEn} (${raw.desc})` : descriptionEn;

    super(`wePAY API error [${raw.code}]: ${detail}`);
    this.code = raw.code;
    this.desc = raw.desc;
    this.category = info?.category ?? 'unknown';
    this.descriptionTh = descriptionTh;
    this.descriptionEn = descriptionEn;
    this.raw = raw;
  }

  /** `true` เมื่อเป็นรหัส `30004` (รายการยังอยู่ระหว่างดำเนินการ) */
  get isPending(): boolean {
    return this.code === '30004';
  }

  /** `true` เมื่อเป็นรหัส `30016` (พบ `dest_ref` ซ้ำ) */
  get isDuplicate(): boolean {
    return this.code === '30016';
  }

  /** `true` เมื่อเป็นรหัส `10003` (Too Many Requests — เกิน 4 requests/วินาที) */
  get isRateLimited(): boolean {
    return this.code === '10003';
  }

  /** `true` เมื่อเป็นข้อผิดพลาดชั่วคราวที่อาจลองใหม่ได้ (`10001`, `10003`) */
  get isRetryable(): boolean {
    return this.code === '10001' || this.code === '10003';
  }
}

/** ข้อผิดพลาดเมื่อ `mtopup_refund_api.php` ตอบกลับ `ERROR|...` */
export class WePayRefundError extends WePayError {
  readonly code: WePayRefundErrorCode | (string & {});
  readonly category: WePayRefundErrorCategory | 'unknown';
  readonly descriptionTh: string;
  readonly descriptionEn: string;
  readonly raw: string;

  constructor(raw: string) {
    const trimmed = raw.trim();
    const info = Object.prototype.hasOwnProperty.call(WEPAY_REFUND_ERROR_CODES, trimmed)
      ? WEPAY_REFUND_ERROR_CODES[trimmed as WePayRefundErrorCode]
      : undefined;

    const descriptionTh = info?.descriptionTh ?? `รหัสข้อผิดพลาดไม่ทราบความหมาย (${trimmed})`;
    const descriptionEn = info?.descriptionEn ?? `Unknown refund error (${trimmed})`;

    super(`wePAY Refund error [${trimmed}]: ${descriptionEn}`);
    this.code = trimmed;
    this.category = info?.category ?? 'unknown';
    this.descriptionTh = descriptionTh;
    this.descriptionEn = descriptionEn;
    this.raw = trimmed;
  }
}

/** ข้อผิดพลาดเมื่อเซิร์ฟเวอร์ตอบกลับ HTTP status นอกช่วง 2xx */
export class WePayHttpError extends WePayError {
  readonly status: number;
  readonly statusText: string;
  readonly body: string;

  constructor(status: number, statusText: string, body: string) {
    super(`wePAY HTTP error ${status} ${statusText}`.trim());
    this.status = status;
    this.statusText = statusText;
    this.body = body;
  }
}

/** ข้อผิดพลาดเมื่อคำขอหมดเวลาตาม `timeoutMs` */
export class WePayTimeoutError extends WePayError {
  readonly timeoutMs: number;
  readonly endpoint: string;

  constructor(timeoutMs: number, endpoint: string, options?: ErrorOptions) {
    super(`wePAY request timed out after ${timeoutMs}ms (${endpoint})`, options);
    this.timeoutMs = timeoutMs;
    this.endpoint = endpoint;
  }
}

/** ข้อผิดพลาดเมื่อข้อมูลที่ผู้เรียกส่งมาไม่ผ่านการตรวจสอบฝั่ง client */
export class WePayValidationError extends WePayError {
  readonly field: string | undefined;

  constructor(message: string, field?: string) {
    super(field ? `Invalid "${field}": ${message}` : message);
    this.field = field;
  }
}

/** ข้อผิดพลาดเมื่อไม่สามารถแปลงข้อมูล Response หรือ Callback จาก wePAY ได้ */
export class WePayParseError extends WePayError {
  readonly rawBody: string;

  constructor(message: string, rawBody: string, options?: ErrorOptions) {
    super(message, options);
    this.rawBody = rawBody;
  }
}

/** ข้อผิดพลาดเมื่อ Endpoint ตรวจสอบยอดคำสั่งซื้อ (`RazerPayment.php` / `OneOnePayment.php`) ตอบกลับ error */
export class WePayInquiryError extends WePayError {
  readonly provider: 'razer' | 'oneone';
  readonly errorMessage: string;
  readonly raw: Record<string, unknown>;

  constructor(provider: 'razer' | 'oneone', raw: Record<string, unknown>) {
    const errorMessage =
      typeof raw['message'] === 'string' && raw['message'].trim()
        ? raw['message'].trim()
        : 'Order inquiry failed';
    super(`wePAY ${provider} inquiry error: ${errorMessage}`);
    this.provider = provider;
    this.errorMessage = errorMessage;
    this.raw = raw;
  }
}

export function isWePayError(error: unknown): error is WePayError {
  return error instanceof WePayError;
}

export function isWePayApiError(error: unknown): error is WePayApiError {
  return error instanceof WePayApiError;
}

export function isWePayRefundError(error: unknown): error is WePayRefundError {
  return error instanceof WePayRefundError;
}

export function isWePayInquiryError(error: unknown): error is WePayInquiryError {
  return error instanceof WePayInquiryError;
}
