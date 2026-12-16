import { createHash, randomBytes } from 'node:crypto';
import { WEPAY_DEST_REF_REGEX } from './constants.js';
import { WePayParseError, WePayValidationError } from './errors.js';
import type { CallbackInput, WePayRefundErrorCode } from './types.js';

const utf8Decoder = new TextDecoder('utf-8');

/** คำนวณค่า MD5 แบบ hex ตัวพิมพ์เล็ก 32 ตัวอักษร (`MD5(password)`) */
export function hashPasswordMd5(password: string): string {
  return createHash('md5').update(password, 'utf8').digest('hex');
}

/** ตรวจสอบว่ารหัส `dest_ref` ตรงตามข้อกำหนด (`a-z`, `A-Z`, `0-9` ยาว 1-20 ตัวอักษร) */
export function isValidDestRef(destRef: string): boolean {
  return WEPAY_DEST_REF_REGEX.test(destRef);
}

/** สร้าง `dest_ref` ที่ถูกต้องตามข้อกำหนด wePAY (ยาวไม่เกิน 20 ตัวอักษร, เฉพาะ `A-Za-z0-9`) */
export function generateDestRef(prefix = 'WP'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4);
  const timestamp = Date.now().toString(36).toUpperCase();
  const remaining = Math.max(1, 20 - cleanPrefix.length - timestamp.length);
  const random = randomBytes(Math.ceil(remaining / 2))
    .toString('hex')
    .toUpperCase()
    .slice(0, remaining);
  return `${cleanPrefix}${timestamp}${random}`.slice(0, 20);
}

/** ลบขีดและช่องว่างออกจากหมายเลขโทรศัพท์ (เช่น `'081-2345678'` -> `'0812345678'`) */
export function normalizePhoneNumber(phone: string): string {
  return phone.replace(/[\s-]+/g, '').trim();
}

function normalizeIp(ip: string): string {
  const trimmed = ip.trim();
  return trimmed.toLowerCase().startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

/** ตรวจสอบว่า `clientIp` อยู่ในรายการ `allowedIps` หรือไม่ (รองรับ `::ffff:` ของ IPv4-mapped IPv6) */
export function isAllowedIp(
  clientIp: string | undefined,
  allowedIps: readonly string[],
): boolean {
  if (!clientIp || allowedIps.length === 0) {
    return false;
  }
  const normalizedClient = normalizeIp(clientIp);
  return allowedIps.some((allowed) => normalizeIp(allowed) === normalizedClient);
}

/** แปลงข้อมูล `x-www-form-urlencoded` หรือ object ให้เป็น `Record<string, string>` */
export function parseFormBody(input: CallbackInput): Record<string, string> {
  if (typeof input === 'string') {
    return Object.fromEntries(new URLSearchParams(input).entries());
  }
  if (input instanceof Uint8Array) {
    return Object.fromEntries(new URLSearchParams(utf8Decoder.decode(input)).entries());
  }
  if (input instanceof URLSearchParams) {
    return Object.fromEntries(input.entries());
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined && value !== null) {
      result[key] = String(value);
    }
  }
  return result;
}

/** อ่าน raw body จาก Node.js Readable / `IncomingMessage` พร้อมจำกัดขนาดสูงสุด */
export async function readRawBody(
  stream: AsyncIterable<Uint8Array | string>,
  maxBytes = 64 * 1024,
): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of stream) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new WePayValidationError(`Request body exceeds maximum size of ${maxBytes} bytes`);
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks, total).toString('utf8');
}

/** สร้างข้อความตอบกลับ Callback ตามข้อกำหนด wePAY (ต้องมี `SUCCEED` หรือ `ERROR`) */
export function formatCallbackAck(ok: boolean, detail?: string): string {
  const prefix = ok ? 'SUCCEED' : 'ERROR';
  if (!detail) {
    return prefix;
  }
  const safeDetail = detail.replace(/[\r\n]+/g, '').trim();
  return safeDetail ? `${prefix}|${safeDetail}` : prefix;
}

export type ParsedRefundResponse =
  | { ok: true; refundId: string; raw: string }
  | { ok: false; code: WePayRefundErrorCode | (string & {}); raw: string };

/** แปลงข้อความตอบกลับจาก `mtopup_refund_api.php` (`SUCCEED|RID=...` หรือ `ERROR|...`) */
export function parseRefundResponse(raw: string): ParsedRefundResponse {
  const trimmed = raw.trim();
  const successMatch = /^SUCCEED\|RID=(\d+)$/.exec(trimmed);
  if (successMatch?.[1]) {
    return { ok: true, refundId: successMatch[1], raw: trimmed };
  }
  if (trimmed.startsWith('ERROR|') && trimmed.length > 'ERROR|'.length) {
    return { ok: false, code: trimmed, raw: trimmed };
  }
  throw new WePayParseError(`Unexpected refund API response: "${trimmed}"`, raw);
}

/** ตรวจสอบและจัดรูปแบบ URL ที่ขึ้นต้นด้วย `http://` หรือ `https://` */
export function assertHttpUrl(value: string, field: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new WePayValidationError(`"${value}" is not a valid URL`, field);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new WePayValidationError(`URL must use http or https protocol`, field);
  }
  return value;
}

/** ตรวจสอบและแปลงจำนวนเงินเป็นสตริงที่ไม่มีสัญกรณ์วิทยาศาสตร์ */
export function formatPaymentAmount(amount: number | string, field = 'payToAmount'): string {
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new WePayValidationError('amount must be a positive finite number', field);
    }
    const asString = String(amount);
    if (asString.includes('e') || asString.includes('E')) {
      throw new WePayValidationError('pass large or very small amounts as a decimal string', field);
    }
    return asString;
  }

  const trimmed = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed) || Number(trimmed) <= 0) {
    throw new WePayValidationError('amount must be a positive decimal string', field);
  }
  return trimmed;
}

/** ตรวจสอบค่า `discount_validation` (ต้องเป็นตัวเลขที่ไม่ติดลบ เช่น `16`, `3.5`, `'16'`) */
export function formatDiscountValidation(
  value: number | string,
  field = 'discountValidation',
): number | string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      throw new WePayValidationError('discountValidation must be a non-negative finite number', field);
    }
    return value;
  }

  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new WePayValidationError('discountValidation must be a non-negative decimal string', field);
  }
  return trimmed;
}
