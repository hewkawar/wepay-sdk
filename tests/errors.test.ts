import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEPAY_MAX_REQUESTS_PER_SECOND,
  WEPAY_REFUND_ERROR_CODES,
  WEPAY_STATUS_CODES,
  WePayApiError,
  WePayError,
  WePayInquiryError,
  WePayRefundError,
  isWePayApiError,
  isWePayError,
  isWePayInquiryError,
  isWePayRefundError,
} from '../src/index.js';

describe('constants and errors', () => {
  it('defines all 27 JSON status codes from PDF page 14', () => {
    const expected = [
      '00000', '10001', '10002', '10003', '10004',
      '20001', '20003', '20004', '20005',
      '30001', '30002', '30003', '30004', '30005', '30006', '30007', '30008',
      '30009', '30010', '30011', '30012', '30013',
      '30016', '30017', '30018', '30019', '30020',
    ];
    assert.deepEqual(Object.keys(WEPAY_STATUS_CODES).sort(), expected.sort());
    assert.equal(Object.keys(WEPAY_STATUS_CODES).length, 27);
  });

  it('defines all 16 refund ERROR codes from PDF pages 10-11', () => {
    const expected = [
      'ERROR|ACCESS_DENIED',
      'ERROR|INVALID_USERNAME',
      'ERROR|INCORRECT_USERNAME',
      'ERROR|INVALID_PASSWORD',
      'ERROR|INCORRECT_PASSWORD',
      'ERROR|NOT_ALLOWED_API',
      'ERROR|INVALID_RESP_URL',
      'ERROR|INVALID_DEST_REF',
      'ERROR|INVALID_COMPANY',
      'ERROR|THIS_COMPANY_DOES_NOT_ALLOW_REFUND',
      'ERROR|THIS_COMPANY_REQUIRES_NEW_MSISDN',
      'ERROR|INVALID_TRANSACTION_ID',
      'ERROR|TRANSACTION_NOT_FOUND',
      'ERROR|TRANSACTION_IS_BEING_PROCESSED',
      'ERROR|TRANSACTION_IS_NOT_SUCCESS',
      'ERROR|EXCESS_THE_TIME_LIMIT',
    ];
    assert.deepEqual(Object.keys(WEPAY_REFUND_ERROR_CODES).sort(), expected.sort());
    assert.equal(Object.keys(WEPAY_REFUND_ERROR_CODES).length, 16);
  });

  it('exposes semantic flags and descriptions on WePayApiError', () => {
    const pending = new WePayApiError({ code: '30004' });
    assert.equal(pending.isPending, true);
    assert.equal(pending.isDuplicate, false);
    assert.equal(pending.isRetryable, false);
    assert.equal(isWePayError(pending), true);
    assert.equal(isWePayApiError(pending), true);
    assert.equal(pending instanceof WePayError, true);

    const dup = new WePayApiError({ code: '30016' });
    assert.equal(dup.isDuplicate, true);

    const rateLimited = new WePayApiError({ code: '10003' });
    assert.equal(rateLimited.isRateLimited, true);
    assert.equal(rateLimited.isRetryable, true);
    assert.equal(rateLimited.category, 'internal');
    assert.equal(pending.isRateLimited, false);
    assert.equal(WEPAY_MAX_REQUESTS_PER_SECOND, 4);

    const inquiryErr = new WePayInquiryError('razer', { error: true, message: 'Bad token' });
    assert.equal(isWePayInquiryError(inquiryErr), true);
    assert.equal(isWePayError(inquiryErr), true);
    assert.equal(inquiryErr.provider, 'razer');
    assert.equal(inquiryErr.errorMessage, 'Bad token');

    const notFound = new WePayApiError({ code: '30001', desc: 'Company Not Found' });
    assert.equal(notFound.desc, 'Company Not Found');
    assert.match(notFound.message, /30001/);
    assert.match(notFound.message, /Company Not Found/);

    const unknown = new WePayApiError({ code: '99999' });
    assert.equal(unknown.category, 'unknown');
  });

  it('exposes refund metadata on WePayRefundError', () => {
    const err = new WePayRefundError('ERROR|THIS_COMPANY_REQUIRES_NEW_MSISDN');
    assert.equal(isWePayRefundError(err), true);
    assert.equal(err.code, 'ERROR|THIS_COMPANY_REQUIRES_NEW_MSISDN');
    assert.equal(err.category, 'company');
    assert.match(err.descriptionTh, /new_msisdn/);

    const unknown = new WePayRefundError('ERROR|SOMETHING_NEW');
    assert.equal(unknown.category, 'unknown');
  });
});
