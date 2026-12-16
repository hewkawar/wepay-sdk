import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCallbackAck,
  generateDestRef,
  hashPasswordMd5,
  isAllowedIp,
  isValidDestRef,
  normalizePhoneNumber,
  parseFormBody,
  parseRefundResponse,
  readRawBody,
} from '../src/index.js';
import { Readable } from 'node:stream';

describe('utils', () => {
  it('hashes password with lowercase MD5 hex', () => {
    assert.equal(hashPasswordMd5('test'), '098f6bcd4621d373cade4e832627b4f6');
  });

  it('validates dest_ref according to wePAY regex (alphanumeric, 1-20 chars)', () => {
    assert.equal(isValidDestRef('A1123'), true);
    assert.equal(isValidDestRef('20130708112255'), true);
    assert.equal(isValidDestRef('5209d15c102b60000002'), true); // 20 chars
    assert.equal(isValidDestRef(''), false);
    assert.equal(isValidDestRef('5209d15c102b600000021'), false); // 21 chars
    assert.equal(isValidDestRef('ORDER-123'), false);
    assert.equal(isValidDestRef('ORDER_123'), false);
    assert.equal(isValidDestRef('ORDER 123'), false);
  });

  it('generates valid unique dest_ref values within 20 chars', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const ref = generateDestRef('MT');
      assert.equal(isValidDestRef(ref), true, `invalid ref: ${ref}`);
      assert.ok(ref.startsWith('MT'));
      assert.ok(ref.length <= 20);
      seen.add(ref);
    }
    assert.equal(seen.size, 50);
  });

  it('strips non-alphanumeric characters from generateDestRef prefix', () => {
    const ref = generateDestRef('ORD-_!');
    assert.equal(isValidDestRef(ref), true);
    assert.ok(ref.startsWith('ORD'));
  });

  it('normalizes Thai phone numbers by removing hyphens and spaces', () => {
    assert.equal(normalizePhoneNumber('081-234-5678'), '0812345678');
    assert.equal(normalizePhoneNumber(' 081 2345678 '), '0812345678');
  });

  it('matches IP allowlist including IPv4-mapped IPv6 addresses', () => {
    const allowlist = ['203.0.113.10', '198.51.100.2'];
    assert.equal(isAllowedIp('203.0.113.10', allowlist), true);
    assert.equal(isAllowedIp('::ffff:203.0.113.10', allowlist), true);
    assert.equal(isAllowedIp('203.0.113.99', allowlist), false);
    assert.equal(isAllowedIp(undefined, allowlist), false);
    assert.equal(isAllowedIp('203.0.113.10', []), false);
  });

  it('parses form bodies from string, Uint8Array, URLSearchParams, and plain objects', () => {
    assert.deepEqual(parseFormBody('a=1&b=hello%20world'), { a: '1', b: 'hello world' });
    assert.deepEqual(parseFormBody(Buffer.from('dest_ref=ABC&status=2')), {
      dest_ref: 'ABC',
      status: '2',
    });
    assert.deepEqual(parseFormBody(new URLSearchParams({ x: '10', y: '20' })), {
      x: '10',
      y: '20',
    });
    assert.deepEqual(parseFormBody({ dest_ref: 'XYZ', status: 2, ignored: undefined }), {
      dest_ref: 'XYZ',
      status: '2',
    });
  });

  it('reads raw body from an async iterable stream and enforces maxBytes', async () => {
    const stream = Readable.from([Buffer.from('dest_ref='), 'ABC123']);
    assert.equal(await readRawBody(stream), 'dest_ref=ABC123');

    const tooBig = Readable.from([Buffer.alloc(1024, 'a')]);
    await assert.rejects(() => readRawBody(tooBig, 100), /exceeds/i);
  });

  it('formats callback ACK text and strips newlines', () => {
    assert.equal(formatCallbackAck(true), 'SUCCEED');
    assert.equal(formatCallbackAck(true, 'ORDER_ID=10'), 'SUCCEED|ORDER_ID=10');
    assert.equal(formatCallbackAck(false), 'ERROR');
    assert.equal(formatCallbackAck(false, 'DB_GONE_AWAY'), 'ERROR|DB_GONE_AWAY');
    assert.equal(formatCallbackAck(true, 'ID=1\r\nINJECT'), 'SUCCEED|ID=1INJECT');
  });

  it('parses SUCCEED|RID and ERROR|... responses from refund endpoint', () => {
    assert.deepEqual(parseRefundResponse('SUCCEED|RID=1234\r\n'), {
      ok: true,
      refundId: '1234',
      raw: 'SUCCEED|RID=1234',
    });
    assert.deepEqual(parseRefundResponse('ERROR|EXCESS_THE_TIME_LIMIT'), {
      ok: false,
      code: 'ERROR|EXCESS_THE_TIME_LIMIT',
      raw: 'ERROR|EXCESS_THE_TIME_LIMIT',
    });
    assert.throws(() => parseRefundResponse('unexpected garbage'));
  });
});
