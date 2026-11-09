import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRateLimit, MemoryRateStore } from './rate-limit';

test('MemoryRateStore enforces fixed window limit and resets after window expires', async () => {
  let now = 1_000_000;
  const store = new MemoryRateStore(() => now);
  const rule = { tier: 'auth' as const, max: 3, windowSeconds: 60 };

  const r1 = await evaluateRateLimit(store, rule, 'ip:192.168.1.10');
  const r2 = await evaluateRateLimit(store, rule, 'ip:192.168.1.10');
  const r3 = await evaluateRateLimit(store, rule, 'ip:192.168.1.10');
  const r4 = await evaluateRateLimit(store, rule, 'ip:192.168.1.10');

  assert.equal(r1.limited, false);
  assert.equal(r1.remaining, 2);
  assert.equal(r2.limited, false);
  assert.equal(r3.limited, false);
  assert.equal(r3.remaining, 0);
  assert.equal(r4.limited, true);
  assert.equal(r4.retryAfterSeconds, 60);

  // Hết 60 giây cửa sổ → cho phép lại
  now += 60_001;
  const r5 = await evaluateRateLimit(store, rule, 'ip:192.168.1.10');
  assert.equal(r5.limited, false);
  assert.equal(r5.count, 1);
});

