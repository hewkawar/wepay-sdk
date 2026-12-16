import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WePayParseError,
  handlePaymentCallback,
  handleRefundCallback,
  parsePaymentCallback,
  parseRefundCallback,
} from '../src/index.js';

describe('webhooks', () => {
  it('parses mobile topup success callback (PDF page 9)', () => {
    const payload = parsePaymentCallback({
      dest_ref: '5209d15c102b60000002',
      transaction_id: '3871249',
      sms: 'success:เติมเงิน20.00บ.ให้0806548040,mCASHคงเหลือ37,421.17บ. 13/08/2013 13:25 TXID:1933602087',
      status: '2',
      operator_trxnsid: '1933602087',
    });

    assert.equal(payload.destRef, '5209d15c102b60000002');
    assert.equal(payload.transactionId, '3871249');
    assert.equal(payload.status, 2);
    assert.equal(payload.isSuccess, true);
    assert.equal(payload.isFailed, false);
    assert.equal(payload.operatorTransactionId, '1933602087');
    assert.equal(payload.cashcard, null);
    assert.equal(payload.cashcardRef1, null);
    assert.equal(payload.cashcardRef2, null);
  });

  it('parses URL-encoded cashcard callback and normalizes literal "null" operator_trxnsid (PDF page 9)', () => {
    const raw =
      'dest_ref=999A7A82CB20&transaction_id=123480969&sms=serial_no%3A062448236583111111%2Cpassword%3A61616935111111&status=2&operator_trxnsid=null&cashcard_ref1=062448236583111111&cashcard_ref2=61616935111111';
    const payload = parsePaymentCallback(raw);

    assert.equal(payload.destRef, '999A7A82CB20');
    assert.equal(payload.transactionId, '123480969');
    assert.equal(payload.sms, 'serial_no:062448236583111111,password:61616935111111');
    assert.equal(payload.operatorTransactionId, null);
    assert.equal(payload.cashcardRef1, '062448236583111111');
    assert.equal(payload.cashcardRef2, '61616935111111');
    assert.deepEqual(payload.cashcard, {
      ref1: '062448236583111111',
      ref2: '61616935111111',
    });
  });

  it('parses failed payment callback with status 4', () => {
    const payload = parsePaymentCallback(
      'dest_ref=AA12345&transaction_id=131563260&sms=หมายเลขที่ทำรายการไม่ตรงกับเครือข่ายที่ท่านเลือก&status=4&operator_trxnsid=null',
    );
    assert.equal(payload.status, 4);
    assert.equal(payload.isSuccess, false);
    assert.equal(payload.isFailed, true);
    assert.equal(payload.operatorTransactionId, null);
  });

  it('throws WePayParseError for invalid payment callback status or missing fields', () => {
    assert.throws(() => parsePaymentCallback('dest_ref=A1&transaction_id=1&status=9'), WePayParseError);
    assert.throws(() => parsePaymentCallback('status=2'), WePayParseError);
  });

  it('parses refund callback for full, partial, and zero drawn_amount (PDF page 12)', () => {
    const full = parseRefundCallback(
      'dest_ref=5209d15c102b60000002&transaction_id=123456&refund_id=1234&drawn_amount=50.00',
    );
    assert.equal(full.destRef, '5209d15c102b60000002');
    assert.equal(full.transactionId, '123456');
    assert.equal(full.refundId, '1234');
    assert.equal(full.drawnAmount, '50.00');
    assert.equal(full.drawnAmountNumber, 50);
    assert.equal(full.isRefunded, true);

    const zero = parseRefundCallback(
      'dest_ref=5209d15c102b60000002&transaction_id=123456&refund_id=1234&drawn_amount=0.00',
    );
    assert.equal(zero.drawnAmount, '0.00');
    assert.equal(zero.drawnAmountNumber, 0);
    assert.equal(zero.isRefunded, false);

    assert.throws(
      () => parseRefundCallback('dest_ref=A1&transaction_id=1&refund_id=2&drawn_amount=abc'),
      WePayParseError,
    );
  });

  it('handlePaymentCallback checks IP allowlist, parses payload, and formats ACK', async () => {
    const raw = 'dest_ref=ORD10&transaction_id=99&status=2&operator_trxnsid=TX9&sms=ok';

    const forbidden = await handlePaymentCallback(raw, async () => 'ORDER_ID=10', {
      clientIp: '10.0.0.1',
      allowedIps: ['203.0.113.10'],
    });
    assert.equal(forbidden.ok, false);
    assert.equal(forbidden.httpStatus, 403);
    assert.equal(forbidden.body, 'ERROR|FORBIDDEN_IP');

    const ok = await handlePaymentCallback(raw, async (cb) => `DEST_REF=${cb.destRef}`, {
      clientIp: '::ffff:203.0.113.10',
      allowedIps: ['203.0.113.10'],
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.httpStatus, 200);
    assert.equal(ok.contentType, 'text/plain; charset=utf-8');
    assert.equal(ok.body, 'SUCCEED|DEST_REF=ORD10');

    const failedHandler = await handlePaymentCallback(
      raw,
      async () => {
        throw new Error('sensitive db password leak');
      },
      { errorDetail: 'DB_GONE_AWAY' },
    );
    assert.equal(failedHandler.ok, false);
    assert.equal(failedHandler.httpStatus, 200);
    assert.equal(failedHandler.body, 'ERROR|DB_GONE_AWAY');
  });

  it('handleRefundCallback parses payload and handles invalid payloads cleanly', async () => {
    const bad = await handleRefundCallback('invalid', async () => undefined);
    assert.equal(bad.ok, false);
    assert.equal(bad.httpStatus, 400);
    assert.equal(bad.body, 'ERROR|INVALID_PAYLOAD');

    const ok = await handleRefundCallback(
      'dest_ref=REF1&transaction_id=10&refund_id=55&drawn_amount=30.00',
      async (cb) => `RID=${cb.refundId}`,
    );
    assert.equal(ok.ok, true);
    assert.equal(ok.body, 'SUCCEED|RID=55');
  });
});
