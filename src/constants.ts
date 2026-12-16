import type {
  WePayRefundErrorCode,
  WePayRefundErrorInfo,
  WePayStatusCode,
  WePayStatusCodeInfo,
} from './types.js';

export const WEPAY_DEFAULT_BASE_URL = 'https://www.wepay.in.th';
export const WEPAY_JSON_PATH = '/client_api.json.php';
export const WEPAY_REFUND_PATH = '/mtopup_refund_api.php';
export const WEPAY_CATALOG_PATH = '/comp_export.php';
export const WEPAY_CATALOG_JSON_PATH = '/comp_export.php?json';
export const WEPAY_RAZER_INQUIRY_PATH = '/Inquiry/RazerPayment.php';
export const WEPAY_ONEONE_INQUIRY_PATH = '/Inquiry/OneOnePayment.php';
/** อัตราการส่งคำขอสูงสุดที่ wePAY รองรับ (4 requests ต่อวินาที) */
export const WEPAY_MAX_REQUESTS_PER_SECOND = 4;
export const WEPAY_DEFAULT_TIMEOUT_MS = 30_000;
export const WEPAY_DEFAULT_CASHCARD_REF1 = '0000000000';
export const WEPAY_DEST_REF_REGEX = /^[a-zA-Z0-9]{1,20}$/;

/** สถานะผลลัพธ์ใน Payment Callback (PDF หน้า 9) */
export const WEPAY_PAYMENT_STATUS = {
  SUCCESS: 2,
  FAILED: 4,
} as const;

/** รหัสสถานะทั้งหมด 27 รหัสของ `client_api.json.php` (PDF หน้า 14) */
export const WEPAY_STATUS_CODES: Readonly<Record<WePayStatusCode, WePayStatusCodeInfo>> = {
  '00000': {
    code: '00000',
    category: 'success',
    descriptionTh: 'รายการสำเร็จ',
    descriptionEn: 'Success',
  },
  '10001': {
    code: '10001',
    category: 'internal',
    descriptionTh: 'Internal Error (ไม่สามารถเชื่อมต่อระบบฐานข้อมูลได้)',
    descriptionEn: 'Internal Error (database connection failed)',
  },
  '10002': {
    code: '10002',
    category: 'internal',
    descriptionTh: 'Internal Error (รายการไม่สมบูรณ์)',
    descriptionEn: 'Internal Error (incomplete transaction)',
  },
  '10003': {
    code: '10003',
    category: 'internal',
    descriptionTh: 'Internal Error (Too Many Requests)',
    descriptionEn: 'Internal Error (too many requests)',
  },
  '10004': {
    code: '10004',
    category: 'internal',
    descriptionTh: 'Internal Error (เกิดข้อผิดพลาดในการสร้างรายการใหม่)',
    descriptionEn: 'Internal Error (failed to create new transaction)',
  },
  '20001': {
    code: '20001',
    category: 'auth',
    descriptionTh: 'Username หรือ Password มีรูปแบบไม่ถูกต้อง',
    descriptionEn: 'Invalid username or password format',
    note: 'ใน PDF ต้นฉบับหน้า 14 มีคำอธิบายเหมือนรหัส 20003',
  },
  '20003': {
    code: '20003',
    category: 'auth',
    descriptionTh: 'Username หรือ Password มีรูปแบบไม่ถูกต้อง',
    descriptionEn: 'Invalid username or password format',
    note: 'ใน PDF ต้นฉบับหน้า 14 มีคำอธิบายเหมือนรหัส 20001 (ไม่มีรหัส 20002)',
  },
  '20004': {
    code: '20004',
    category: 'auth',
    descriptionTh: 'Username นี้ไม่สามารถเรียกใช้ API ได้',
    descriptionEn: 'Username is not allowed to use the API',
  },
  '20005': {
    code: '20005',
    category: 'auth',
    descriptionTh: 'ไม่อนุญาตให้เข้าถึงระบบ (IP address นี้ไม่ได้รับอนุญาต)',
    descriptionEn: 'Access denied (IP address not whitelisted)',
  },
  '30001': {
    code: '30001',
    category: 'validation',
    descriptionTh: 'ไม่พบ Company ที่ระบุ',
    descriptionEn: 'Company not found',
  },
  '30002': {
    code: '30002',
    category: 'validation',
    descriptionTh: 'Transaction ID ไม่ถูกต้อง',
    descriptionEn: 'Invalid transaction ID',
  },
  '30003': {
    code: '30003',
    category: 'validation',
    descriptionTh: 'ไม่พบ Transaction ID ที่ระบุ',
    descriptionEn: 'Transaction ID not found',
  },
  '30004': {
    code: '30004',
    category: 'validation',
    descriptionTh: 'Transaction ID ที่ระบุอยู่ในระหว่างการทำรายการ',
    descriptionEn: 'Transaction ID is currently being processed',
  },
  '30005': {
    code: '30005',
    category: 'validation',
    descriptionTh: 'Callback URL ไม่ถูกต้อง',
    descriptionEn: 'Invalid callback URL',
  },
  '30006': {
    code: '30006',
    category: 'validation',
    descriptionTh: 'Callback Reference ID ไม่ถูกต้อง',
    descriptionEn: 'Invalid callback reference ID (dest_ref)',
  },
  '30007': {
    code: '30007',
    category: 'validation',
    descriptionTh: 'ระบุจำนวนเงินที่ชำระไม่ถูกต้อง',
    descriptionEn: 'Invalid payment amount',
  },
  '30008': {
    code: '30008',
    category: 'validation',
    descriptionTh: 'ระบุบริษัทไม่ถูกต้อง',
    descriptionEn: 'Invalid company',
  },
  '30009': {
    code: '30009',
    category: 'validation',
    descriptionTh: 'ระบุ Ref.1 ไม่ถูกต้อง',
    descriptionEn: 'Invalid Ref.1',
  },
  '30010': {
    code: '30010',
    category: 'validation',
    descriptionTh: 'ระบุ Ref.2 ไม่ถูกต้อง',
    descriptionEn: 'Invalid Ref.2',
  },
  '30011': {
    code: '30011',
    category: 'validation',
    descriptionTh: 'ระบุ Ref.3 ไม่ถูกต้อง',
    descriptionEn: 'Invalid Ref.3',
  },
  '30012': {
    code: '30012',
    category: 'validation',
    descriptionTh: 'ระบุ Ref.4 ไม่ถูกต้อง',
    descriptionEn: 'Invalid Ref.4',
  },
  '30013': {
    code: '30013',
    category: 'validation',
    descriptionTh: 'บาร์โค้ดไม่ถูกต้อง',
    descriptionEn: 'Invalid barcode',
  },
  '30016': {
    code: '30016',
    category: 'validation',
    descriptionTh: 'มีการทำรายการซ้ำ (พบ Callback Reference ID ซ้ำกัน)',
    descriptionEn: 'Duplicate transaction (duplicate dest_ref)',
  },
  '30017': {
    code: '30017',
    category: 'validation',
    descriptionTh: 'ตรวจพบการเลือกบริษัทผิดพลาด (เช่น กรณีที่พบว่าหมายเลขบัตรเครดิตเป็นของธนาคารอื่น)',
    descriptionEn: 'Wrong company selected',
  },
  '30018': {
    code: '30018',
    category: 'validation',
    descriptionTh: 'ตรวจพบความไม่ถูกต้องของยอดหนี้ (เช่น กรณีที่เกินกำหนดชำระเงิน หรือ ระบุยอดหนี้ไม่ถูกต้อง)',
    descriptionEn: 'Invalid bill amount or past due date',
  },
  '30019': {
    code: '30019',
    category: 'validation',
    descriptionTh: 'ยอดเงินในระบบไม่เพียงพอ',
    descriptionEn: 'Insufficient balance',
  },
  '30020': {
    code: '30020',
    category: 'validation',
    descriptionTh: 'ไม่อนุญาตให้ชำระเงินให้กับบริษัทที่ระบุ',
    descriptionEn: 'Payment to the specified company is not allowed',
  },
};

/** รหัสข้อผิดพลาดทั้งหมด 16 รหัสของ `mtopup_refund_api.php` (PDF หน้า 10-11) */
export const WEPAY_REFUND_ERROR_CODES: Readonly<
  Record<WePayRefundErrorCode, WePayRefundErrorInfo>
> = {
  'ERROR|ACCESS_DENIED': {
    code: 'ERROR|ACCESS_DENIED',
    category: 'auth',
    descriptionTh: 'IP ที่ใช้ Request ไม่ได้รับอนุญาตให้ใช้งาน API',
    descriptionEn: 'IP address is not allowed to access the API',
  },
  'ERROR|INVALID_USERNAME': {
    code: 'ERROR|INVALID_USERNAME',
    category: 'auth',
    descriptionTh: 'ระบุ Username ที่มีรูปแบบไม่ถูกต้อง',
    descriptionEn: 'Invalid username format',
  },
  'ERROR|INCORRECT_USERNAME': {
    code: 'ERROR|INCORRECT_USERNAME',
    category: 'auth',
    descriptionTh: 'Username ที่ระบุไม่มีในระบบ',
    descriptionEn: 'Username does not exist',
  },
  'ERROR|INVALID_PASSWORD': {
    code: 'ERROR|INVALID_PASSWORD',
    category: 'auth',
    descriptionTh: 'ระบุ Password ที่มีรูปแบบไม่ถูกต้อง',
    descriptionEn: 'Invalid password format',
  },
  'ERROR|INCORRECT_PASSWORD': {
    code: 'ERROR|INCORRECT_PASSWORD',
    category: 'auth',
    descriptionTh: 'Password ที่ระบุไม่ถูกต้อง',
    descriptionEn: 'Incorrect password',
  },
  'ERROR|NOT_ALLOWED_API': {
    code: 'ERROR|NOT_ALLOWED_API',
    category: 'auth',
    descriptionTh: 'Username ของลูกค้าไม่ได้เปิดใช้งาน API',
    descriptionEn: 'Username is not enabled for API usage',
  },
  'ERROR|INVALID_RESP_URL': {
    code: 'ERROR|INVALID_RESP_URL',
    category: 'validation',
    descriptionTh: 'ระบุ resp_url ที่มีรูปแบบไม่ถูกต้อง',
    descriptionEn: 'Invalid resp_url format',
  },
  'ERROR|INVALID_DEST_REF': {
    code: 'ERROR|INVALID_DEST_REF',
    category: 'validation',
    descriptionTh: 'ระบุ dest_ref ที่มีรูปแบบไม่ถูกต้อง',
    descriptionEn: 'Invalid dest_ref format',
  },
  'ERROR|INVALID_COMPANY': {
    code: 'ERROR|INVALID_COMPANY',
    category: 'company',
    descriptionTh: 'pay_to_company ที่ระบุไม่มีในระบบ',
    descriptionEn: 'Company code does not exist',
  },
  'ERROR|THIS_COMPANY_DOES_NOT_ALLOW_REFUND': {
    code: 'ERROR|THIS_COMPANY_DOES_NOT_ALLOW_REFUND',
    category: 'company',
    descriptionTh: 'บริการนี้ไม่รองรับการดึงเงินคืน',
    descriptionEn: 'This company does not allow refunds',
  },
  'ERROR|THIS_COMPANY_REQUIRES_NEW_MSISDN': {
    code: 'ERROR|THIS_COMPANY_REQUIRES_NEW_MSISDN',
    category: 'company',
    descriptionTh: 'บริการนี้รองรับการย้ายค่าโทรเข้าสู่หมายเลขใหม่เท่านั้น (ต้องระบุ new_msisdn)',
    descriptionEn: 'This company only supports transferring credit to a new phone number (new_msisdn required)',
  },
  'ERROR|INVALID_TRANSACTION_ID': {
    code: 'ERROR|INVALID_TRANSACTION_ID',
    category: 'transaction',
    descriptionTh: 'ระบุ transaction_id ที่มีรูปแบบไม่ถูกต้อง',
    descriptionEn: 'Invalid transaction_id format',
  },
  'ERROR|TRANSACTION_NOT_FOUND': {
    code: 'ERROR|TRANSACTION_NOT_FOUND',
    category: 'transaction',
    descriptionTh: 'ไม่พบ Transaction ID นี้ในระบบ',
    descriptionEn: 'Transaction ID not found',
  },
  'ERROR|TRANSACTION_IS_BEING_PROCESSED': {
    code: 'ERROR|TRANSACTION_IS_BEING_PROCESSED',
    category: 'transaction',
    descriptionTh: 'รายการนี้อยู่ในระหว่างการดำเนินการดึงเงินคืน',
    descriptionEn: 'Refund is already being processed for this transaction',
  },
  'ERROR|TRANSACTION_IS_NOT_SUCCESS': {
    code: 'ERROR|TRANSACTION_IS_NOT_SUCCESS',
    category: 'transaction',
    descriptionTh: 'รายการนี้ไม่ใช่รายการเติมเงินสำเร็จ',
    descriptionEn: 'Transaction is not a successful top-up',
  },
  'ERROR|EXCESS_THE_TIME_LIMIT': {
    code: 'ERROR|EXCESS_THE_TIME_LIMIT',
    category: 'transaction',
    descriptionTh: 'รายการนี้ทำรายการมานานเกิน 2 วัน ไม่สามารถดึงเงินคืนได้',
    descriptionEn: 'Transaction is older than 2 days and cannot be refunded',
  },
};
