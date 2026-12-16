import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WePayClient,
  createWePayClient,
  parsePaymentCallback,
  type PaymentCallbackPayload,
} from '../src/index.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
type Expect<T extends true> = T;

// Type-level checks (verified by tsc)
function _typeAssertions(): void {
  // Without defaultRespUrl: respUrl is required
  const withoutDefault = new WePayClient({ username: 'u', password: 'p' });
  void withoutDefault.topupMobile({
    destRef: 'A1',
    payToAmount: 10,
    payToCompany: '12CALL',
    payToRef1: '0812345678',
    respUrl: 'https://example.com/cb',
  });
  void withoutDefault.topupMobile(
    // @ts-expect-error respUrl must be provided when defaultRespUrl is not configured
    {
      destRef: 'A1',
      payToAmount: 10,
      payToCompany: '12CALL',
      payToRef1: '0812345678',
    },
  );

  // With defaultRespUrl: respUrl is optional
  const withDefault = createWePayClient({
    username: 'u',
    password: 'p',
    defaultRespUrl: 'https://example.com/cb',
  });
  void withDefault.buyCashCard({
    destRef: 'C1',
    payToAmount: 150,
    payToCompany: 'TMN',
  });
  void withDefault.requestRefund({
    destRef: 'R1',
    payToCompany: 'TMVH',
    transactionId: '123',
  });

  // Cannot pass both password and passwordHash
  new WePayClient(
    // @ts-expect-error password and passwordHash are mutually exclusive
    {
      username: 'u',
      password: 'p',
      passwordHash: '098f6bcd4621d373cade4e832627b4f6',
    },
  );

  // WePayClient<string> is assignable to WePayClient (default undefined)
  const acceptsBase = (_c: WePayClient): void => {};
  acceptsBase(withDefault);
  acceptsBase(withoutDefault);

  // Discriminated union narrowing on PaymentCallbackPayload
  const cb: PaymentCallbackPayload = parsePaymentCallback(
    'dest_ref=A1&transaction_id=1&status=2',
  );
  if (cb.isSuccess) {
    type _S = Expect<Equal<typeof cb.status, 2>>;
    const _ok: _S = true;
    void _ok;
  } else {
    type _F = Expect<Equal<typeof cb.status, 4>>;
    const _fail: _F = true;
    void _fail;
  }
}

describe('type-level assertions', () => {
  it('compiles cleanly under strict TypeScript settings', () => {
    assert.equal(typeof _typeAssertions, 'function');
  });
});
