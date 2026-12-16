import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { inspect } from 'node:util';
import type { AddressInfo } from 'node:net';
import {
  WEPAY_MAX_REQUESTS_PER_SECOND,
  WePayApiError,
  WePayClient,
  WePayHttpError,
  WePayInquiryError,
  WePayRefundError,
  WePayTimeoutError,
  WePayValidationError,
  createWePayClient,
  getServiceCatalog,
  inquireOneOnePayment,
  inquireRazerPayment,
} from '../src/index.js';

interface RecordedRequest {
  method: string;
  url: string;
  contentType: string;
  body: string;
  headers: http.IncomingHttpHeaders;
}

async function withMockServer(
  handler: (req: RecordedRequest, res: http.ServerResponse) => void,
  run: (baseUrl: string, requests: RecordedRequest[]) => Promise<void>,
): Promise<void> {
  const requests: RecordedRequest[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const recorded: RecordedRequest = {
        method: req.method ?? '',
        url: req.url ?? '',
        contentType: req.headers['content-type'] ?? '',
        body: Buffer.concat(chunks).toString('utf8'),
        headers: req.headers,
      };
      requests.push(recorded);
      handler(recorded, res);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`, requests);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

describe('WePayClient (over real local HTTP server)', () => {
  it('calls getBalance with MD5 password_hash by default and normalizes string/number balances', async () => {
    await withMockServer(
      (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"code":"00000","ledger_balance":"299987.74","available_balance":299987.74}');
      },
      async (baseUrl, requests) => {
        const client = new WePayClient({ username: 'test', password: 'test', baseUrl });
        const balance = await client.getBalance();

        assert.equal(requests.length, 1);
        assert.equal(requests[0]?.url, '/client_api.json.php');
        assert.equal(requests[0]?.method, 'POST');
        assert.match(requests[0]?.contentType ?? '', /^application\/json/);
        assert.deepEqual(JSON.parse(requests[0]?.body ?? '{}'), {
          username: 'test',
          password_hash: '098f6bcd4621d373cade4e832627b4f6',
          type: 'balance_inquiry',
        });

        assert.equal(balance.code, '00000');
        assert.equal(balance.ledgerBalance, '299987.74');
        assert.equal(balance.availableBalance, '299987.74');
        assert.equal(balance.ledgerBalanceNumber, 299987.74);
        assert.equal(balance.availableBalanceNumber, 299987.74);
      },
    );
  });

  it('supports passwordHash, authMode "password", and custom auth field names', async () => {
    await withMockServer(
      (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"code":"00000","ledger_balance":"10.00","available_balance":10}');
      },
      async (baseUrl, requests) => {
        const preHashed = createWePayClient({
          username: 'u1',
          passwordHash: '098f6bcd4621d373cade4e832627b4f6',
          usernameField: 'Username',
          passwordField: 'Password_hash',
          baseUrl,
        });
        await preHashed.getBalance();
        assert.deepEqual(JSON.parse(requests[0]?.body ?? '{}'), {
          Username: 'u1',
          Password_hash: '098f6bcd4621d373cade4e832627b4f6',
          type: 'balance_inquiry',
        });

        const plain = new WePayClient({
          username: 'u2',
          password: 'secret',
          authMode: 'password',
          baseUrl,
        });
        await plain.getBalance();
        assert.deepEqual(JSON.parse(requests[1]?.body ?? '{}'), {
          username: 'u2',
          password: 'secret',
          type: 'balance_inquiry',
        });
      },
    );
  });

  it('calls getPayeeInfo and throws WePayApiError on 30001', async () => {
    await withMockServer(
      (req, res) => {
        const body = JSON.parse(req.body) as { pay_to_company: string };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (body.pay_to_company === '12CALL') {
          res.end(
            '{"code":"00000","service_name":"\\u0e40\\u0e2d\\u0e44\\u0e2d\\u0e40\\u0e2d\\u0e2a \\u0e27\\u0e31\\u0e19-\\u0e17\\u0e39-\\u0e04\\u0e2d\\u0e25!","discount":3.5,"fee":0,"ref1":{"title":null,"min_length":10,"max_length":10},"ref2":{"title":null,"min_length":null,"max_length":null},"ref3":{"title":null,"min_length":null,"max_length":null},"ref4":{"title":null,"min_length":null,"max_length":null},"ref5":{"title":null,"min_length":null,"max_length":null},"ref6":{"title":null,"min_length":null,"max_length":null},"sof_min":5,"sof_max":1500,"sof_defined_amounts":[5,10,20]}',
          );
        } else {
          res.end('{"code":"30001","desc":"Company Not Found"}');
        }
      },
      async (baseUrl, requests) => {
        const client = new WePayClient({ username: 'test', password: 'test', baseUrl });
        const info = await client.getPayeeInfo({ type: 'mtopup', payToCompany: '12CALL' });
        assert.deepEqual(JSON.parse(requests[0]?.body ?? '{}'), {
          username: 'test',
          password_hash: '098f6bcd4621d373cade4e832627b4f6',
          type: 'mtopup',
          pay_to_company: '12CALL',
          payee_info: 'true',
        });
        assert.equal(info.serviceName, 'เอไอเอส วัน-ทู-คอล!');
        assert.equal(info.discount, 3.5);
        assert.deepEqual(info.refs.ref1, { title: null, minLength: 10, maxLength: 10 });
        assert.deepEqual(info.sofDefinedAmounts, [5, 10, 20]);

        await assert.rejects(
          () => client.getPayeeInfo({ type: 'mtopup', payToCompany: 'UNKNOWN' }),
          (err: unknown) => {
            assert.ok(err instanceof WePayApiError);
            assert.equal(err.code, '30001');
            assert.equal(err.desc, 'Company Not Found');
            return true;
          },
        );
      },
    );
  });

  it('sends billpay, mtopup, and cashcard (defaulting ref1 to 0000000000) and parses response', async () => {
    await withMockServer(
      (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          '{"bill_id":12345,"code":"00000","transaction_id":1111111,"queue_id":900,"total_amount":9.65,"balance":299978.09}',
        );
      },
      async (baseUrl, requests) => {
        const client = new WePayClient({
          username: 'test',
          password: 'test',
          baseUrl,
          defaultRespUrl: 'https://www.mywebsite.com/wepay_result.php',
        });

        await client.payBill({
          destRef: 'BILL12345',
          payToAmount: '1054.50',
          payToCompany: 'TRMV',
          payToRef1: '0812345678',
          payToRef2: 'REF2',
          payToBarcode1: 'BC1',
          extraRefs: { pay_to_ref4: 'REF4' },
        });
        assert.deepEqual(JSON.parse(requests[0]?.body ?? '{}'), {
          username: 'test',
          password_hash: '098f6bcd4621d373cade4e832627b4f6',
          resp_url: 'https://www.mywebsite.com/wepay_result.php',
          dest_ref: 'BILL12345',
          type: 'billpay',
          pay_to_amount: '1054.50',
          pay_to_company: 'TRMV',
          pay_to_ref1: '0812345678',
          pay_to_ref2: 'REF2',
          pay_to_barcode1: 'BC1',
          pay_to_ref4: 'REF4',
        });

        const topup = await client.topupMobile({
          destRef: 'MTOPUP12345',
          payToAmount: 10,
          payToCompany: '12CALL',
          payToRef1: '0812345678',
        });
        assert.equal(topup.billId, 12345);
        assert.equal(topup.transactionId, '1111111');
        assert.equal(topup.transactionIdNumber, 1111111);
        assert.equal(topup.queueId, 900);
        assert.equal(topup.totalAmount, 9.65);
        assert.equal(topup.balance, 299978.09);

        await client.buyCashCard({
          destRef: 'CASHCARD12345',
          payToAmount: 150,
          payToCompany: 'TMN',
        });
        assert.deepEqual(JSON.parse(requests[2]?.body ?? '{}'), {
          username: 'test',
          password_hash: '098f6bcd4621d373cade4e832627b4f6',
          resp_url: 'https://www.mywebsite.com/wepay_result.php',
          dest_ref: 'CASHCARD12345',
          type: 'cashcard',
          pay_to_amount: '150',
          pay_to_company: 'TMN',
          pay_to_ref1: '0000000000',
        });
      },
    );
  });

  it('calls getPaymentOutput and verifies callback payloads', async () => {
    await withMockServer(
      (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            code: '00000',
            output:
              'dest_ref=AA12345&transaction_id=131563260&sms=หมายเลขที่ทำรายการไม่ตรงกับเครือข่ายที่ท่านเลือก&status=4&operator_trxnsid=null',
          }),
        );
      },
      async (baseUrl, requests) => {
        const client = new WePayClient({ username: 'test', password: 'test', baseUrl });
        const res = await client.getPaymentOutput(131563260);
        assert.deepEqual(JSON.parse(requests[0]?.body ?? '{}'), {
          username: 'test',
          password_hash: '098f6bcd4621d373cade4e832627b4f6',
          type: 'get_output',
          transaction_id: '131563260',
        });
        assert.equal(res.output.destRef, 'AA12345');
        assert.equal(res.output.status, 4);
        assert.equal(res.output.operatorTransactionId, null);

        const verified = await client.verifyPaymentCallback(res.output);
        assert.equal(verified.verified, true);

        const tampered = await client.verifyPaymentCallback({
          ...res.output,
          status: 2,
          isSuccess: true,
          isFailed: false,
        });
        assert.equal(tampered.verified, false);
        assert.match(tampered.reason ?? '', /status/i);
      },
    );
  });

  it('calls requestRefund using x-www-form-urlencoded and handles SUCCEED|RID & ERROR|...', async () => {
    await withMockServer(
      (req, res) => {
        const params = new URLSearchParams(req.body);
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        if (params.get('transaction_id') === '1234567') {
          res.end('SUCCEED|RID=1234');
        } else {
          res.end('ERROR|EXCESS_THE_TIME_LIMIT');
        }
      },
      async (baseUrl, requests) => {
        const client = new WePayClient({ username: 'test', password: 'test', baseUrl });
        const refund = await client.requestRefund({
          transactionId: '1234567',
          payToCompany: 'TMVH',
          destRef: '2013813132437635022',
          respUrl: 'https://www.partner.com/refund?a=1',
          newMsisdn: '0899999999',
        });

        assert.equal(requests[0]?.url, '/mtopup_refund_api.php');
        assert.match(requests[0]?.contentType ?? '', /^application\/x-www-form-urlencoded/);
        const sent = new URLSearchParams(requests[0]?.body ?? '');
        assert.equal(sent.get('transaction_id'), '1234567');
        assert.equal(sent.get('dest_ref'), '2013813132437635022');
        assert.equal(sent.get('resp_url'), 'https://www.partner.com/refund?a=1');
        assert.equal(sent.get('password_hash'), '098f6bcd4621d373cade4e832627b4f6');
        assert.equal(sent.get('new_msisdn'), '0899999999');
        assert.deepEqual(refund, { refundId: '1234', raw: 'SUCCEED|RID=1234' });

        await assert.rejects(
          () =>
            client.requestRefund({
              transactionId: '999',
              payToCompany: 'TMVH',
              destRef: 'REF2',
              respUrl: 'https://www.partner.com/refund',
            }),
          (err: unknown) => {
            assert.ok(err instanceof WePayRefundError);
            assert.equal(err.code, 'ERROR|EXCESS_THE_TIME_LIMIT');
            return true;
          },
        );
      },
    );
  });

  it('validates bad inputs before making network requests', async () => {
    let called = false;
    const client = new WePayClient({
      username: 'test',
      password: 'test',
      fetch: async () => {
        called = true;
        throw new Error('should not be called');
      },
    });

    await assert.rejects(
      () =>
        client.topupMobile({
          destRef: 'BAD-REF',
          payToAmount: 10,
          payToCompany: '12CALL',
          payToRef1: '0812345678',
          respUrl: 'https://example.com/cb',
        }),
      WePayValidationError,
    );
    await assert.rejects(
      () =>
        client.topupMobile({
          destRef: 'OK1',
          payToAmount: 0,
          payToCompany: '12CALL',
          payToRef1: '0812345678',
          respUrl: 'https://example.com/cb',
        }),
      WePayValidationError,
    );
    await assert.rejects(
      () =>
        client.topupMobile({
          destRef: 'OK2',
          payToAmount: 10,
          payToCompany: '12CALL',
          payToRef1: '0812345678',
          respUrl: 'ftp://example.com/cb',
        }),
      WePayValidationError,
    );
    assert.equal(called, false);
  });

  it('throws WePayHttpError on non-2xx responses and WePayTimeoutError on timeout', async () => {
    await withMockServer(
      (req, res) => {
        if (req.url === '/slow') {
          setTimeout(() => {
            res.writeHead(200);
            res.end('{}');
          }, 200);
          return;
        }
        res.writeHead(502, 'Bad Gateway');
        res.end('upstream down');
      },
      async (baseUrl) => {
        const client = new WePayClient({ username: 'test', password: 'test', baseUrl });
        await assert.rejects(
          () => client.getBalance(),
          (err: unknown) => {
            assert.ok(err instanceof WePayHttpError);
            assert.equal(err.status, 502);
            return true;
          },
        );

        const slowClient = new WePayClient({
          username: 'test',
          password: 'test',
          jsonEndpoint: `${baseUrl}/slow`,
          timeoutMs: 30,
        });
        await assert.rejects(() => slowClient.getBalance(), WePayTimeoutError);
      },
    );
  });

  it('redacts secrets in inspect() and JSON.stringify()', () => {
    const client = new WePayClient({ username: 'test', password: 'super-secret-value' });
    assert.equal(inspect(client).includes('super-secret-value'), false);
    assert.equal(inspect(client).includes('passwordHash'), false);
    assert.equal(JSON.stringify(client).includes('super-secret-value'), false);
    assert.equal(client.toString().includes('super-secret-value'), false);
  });

  it('overrides lowercase content-type headers without duplicating them', async () => {
    await withMockServer(
      (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"code":"00000","ledger_balance":"1","available_balance":1}');
      },
      async (baseUrl, requests) => {
        const client = new WePayClient({
          username: 'test',
          password: 'test',
          baseUrl: `${baseUrl}/`,
          headers: { 'content-type': 'text/plain', 'X-Custom': '1' },
        });
        await client.getBalance({ headers: { 'content-type': 'text/html' } });
        assert.equal(requests[0]?.contentType, 'application/json');
        assert.equal(requests[0]?.headers['x-custom'], '1');
      },
    );
  });

  it('supports payeeInfoAsBoolean, external AbortSignal, invalid JSON error, and constructor checks', async () => {
    assert.throws(
      () => new WePayClient({ username: '', password: 'p' }),
      WePayValidationError,
    );
    assert.throws(
      () =>
        new WePayClient({
          username: 'u',
          passwordHash: '098f6bcd4621d373cade4e832627b4f6',
          authMode: 'password',
        }),
      WePayValidationError,
    );

    const seenBodies: string[] = [];
    const boolClient = new WePayClient({
      username: 'u',
      password: 'p',
      payeeInfoAsBoolean: true,
      fetch: async (_url, init) => {
        seenBodies.push(String(init?.body ?? ''));
        return new Response(
          JSON.stringify({
            code: '00000',
            service_name: 'Test',
            discount: 0,
            fee: 0,
            ref1: { title: null, min_length: null, max_length: null },
            ref2: { title: null, min_length: null, max_length: null },
            ref3: { title: null, min_length: null, max_length: null },
            ref4: { title: null, min_length: null, max_length: null },
            ref5: { title: null, min_length: null, max_length: null },
            ref6: { title: null, min_length: null, max_length: null },
            sof_min: null,
            sof_max: null,
            sof_defined_amounts: [],
          }),
          { status: 200 },
        );
      },
    });
    await boolClient.getPayeeInfo({ type: 'billpay', payToCompany: 'MEA' });
    assert.equal(JSON.parse(seenBodies[0] ?? '{}').payee_info, true);

    const badJsonClient = new WePayClient({
      username: 'u',
      password: 'p',
      fetch: async () => new Response('<html>oops</html>', { status: 200 }),
    });
    await assert.rejects(() => badJsonClient.getBalance(), /Failed to parse JSON/);

    const controller = new AbortController();
    controller.abort(new Error('caller cancelled'));
    await assert.rejects(
      () => badJsonClient.getBalance({ signal: controller.signal }),
      /caller cancelled/,
    );
  });

  it('supports gtopup (topupGame), optional payToRef2/payToRef3 on any type, and discountValidation', async () => {
    await withMockServer(
      (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          '{"bill_id":55,"code":"00000","transaction_id":2222222,"queue_id":12,"total_amount":84,"balance":1000}',
        );
      },
      async (baseUrl, requests) => {
        const client = createWePayClient({
          username: 'test',
          password: 'test',
          baseUrl,
          defaultRespUrl: 'https://example.com/cb',
        });

        await client.topupGame({
          destRef: 'GAME1',
          payToCompany: 'PTPLANET',
          payToAmount: 100,
          payToRef1: '123456789 AS',
          payToRef2: 'EXTRA2',
          discountValidation: 16,
          extraRefs: { pay_to_ref4: 'R4' },
        });
        assert.deepEqual(JSON.parse(requests[0]?.body ?? '{}'), {
          username: 'test',
          password_hash: '098f6bcd4621d373cade4e832627b4f6',
          resp_url: 'https://example.com/cb',
          dest_ref: 'GAME1',
          type: 'gtopup',
          pay_to_amount: '100',
          pay_to_company: 'PTPLANET',
          pay_to_ref1: '123456789 AS',
          pay_to_ref2: 'EXTRA2',
          discount_validation: 16,
          pay_to_ref4: 'R4',
        });

        await client.topupMobile({
          destRef: 'MT2',
          payToCompany: '12CALL',
          payToAmount: 10,
          payToRef1: '0812345678',
          payToRef3: 'OPT3',
          discountValidation: '3.5',
        });
        assert.deepEqual(JSON.parse(requests[1]?.body ?? '{}'), {
          username: 'test',
          password_hash: '098f6bcd4621d373cade4e832627b4f6',
          resp_url: 'https://example.com/cb',
          dest_ref: 'MT2',
          type: 'mtopup',
          pay_to_amount: '10',
          pay_to_company: '12CALL',
          pay_to_ref1: '0812345678',
          pay_to_ref3: 'OPT3',
          discount_validation: '3.5',
        });

        await assert.rejects(
          () =>
            client.topupGame({
              destRef: 'GAMEBAD',
              payToCompany: 'FREEFIRE',
              payToAmount: 50,
              payToRef1: '12345678',
              discountValidation: -1,
            }),
          WePayValidationError,
        );
        await assert.rejects(
          () =>
            client.topupGame({
              destRef: 'GAMEBAD2',
              payToCompany: 'FREEFIRE',
              payToAmount: 50,
              payToRef1: '12345678',
              discountValidation: 'abc',
            }),
          WePayValidationError,
        );
        assert.equal(requests.length, 2);
      },
    );
  });

  it('fetches public service catalog (comp_export.php?json) standalone and via client', async () => {
    await withMockServer(
      (req, res) => {
        assert.equal(req.method, 'GET');
        assert.equal(req.url, '/comp_export.php?json');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: {
              mtopup: [
                {
                  company_id: '12CALL',
                  company_name: 'AIS',
                  fee: 0,
                  minimum_amount: 10,
                  maximum_amount: 1500,
                  refundable: true,
                  denomination: [{ price: 10, description: null }],
                },
              ],
              cashcard: [
                {
                  company_id: 'TMN',
                  company_name: 'TrueMoney',
                  fee: 0,
                  denomination: [{ price: 50, description: null, product_availability: false }],
                },
              ],
              gtopup: [
                {
                  company_id: 'PTPLANET',
                  company_name: 'Petit Planet',
                  fee: 0,
                  denomination: [{ price: 100, description: 'Pack', product_availability: true }],
                  gameservers: [{ value: 'AS', name: 'Asia' }],
                  congestion: [],
                  refs_format: { ref1: '/^[1-9]{1}[0-9]{1,9} [A-Z]{2}$/' },
                },
                {
                  company_id: 'KUROKOBSR',
                  company_name: 'Kuroko',
                  fee: 0,
                  denomination: [],
                  gameservers: [],
                  congestion: [],
                  refs_format: 8,
                },
              ],
              billpay: [
                {
                  company_id: 123,
                  company_name: '123 Service',
                  fee: 10,
                  minimum_amount: 1,
                  maximum_amount: 50000,
                  barcode_only: true,
                  refs: [{ key: 'ref1', name: 'Code' }],
                  additional_info: '',
                },
              ],
            },
          }),
        );
      },
      async (baseUrl, requests) => {
        const standalone = await getServiceCatalog({ baseUrl });
        assert.equal(standalone.mtopup[0]?.refundable, true);
        assert.equal(standalone.cashcard[0]?.denominations[0]?.productAvailability, false);
        assert.equal(standalone.gtopup[0]?.gameServers[0]?.value, 'AS');
        assert.deepEqual(standalone.gtopup[0]?.refsFormat, {
          ref1: '/^[1-9]{1}[0-9]{1,9} [A-Z]{2}$/',
        });
        assert.equal(standalone.gtopup[1]?.refsFormat, 8);
        assert.equal(standalone.billpay[0]?.companyId, '123');
        assert.equal(standalone.billpay[0]?.barcodeOnly, true);

        const client = new WePayClient({ username: 'u', password: 'p', baseUrl });
        const viaClient = await client.getServiceCatalog();
        assert.equal(viaClient.gtopup.length, 2);
        assert.equal(requests.length, 2);
      },
    );
  });

  it('calls RazerPayment and OneOnePayment inquiry endpoints and throws WePayInquiryError on error', async () => {
    await withMockServer(
      (req, res) => {
        const parsed = new URL(req.url, 'http://127.0.0.1');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (parsed.pathname === '/Inquiry/RazerPayment.php') {
          if (parsed.searchParams.get('ref1') === 'RZ123') {
            res.end(JSON.stringify({ amount: 300, currency: 'THB' }));
          } else {
            res.end(JSON.stringify({ error: true, message: 'Invalid Order Token' }));
          }
          return;
        }
        if (parsed.pathname === '/Inquiry/OneOnePayment.php') {
          if (parsed.searchParams.get('ref1') === '01KY7PJ5WTK4P3BHNZ41WE9GYK') {
            res.end(JSON.stringify({ success: true, amount: 150 }));
          } else {
            res.end(JSON.stringify({ success: false, error: true, message: 'Invalid Order Token' }));
          }
          return;
        }
        res.writeHead(404);
        res.end();
      },
      async (baseUrl) => {
        const razer = await inquireRazerPayment<{ amount: number; currency: string }>('RZ123', {
          baseUrl,
        });
        assert.equal(razer.provider, 'razer');
        assert.equal(razer.data.amount, 300);

        const client = new WePayClient({ username: 'u', password: 'p', baseUrl });
        const oneone = await client.inquireOneOnePayment<{ success: boolean; amount: number }>(
          '01KY7PJ5WTK4P3BHNZ41WE9GYK',
        );
        assert.equal(oneone.provider, 'oneone');
        assert.equal(oneone.data.amount, 150);

        await assert.rejects(
          () => client.inquireRazerPayment('BAD'),
          (err: unknown) => {
            assert.ok(err instanceof WePayInquiryError);
            assert.equal(err.provider, 'razer');
            assert.equal(err.errorMessage, 'Invalid Order Token');
            return true;
          },
        );
        await assert.rejects(
          () => inquireOneOnePayment('BAD', { baseUrl }),
          (err: unknown) => {
            assert.ok(err instanceof WePayInquiryError);
            assert.equal(err.provider, 'oneone');
            return true;
          },
        );
        await assert.rejects(() => inquireRazerPayment('   ', { baseUrl }), WePayValidationError);
        assert.equal(WEPAY_MAX_REQUESTS_PER_SECOND, 4);
      },
    );
  });
});
