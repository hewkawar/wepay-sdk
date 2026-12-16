import { WePayError, WePayParseError } from './errors.js';
import type {
  CallbackHandlerOptions,
  CallbackHandlerResult,
  CallbackInput,
  PaymentCallbackPayload,
  RefundCallbackPayload,
} from './types.js';
import { formatCallbackAck, isAllowedIp, parseFormBody } from './utils.js';

function normalizeNullableField(value: string | undefined): string | null {
  if (value === undefined || value === '' || value === 'null') {
    return null;
  }
  return value;
}

function toRawSnapshot(input: CallbackInput, parsed: Record<string, string>): string {
  if (typeof input === 'string') {
    return input;
  }
  return new URLSearchParams(parsed).toString();
}

/** แปลงข้อมูล Payment Callback จาก wePAY (หัวข้อ 4, PDF หน้า 9) หรือค่า `output` จาก `get_output` */
export function parsePaymentCallback(input: CallbackInput): PaymentCallbackPayload {
  const raw = parseFormBody(input);
  const snapshot = toRawSnapshot(input, raw);

  const destRef = raw['dest_ref']?.trim() ?? '';
  const transactionId = raw['transaction_id']?.trim() ?? '';
  const statusRaw = raw['status']?.trim() ?? '';

  if (!destRef || !transactionId) {
    throw new WePayParseError(
      'Payment callback is missing required "dest_ref" or "transaction_id"',
      snapshot,
    );
  }

  if (statusRaw !== '2' && statusRaw !== '4') {
    throw new WePayParseError(
      `Payment callback has invalid status "${statusRaw}" (expected "2" or "4")`,
      snapshot,
    );
  }

  const operatorTransactionId = normalizeNullableField(raw['operator_trxnsid']);
  const cashcardRef1 = normalizeNullableField(raw['cashcard_ref1']);
  const cashcardRef2 = normalizeNullableField(raw['cashcard_ref2']);

  const base = {
    destRef,
    transactionId,
    sms: raw['sms'] ?? '',
    operatorTransactionId,
    cashcardRef1,
    cashcardRef2,
    cashcard: cashcardRef1 !== null ? { ref1: cashcardRef1, ref2: cashcardRef2 } : null,
    raw,
  };

  if (statusRaw === '2') {
    return { ...base, status: 2, isSuccess: true, isFailed: false };
  }
  return { ...base, status: 4, isSuccess: false, isFailed: true };
}

/** แปลงข้อมูล Refund Callback จาก wePAY (หัวข้อ 6, PDF หน้า 12) */
export function parseRefundCallback(input: CallbackInput): RefundCallbackPayload {
  const raw = parseFormBody(input);
  const snapshot = toRawSnapshot(input, raw);

  const destRef = raw['dest_ref']?.trim() ?? '';
  const transactionId = raw['transaction_id']?.trim() ?? '';
  const refundId = raw['refund_id']?.trim() ?? '';
  const drawnAmount = raw['drawn_amount']?.trim() ?? '';

  if (!destRef || !transactionId || !refundId || drawnAmount === '') {
    throw new WePayParseError(
      'Refund callback is missing required fields (dest_ref, transaction_id, refund_id, drawn_amount)',
      snapshot,
    );
  }

  if (!/^\d+(\.\d+)?$/.test(drawnAmount)) {
    throw new WePayParseError(
      `Refund callback has invalid drawn_amount "${drawnAmount}"`,
      snapshot,
    );
  }

  const drawnAmountNumber = Number(drawnAmount);
  return {
    destRef,
    transactionId,
    refundId,
    drawnAmount,
    drawnAmountNumber,
    isRefunded: drawnAmountNumber > 0,
    raw,
  };
}

async function runCallbackHandler<TPayload>(
  input: CallbackInput,
  parser: (input: CallbackInput) => TPayload,
  handler: (payload: TPayload) => Promise<string | void> | string | void,
  options?: CallbackHandlerOptions,
): Promise<CallbackHandlerResult<TPayload>> {
  const contentType = 'text/plain; charset=utf-8' as const;

  if (options?.allowedIps !== undefined && !isAllowedIp(options.clientIp, options.allowedIps)) {
    return {
      ok: false,
      httpStatus: 403,
      contentType,
      body: formatCallbackAck(false, 'FORBIDDEN_IP'),
      error: new WePayError('Callback IP address is not in allowedIps'),
    };
  }

  let payload: TPayload;
  try {
    payload = parser(input);
  } catch (error) {
    return {
      ok: false,
      httpStatus: 400,
      contentType,
      body: formatCallbackAck(false, 'INVALID_PAYLOAD'),
      error,
    };
  }

  try {
    const detail = await handler(payload);
    return {
      ok: true,
      httpStatus: 200,
      contentType,
      body: formatCallbackAck(true, typeof detail === 'string' ? detail : undefined),
      payload,
    };
  } catch (error) {
    const detail =
      typeof options?.errorDetail === 'function'
        ? options.errorDetail(error)
        : (options?.errorDetail ?? 'INTERNAL_ERROR');
    return {
      ok: false,
      httpStatus: options?.errorHttpStatus ?? 200,
      contentType,
      body: formatCallbackAck(false, detail),
      payload,
      error,
    };
  }
}

/** ตัวช่วยแบบ framework-agnostic สำหรับรับ Payment Callback พร้อมตรวจ IP และสร้างข้อความ ACK */
export function handlePaymentCallback(
  input: CallbackInput,
  handler: (payload: PaymentCallbackPayload) => Promise<string | void> | string | void,
  options?: CallbackHandlerOptions,
): Promise<CallbackHandlerResult<PaymentCallbackPayload>> {
  return runCallbackHandler(input, parsePaymentCallback, handler, options);
}

/** ตัวช่วยแบบ framework-agnostic สำหรับรับ Refund Callback พร้อมตรวจ IP และสร้างข้อความ ACK */
export function handleRefundCallback(
  input: CallbackInput,
  handler: (payload: RefundCallbackPayload) => Promise<string | void> | string | void,
  options?: CallbackHandlerOptions,
): Promise<CallbackHandlerResult<RefundCallbackPayload>> {
  return runCallbackHandler(input, parseRefundCallback, handler, options);
}
