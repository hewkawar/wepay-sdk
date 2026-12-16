# wepay-sdk

ไลบรารี Node.js สำหรับเชื่อมต่อ **wePAY API (ประเทศไทย)** รองรับ **TypeScript เต็มรูปแบบ**, **Zero runtime dependencies** (ใช้ `fetch` และ `node:crypto` ที่มีมากับ Node.js) และรองรับทั้ง **ESM (`import`)** และ **CommonJS (`require`)**

อ้างอิงข้อกำหนดจากเอกสาร `wePAY API Document` (`wePAY - Overview_Coding_PHP -1-.pdf`, ปรับปรุงล่าสุด 27 ส.ค. 2569) ร่วมกับเอกสารเสริม `Service Code Links ใช้ประกอบคู่มือ API.txt`

> **หมายเหตุสำคัญ:** ไลบรารีนี้ผ่านการทดสอบกับเซิร์ฟเวอร์ HTTP จำลองในเครื่องตามสเปก PDF แล้ว แต่ **ยังไม่ได้ทดสอบกับเซิร์ฟเวอร์จริงของ wePAY** กรุณาทดสอบกับบัญชีจริง/IP Whitelist ของคุณก่อนนำขึ้นใช้งานจริง (ดูหัวข้อ [การตั้งค่า `authMode` ตามจุดที่เอกสารต้นฉบับขัดกัน](#การตั้งค่า-authmode))

## คุณสมบัติหลัก

- **TypeScript 100% (Strict Mode):** รองรับ `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` และ `verbatimModuleSyntax`
- **ตรวจ `respUrl` ตั้งแต่ตอนคอมไพล์:** หากไม่ได้ตั้ง `defaultRespUrl` ระบบจะบังคับให้ส่ง `respUrl` ทุกคำขอ แต่หากตั้ง `defaultRespUrl` ไว้จะข้ามได้อัตโนมัติ (และยังส่ง instance ให้ฟังก์ชันที่รับ `WePayClient` ได้ปกติ)
- **Zero Runtime Dependencies:** ใช้เฉพาะ `node:crypto`, `node:util` และ `globalThis.fetch` (รองรับ Node.js `>= 18.17.0` และรองรับการส่ง `fetch` เอง)
- **Dual Package (ESM + CJS):** มีไฟล์ `.js`, `.d.ts`, `.d.ts.map` และ `package.json` marker แยกสำหรับทั้ง `dist/esm` และ `dist/cjs`
- **ครบทุก Endpoint และ Callback:**
  - `getBalance()` (หัวข้อ 1: `balance_inquiry`)
  - `getPayeeInfo()` (หัวข้อ 2: `payee_info`)
  - `createPayment()` / `topupMobile()` / `buyCashCard()` / `topupGame()` / `payBill()` (หัวข้อ 3, รองรับ `discountValidation` และ `payToRef2`/`payToRef3`)
  - `getServiceCatalog()` (`GET /comp_export.php?json`: รายชื่อบริการ, ราคา, `gameServers`, `refsFormat`, `productAvailability`, เรียกแบบ standalone ได้โดยไม่ต้องใช้ credential)
  - `inquireRazerPayment()` / `inquireOneOnePayment()` (`GET /Inquiry/RazerPayment.php` และ `/Inquiry/OneOnePayment.php`)
  - `parsePaymentCallback()` / `handlePaymentCallback()` (หัวข้อ 4)
  - `requestRefund()` (หัวข้อ 5: `mtopup_refund_api.php`)
  - `parseRefundCallback()` / `handleRefundCallback()` (หัวข้อ 6)
  - `getPaymentOutput()` / `verifyPaymentCallback()` (หัวข้อ 7: `get_output`)
- **รหัสข้อผิดพลาดครบถ้วน:** รวม `WEPAY_STATUS_CODES` ครบ **27 รหัส**, `WEPAY_REFUND_ERROR_CODES` ครบ **16 รหัส**, `WePayInquiryError`, ค่าคงที่ `WEPAY_MAX_REQUESTS_PER_SECOND` (`4` req/s) และ flag อย่าง `isPending`, `isDuplicate`, `isRateLimited`, `isRetryable`
- **ป้องกันการรั่วไหลของรหัสผ่าน:** เก็บ credential ใน private field (`#`) และซ่อนค่าใน `util.inspect()`, `JSON.stringify()` และ `toString()`

## การติดตั้งและการใช้งานในโปรเจกต์

คัดลอกโฟลเดอร์ `wepay-sdk` ไปไว้ในโปรเจกต์ของคุณแล้วติดตั้งแบบ local package (หรือเปลี่ยนชื่อใน `package.json` เช่น `@your-org/wepay` ก่อน publish):

```bash
cd wepay-sdk
npm install
npm run build
```

จากนั้นในโปรเจกต์หลัก:

```bash
npm install ../path/to/wepay-sdk
```

## ตัวอย่างการใช้งานเริ่มต้น

```ts
import {
  WePayClient,
  createWePayClient,
  generateDestRef,
  normalizePhoneNumber,
  isWePayApiError,
} from 'wepay-sdk';

// 1) สร้าง client พร้อม defaultRespUrl (ไม่ต้องส่ง respUrl ซ้ำทุกครั้ง)
const wepay = createWePayClient({
  username: process.env.WEPAY_USERNAME!,
  password: process.env.WEPAY_PASSWORD!, // แฮช MD5 เป็นฟิลด์ password_hash ให้อัตโนมัติ
  defaultRespUrl: 'https://example.com/webhooks/wepay/payment',
});

// ตรวจยอดเงินคงเหลือ (รองรับทั้ง string และ number จากต้นฉบับ)
const balance = await wepay.getBalance();
console.log(balance.availableBalance, balance.availableBalanceNumber);

// ตรวจข้อมูลบริการ
const info = await wepay.getPayeeInfo({
  type: 'mtopup',
  payToCompany: '12CALL',
});
console.log(info.serviceName, info.discount, info.sofDefinedAmounts);

// เติมเงินมือถือ (ควรบันทึก destRef ลง DB ก่อนยิงเสมอ)
const topup = await wepay.topupMobile({
  destRef: generateDestRef('MT'),
  payToCompany: '12CALL',
  payToAmount: 10,
  payToRef1: normalizePhoneNumber('081-234-5678'),
});
console.log('Queued transactionId:', topup.transactionId);

// ซื้อบัตรเงินสด (ระบบใส่ pay_to_ref1 = '0000000000' ให้อัตโนมัติ)
const card = await wepay.buyCashCard({
  destRef: generateDestRef('CC'),
  payToCompany: 'TMN',
  payToAmount: 150,
});

// เติมเงินเกมออนไลน์ (gtopup) พร้อมตรวจส่วนลด discountValidation (optional)
const game = await wepay.topupGame({
  destRef: generateDestRef('GM'),
  payToCompany: 'FREEFIRE',
  payToAmount: 90,
  payToRef1: '123456789',
  discountValidation: 16, // หากส่วนลดเปลี่ยน wePAY จะปฏิเสธรายการ
});
console.log('Queued game transactionId:', game.transactionId);

// ดึงแค็ตตาล็อกบริการ ราคา เซิร์ฟเวอร์เกม และสถานะสินค้า (เรียกได้ทั้งผ่าน client หรือฟังก์ชัน standalone getServiceCatalog())
const catalog = await wepay.getServiceCatalog();
console.log(catalog.gtopup.length, catalog.gtopup[0]?.denominations[0]?.productAvailability);

// เช็คยอดเงิน RazerPayment / OneOnePayment (เรียกแบบ standalone ได้เช่นกัน)
const razer = await wepay.inquireRazerPayment('ORDER_ID');
const oneone = await wepay.inquireOneOnePayment('ORDER_TOKEN');
console.log(razer.data, oneone.data);

// ชำระใบแจ้งหนี้ (ยังคงรองรับแม้ตารางพารามิเตอร์ PDF 27 ส.ค. 2569 จะตัดออกจากรายการ type หลัก แต่ตัวอย่างหน้า 7 และ comp_export.php?json ยังมีอยู่)
const bill = await wepay.payBill({
  destRef: generateDestRef('BL'),
  payToCompany: 'TRMV',
  payToAmount: '1054.50',
  payToRef1: '0812345678',
  payToRef2: 'REF2',
  payToBarcode1: 'BARCODE',
});

// ขอข้อมูลย้อนหลังกรณีไม่ได้รับ Callback
try {
  const result = await wepay.getPaymentOutput(topup.transactionId);
  if (result.output.isSuccess) {
    console.log('Success:', result.output.operatorTransactionId);
  }
} catch (error) {
  if (isWePayApiError(error) && error.isPending) {
    console.log('รายการยังอยู่ระหว่างดำเนินการ (30004)');
  }
}

// หากไม่กำหนด defaultRespUrl จะต้องส่ง respUrl เองทุกคำขอ
const clientWithoutDefault = new WePayClient({
  username: process.env.WEPAY_USERNAME!,
  passwordHash: process.env.WEPAY_PASSWORD_MD5!, // ส่ง MD5 ที่คำนวณไว้แล้วได้เช่นกัน
});
```

### ตัวอย่าง CommonJS

```js
const { WePayClient, parsePaymentCallback } = require('wepay-sdk');
```

## การรับ Callback (Webhook)

wePAY ส่ง Callback กลับมาแบบ `POST` (`x-www-form-urlencoded`) และ **บังคับให้ฝั่งคู่ค้าตอบกลับข้อความที่มีคำว่า `SUCCEED` หรือ `ERROR`** (เช่น `SUCCEED|ORDER_ID=10` หรือ `ERROR|DB_GONE_AWAY`)

เนื่องจากในตัวอย่าง PDF เขียน `Content-Type: x-www-form-urlencoded` (ไม่มี `application/` นำหน้า) แนะนำให้อ่าน raw body ด้วย `readRawBody()` หรือรองรับ `express.urlencoded({ extended: false })`

### ตัวอย่างกับ Express

```ts
import express from 'express';
import { handlePaymentCallback, handleRefundCallback } from 'wepay-sdk';

const app = express();
app.use(express.urlencoded({ extended: false }));

app.post('/webhooks/wepay/payment', async (req, res) => {
  const result = await handlePaymentCallback(
    req.body,
    async (cb) => {
      // แนะนำ: ยืนยันผลซ้ำกับ wepay.verifyPaymentCallback(cb) เพราะ PDF ไม่มี Callback Signature
      if (cb.isSuccess) {
        // cb.status === 2, cb.cashcard มี ref1/ref2 สำหรับบัตรเงินสด
      } else {
        // cb.status === 4 (ล้มเหลว คืนเงินเข้าบัญชี wePAY)
      }
      return `DEST_REF=${cb.destRef}`;
    },
    {
      clientIp: req.ip,
      allowedIps: ['203.0.113.10'], // แทนที่ด้วย IP ที่ wePAY แจ้ง
      errorDetail: 'DB_ERROR',
    },
  );

  res.status(result.httpStatus).type(result.contentType).send(result.body);
});

app.post('/webhooks/wepay/refund', async (req, res) => {
  const result = await handleRefundCallback(req.body, async (cb) => {
    console.log(cb.refundId, cb.drawnAmount, cb.isRefunded);
    return `RID=${cb.refundId}`;
  });

  res.status(result.httpStatus).type(result.contentType).send(result.body);
});
```

ดูตัวอย่างเพิ่มเติมที่ใช้ `node:http` ล้วนได้ที่ `examples/basic.ts` และ `examples/webhook-node-http.ts`

## การดึงเงินคืน (เติมเงินมือถือผิดพลาด)

```ts
import { generateDestRef, isWePayRefundError } from 'wepay-sdk';

try {
  const refund = await wepay.requestRefund({
    transactionId: '1234567',
    payToCompany: 'TMVH',
    destRef: generateDestRef('RF'), // ไม่จำเป็นต้องตรงกับตอนชำระเงิน
    respUrl: 'https://example.com/webhooks/wepay/refund',
    newMsisdn: '0899999999', // ระบุเมื่อเครือข่ายบังคับย้ายค่าโทรเข้าเบอร์ใหม่
  });
  console.log('Refund ID:', refund.refundId);
} catch (error) {
  if (isWePayRefundError(error)) {
    console.error(error.code, error.descriptionTh);
  }
}
```

## การตั้งค่า `authMode`

ในเอกสาร PDF ฉบับปรับปรุง **27 ส.ค. 2569** ทั้งตารางพารามิเตอร์และตัวอย่าง Request ทุกจุดปรับมาใช้ `username` และ `password_hash = MD5(password)` ตัวพิมพ์เล็กตรงกันทั้งหมดแล้ว (ยังคงตัวเลือก `authMode: 'password'` ไว้เผื่อระบบรุ่นเก่าที่ยังต้องการส่งรหัสผ่านตรง)

ไลบรารีตั้งค่าเริ่มต้นตามตารางพารามิเตอร์ (`username` + `password_hash` แบบ MD5) และรองรับการปรับแต่งหากเซิร์ฟเวอร์จริงต่างออกไป:

| Option | ค่าเริ่มต้น | คำอธิบาย |
| :--- | :--- | :--- |
| `authMode` | `'password_hash'` | `'password_hash'` (ส่ง `password_hash = MD5(password)`) หรือ `'password'` (ส่ง `password` ดิบ) |
| `usernameField` | `'username'` | เปลี่ยนชื่อคีย์ username (เช่น `'Username'`) |
| `passwordField` | ตาม `authMode` | เปลี่ยนชื่อคีย์รหัสผ่าน (เช่น `'Password_hash'` หรือ `'password'`) |
| `hashPassword` | ตาม `authMode` | บังคับเปิด/ปิดการแฮช MD5 (เช่น ส่งคีย์ `password` แต่ค่าเป็น MD5) |
| `payeeInfoAsBoolean` | `false` | ส่ง `payee_info` เป็น `'true'` (ตามตัวอย่าง PDF หน้า 6) หรือ `true` (boolean) |
| `validateInputs` | `true` | ตรวจ `destRef`, `respUrl`, `payToAmount` และ `discountValidation` ก่อนยิง HTTP |

## ขีดจำกัดอัตราการเรียก (Rate Limit) และหมายเหตุเสริม

- **Rate Limit:** ระบบ wePAY รองรับสูงสุดไม่เกิน **4 requests ต่อวินาที** (`WEPAY_MAX_REQUESTS_PER_SECOND`) หากเกินจะได้รับรหัส `10003` (`error.isRateLimited === true`) ควรจำกัดอัตราฝั่งแอปหรือคิวของคุณเอง
- **RazerPayment / OneOnePayment Inquiry:** เอกสารเสริมไม่ได้ระบุโครงสร้างฟิลด์กรณีสำเร็จ จึงคืนค่าในรูป `result.data` (รองรับ generic `TData`) และโยน `WePayInquiryError` เมื่อเซิร์ฟเวอร์ตอบกลับ `error: true` หรือ `success: false`

## คำสั่งพัฒนาและทดสอบ

```bash
npm run typecheck      # ตรวจ TypeScript แบบ strict (src + tests + examples)
npm run build          # คอมไพล์ dual ESM + CJS พร้อม .d.ts และ source maps
npm test               # รันชุดทดสอบทั้งหมดด้วย node --test
npm run test:exports   # ทดสอบทั้ง ESM import และ CJS require จาก dist/
```

## License

MIT
