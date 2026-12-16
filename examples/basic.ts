import {
  WePayApiError,
  WePayClient,
  WePayRefundError,
  createWePayClient,
  generateDestRef,
  normalizePhoneNumber,
} from '../src/index.js';

async function main(): Promise<void> {
  const username = process.env['WEPAY_USERNAME'];
  const password = process.env['WEPAY_PASSWORD'];
  if (!username || !password) {
    throw new Error('Please set WEPAY_USERNAME and WEPAY_PASSWORD');
  }

  // กำหนด defaultRespUrl เพื่อให้ไม่ต้องส่ง respUrl ซ้ำในทุกคำขอ (TypeScript ตรวจให้อัตโนมัติ)
  const wepay = createWePayClient({
    username,
    password,
    defaultRespUrl: 'https://www.mywebsite.com/webhooks/wepay/payment',
    // หากทดสอบแล้วเซิร์ฟเวอร์จริงรับคีย์ "password" แบบไม่แฮช ให้ปรับเป็น:
    // authMode: 'password',
    timeoutMs: 15_000,
  });

  // 1. ตรวจสอบยอดเงินคงเหลือ (หัวข้อ 1)
  const balance = await wepay.getBalance();
  console.log('Available balance:', balance.availableBalance);

  // 2. ตรวจสอบข้อมูลบริการ (หัวข้อ 2)
  const info = await wepay.getPayeeInfo({
    type: 'mtopup',
    payToCompany: '12CALL',
  });
  console.log('Service:', info.serviceName, 'Discount:', info.discount, 'Amounts:', info.sofDefinedAmounts);

  // 3a. เติมเงินมือถือ (หัวข้อ 3)
  const topupRef = generateDestRef('MT');
  // แนะนำ: บันทึก topupRef ลงฐานข้อมูล (สถานะ PENDING) ก่อนเรียก API เสมอ
  const topup = await wepay.topupMobile({
    destRef: topupRef,
    payToCompany: '12CALL',
    payToAmount: 10,
    payToRef1: normalizePhoneNumber('081-234-5678'),
  });
  console.log('Queued topup transactionId:', topup.transactionId);

  // 3b. ชำระใบแจ้งหนี้ (หัวข้อ 3)
  const bill = await wepay.payBill({
    destRef: generateDestRef('BL'),
    payToCompany: 'TRMV',
    payToAmount: '1054.50',
    payToRef1: '0812345678',
    payToRef2: 'OPTIONAL_REF2',
  });
  console.log('Queued bill transactionId:', bill.transactionId);

  // 3c. ซื้อบัตรเงินสด (ระบบเติม pay_to_ref1 = '0000000000' ให้อัตโนมัติ)
  const card = await wepay.buyCashCard({
    destRef: generateDestRef('CC'),
    payToCompany: 'TMN',
    payToAmount: 150,
  });
  console.log('Queued cashcard transactionId:', card.transactionId);

  // 3d. เติมเงินเกมออนไลน์ (type: 'gtopup') พร้อมตรวจส่วนลดด้วย discountValidation (optional)
  const game = await wepay.topupGame({
    destRef: generateDestRef('GM'),
    payToCompany: 'FREEFIRE',
    payToAmount: 90,
    payToRef1: '123456789',
    discountValidation: 16,
  });
  console.log('Queued game topup transactionId:', game.transactionId);

  // ดึงแค็ตตาล็อกบริการ ราคา เซิร์ฟเวอร์เกม และสถานะ product_availability (ไม่ต้องใช้รหัสผ่าน)
  const catalog = await wepay.getServiceCatalog();
  console.log('Games:', catalog.gtopup.length, 'Cashcards:', catalog.cashcard.length);

  // 7. ขอผลย้อนหลังกรณีไม่ได้รับ Callback (หัวข้อ 7)
  try {
    const history = await wepay.getPaymentOutput(topup.transactionId);
    console.log('Output status:', history.output.status, 'SMS:', history.output.sms);
  } catch (error) {
    if (error instanceof WePayApiError && error.isPending) {
      console.log('Transaction is still being processed (30004)');
    } else {
      throw error;
    }
  }

  // 5. ขอดึงเงินคืนกรณีเติมเงินมือถือผิดพลาด (หัวข้อ 5)
  try {
    const refund = await wepay.requestRefund({
      transactionId: topup.transactionId,
      payToCompany: '12CALL',
      destRef: generateDestRef('RF'),
      respUrl: 'https://www.mywebsite.com/webhooks/wepay/refund',
    });
    console.log('Refund ID:', refund.refundId);
  } catch (error) {
    if (error instanceof WePayRefundError) {
      console.error('Refund rejected:', error.code, error.descriptionTh);
    } else {
      throw error;
    }
  }

  // ตัวอย่างเมื่อไม่กำหนด defaultRespUrl (จำเป็นต้องส่ง respUrl ทุกครั้ง)
  const strictClient = new WePayClient({ username, password });
  console.log(strictClient.toString());
}

void main();
