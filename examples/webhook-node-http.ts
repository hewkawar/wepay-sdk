import http from 'node:http';
import {
  WePayClient,
  handlePaymentCallback,
  handleRefundCallback,
  readRawBody,
} from '../src/index.js';

const wepay = new WePayClient({
  username: process.env['WEPAY_USERNAME'] ?? 'test',
  password: process.env['WEPAY_PASSWORD'] ?? 'test',
});

// ใส่รายการ IP ที่ wePAY แจ้งไว้สำหรับยิง Callback (เว้นว่างเพื่อปิดการตรวจในตัวอย่างนี้)
const ALLOWED_IPS = process.env['WEPAY_CALLBACK_IPS']
  ? process.env['WEPAY_CALLBACK_IPS'].split(',').map((ip) => ip.trim()).filter(Boolean)
  : undefined;

const server = http.createServer(async (req, res) => {
  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  // อ่าน raw body โดยตรงเพื่อรองรับทั้ง "application/x-www-form-urlencoded"
  // และกรณี "x-www-form-urlencoded" ที่ไม่มี "application/" นำหน้าตามตัวอย่างใน PDF
  const rawBody = await readRawBody(req);
  const clientIp = req.socket.remoteAddress;

  if (req.url === '/webhooks/wepay/payment') {
    const result = await handlePaymentCallback(
      rawBody,
      async (cb) => {
        // แนะนำ: ยืนยันผลซ้ำกับ get_output เนื่องจากเอกสาร wePAY ไม่มี Callback Signature
        const check = await wepay.verifyPaymentCallback(cb);
        if (!check.verified) {
          throw new Error(`Verification failed: ${check.reason ?? 'unknown'}`);
        }

        if (cb.isSuccess) {
          console.log('Payment succeeded:', cb.destRef, cb.transactionId, cb.cashcard);
        } else {
          console.log('Payment failed (refunded to wePAY balance):', cb.destRef, cb.sms);
        }

        // TODO: อัปเดตฐานข้อมูลแบบ idempotent (หากปิดสถานะไปแล้วให้ข้ามและคืน detail เดิม)
        return `DEST_REF=${cb.destRef}`;
      },
      {
        clientIp,
        allowedIps: ALLOWED_IPS,
        errorDetail: 'PROCESSING_FAILED',
      },
    );

    res.writeHead(result.httpStatus, { 'Content-Type': result.contentType });
    res.end(result.body);
    return;
  }

  if (req.url === '/webhooks/wepay/refund') {
    const result = await handleRefundCallback(
      rawBody,
      async (cb) => {
        console.log(
          'Refund result:',
          cb.refundId,
          cb.transactionId,
          cb.drawnAmount,
          'refunded?',
          cb.isRefunded,
        );
        return `RID=${cb.refundId}`;
      },
      {
        clientIp,
        allowedIps: ALLOWED_IPS,
      },
    );

    res.writeHead(result.httpStatus, { 'Content-Type': result.contentType });
    res.end(result.body);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

const port = Number(process.env['PORT'] ?? 3000);
server.listen(port, () => {
  console.log(`wePAY webhook server listening on http://127.0.0.1:${port}`);
});
