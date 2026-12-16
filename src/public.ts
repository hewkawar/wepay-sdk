import {
  WEPAY_CATALOG_JSON_PATH,
  WEPAY_DEFAULT_BASE_URL,
  WEPAY_ONEONE_INQUIRY_PATH,
  WEPAY_RAZER_INQUIRY_PATH,
} from './constants.js';
import { WePayInquiryError, WePayParseError, WePayValidationError } from './errors.js';
import { isRecord, sendHttpRequest } from './http.js';
import type {
  RawWePayCatalogBillPay,
  RawWePayCatalogCashCard,
  RawWePayCatalogDenomination,
  RawWePayCatalogGameTopup,
  RawWePayCatalogMobileTopup,
  RawWePayCatalogResponse,
  RawWePayCatalogStockDenomination,
  WePayCatalog,
  WePayCatalogBillPay,
  WePayCatalogCashCard,
  WePayCatalogDenomination,
  WePayCatalogGameTopup,
  WePayCatalogMobileTopup,
  WePayCatalogStockDenomination,
  WePayInquiryProvider,
  WePayOrderInquiryResult,
  WePayPublicRequestOptions,
} from './types.js';
import { assertHttpUrl } from './utils.js';

function resolveBaseUrl(baseUrl?: string): string {
  const normalized = (baseUrl ?? WEPAY_DEFAULT_BASE_URL).replace(/\/+$/, '');
  return assertHttpUrl(normalized, 'baseUrl');
}

function mapDenomination(raw: RawWePayCatalogDenomination): WePayCatalogDenomination {
  return {
    price: Number(raw.price),
    description: raw.description ?? null,
  };
}

function mapStockDenomination(
  raw: RawWePayCatalogStockDenomination,
): WePayCatalogStockDenomination {
  return {
    price: Number(raw.price),
    description: raw.description ?? null,
    productAvailability: Boolean(raw.product_availability),
  };
}

function mapMobileTopup(raw: RawWePayCatalogMobileTopup): WePayCatalogMobileTopup {
  return {
    companyId: String(raw.company_id),
    companyName: String(raw.company_name),
    fee: Number(raw.fee),
    minimumAmount: Number(raw.minimum_amount),
    maximumAmount: Number(raw.maximum_amount),
    refundable: Boolean(raw.refundable),
    denominations: Array.isArray(raw.denomination) ? raw.denomination.map(mapDenomination) : [],
    raw,
  };
}

function mapCashCard(raw: RawWePayCatalogCashCard): WePayCatalogCashCard {
  return {
    companyId: String(raw.company_id),
    companyName: String(raw.company_name),
    fee: Number(raw.fee),
    denominations: Array.isArray(raw.denomination)
      ? raw.denomination.map(mapStockDenomination)
      : [],
    raw,
  };
}

function mapGameTopup(raw: RawWePayCatalogGameTopup): WePayCatalogGameTopup {
  return {
    companyId: String(raw.company_id),
    companyName: String(raw.company_name),
    fee: Number(raw.fee),
    denominations: Array.isArray(raw.denomination)
      ? raw.denomination.map(mapStockDenomination)
      : [],
    gameServers: Array.isArray(raw.gameservers)
      ? raw.gameservers.map((server) => ({
          value: String(server.value),
          name: String(server.name),
        }))
      : [],
    congestion: Array.isArray(raw.congestion) ? raw.congestion : [],
    refsFormat: raw.refs_format ?? null,
    raw,
  };
}

function mapBillPay(raw: RawWePayCatalogBillPay): WePayCatalogBillPay {
  return {
    companyId: String(raw.company_id),
    companyName: String(raw.company_name),
    fee: Number(raw.fee),
    minimumAmount: Number(raw.minimum_amount),
    maximumAmount: Number(raw.maximum_amount),
    barcodeOnly: Boolean(raw.barcode_only),
    refs: Array.isArray(raw.refs)
      ? raw.refs.map((ref) => ({ key: String(ref.key), name: ref.name ?? null }))
      : [],
    additionalInfo: typeof raw.additional_info === 'string' ? raw.additional_info : '',
    raw,
  };
}

function parseJsonObject(rawText: string, label: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    throw new WePayParseError(`Failed to parse ${label} JSON response from wePAY`, rawText, {
      cause: error,
    });
  }
  if (!isRecord(parsed)) {
    throw new WePayParseError(`wePAY ${label} response must be a JSON object`, rawText);
  }
  return parsed;
}

/**
 * ดึงรายชื่อบริการ ราคา รายการเซิร์ฟเวอร์เกม และสถานะ `product_availability`
 * จาก `GET /comp_export.php?json` (ไม่ต้องใช้ `username`/`password`)
 */
export async function getServiceCatalog(
  options?: WePayPublicRequestOptions,
): Promise<WePayCatalog> {
  const url = `${resolveBaseUrl(options?.baseUrl)}${WEPAY_CATALOG_JSON_PATH}`;
  const rawText = await sendHttpRequest({
    url,
    method: 'GET',
    fetchImpl: options?.fetch,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
    headers: options?.headers,
  });

  const parsed = parseJsonObject(rawText, 'catalog');
  if (!isRecord(parsed['data'])) {
    throw new WePayParseError('wePAY catalog response is missing object "data" field', rawText);
  }

  const raw = parsed as RawWePayCatalogResponse;
  const data = raw.data;

  return {
    mtopup: Array.isArray(data.mtopup) ? data.mtopup.map(mapMobileTopup) : [],
    cashcard: Array.isArray(data.cashcard) ? data.cashcard.map(mapCashCard) : [],
    gtopup: Array.isArray(data.gtopup) ? data.gtopup.map(mapGameTopup) : [],
    billpay: Array.isArray(data.billpay) ? data.billpay.map(mapBillPay) : [],
    raw,
  };
}

async function inquireOrderAmount<TData>(
  provider: WePayInquiryProvider,
  path: string,
  ref1: string,
  field: string,
  options?: WePayPublicRequestOptions,
): Promise<WePayOrderInquiryResult<TData>> {
  const trimmed = ref1.trim();
  if (!trimmed) {
    throw new WePayValidationError(`${field} is required`, field);
  }

  const url = new URL(`${resolveBaseUrl(options?.baseUrl)}${path}`);
  url.searchParams.set('ref1', trimmed);

  const rawText = await sendHttpRequest({
    url: url.toString(),
    method: 'GET',
    fetchImpl: options?.fetch,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
    headers: options?.headers,
  });

  const parsed = parseJsonObject(rawText, `${provider} inquiry`);
  if (parsed['error'] === true || parsed['success'] === false) {
    throw new WePayInquiryError(provider, parsed);
  }

  return {
    provider,
    data: parsed as TData,
    raw: parsed,
  };
}

/**
 * ตรวจสอบยอดเงินคำสั่งซื้อ RazerPayment (`GET /Inquiry/RazerPayment.php?ref1=<orderId>`)
 *
 * หมายเหตุ: เอกสารต้นฉบับไม่ได้ระบุโครงสร้างฟิลด์กรณีสำเร็จ จึงรองรับ generic `TData`
 */
export function inquireRazerPayment<TData = Record<string, unknown>>(
  orderId: string,
  options?: WePayPublicRequestOptions,
): Promise<WePayOrderInquiryResult<TData>> {
  return inquireOrderAmount<TData>(
    'razer',
    WEPAY_RAZER_INQUIRY_PATH,
    orderId,
    'orderId',
    options,
  );
}

/**
 * ตรวจสอบยอดเงินคำสั่งซื้อ OneOnePayment (`GET /Inquiry/OneOnePayment.php?ref1=<orderToken>`)
 *
 * ตัวอย่าง `orderToken`: `'01KY7PJ5WTK4P3BHNZ41WE9GYK'` (ส่วนท้ายของ URL ออเดอร์ OneOne)
 * หมายเหตุ: เอกสารต้นฉบับไม่ได้ระบุโครงสร้างฟิลด์กรณีสำเร็จ จึงรองรับ generic `TData`
 */
export function inquireOneOnePayment<TData = Record<string, unknown>>(
  orderToken: string,
  options?: WePayPublicRequestOptions,
): Promise<WePayOrderInquiryResult<TData>> {
  return inquireOrderAmount<TData>(
    'oneone',
    WEPAY_ONEONE_INQUIRY_PATH,
    orderToken,
    'orderToken',
    options,
  );
}
