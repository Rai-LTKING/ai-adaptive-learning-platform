import assert from 'node:assert/strict';
import test from 'node:test';
import { LoadBalancer } from './load-balancer';

test('Round-Robin distributes traffic evenly across healthy upstream instances', () => {
  const lb = new LoadBalancer({
    lms: ['http://127.0.0.1:4000', 'http://127.0.0.1:4001', 'http://127.0.0.1:4002'],
    collab: ['http://127.0.0.1:5002'],
    analytics: ['http://127.0.0.1:5003'],
    ai: ['http://127.0.0.1:8000'],
  });

  assert.equal(lb.selectTarget('lms').url, 'http://127.0.0.1:4000');
  assert.equal(lb.selectTarget('lms').url, 'http://127.0.0.1:4001');
  assert.equal(lb.selectTarget('lms').url, 'http://127.0.0.1:4002');
  assert.equal(lb.selectTarget('lms').url, 'http://127.0.0.1:4000');
});

test('Circuit breaker marks failing upstream unhealthy and recovers after cooldown', () => {
  let currentTime = 1_000_000;
  const lb = new LoadBalancer(
    {
      lms: ['http://127.0.0.1:4000', 'http://127.0.0.1:4001'],
      collab: ['http://127.0.0.1:5002'],
      analytics: ['http://127.0.0.1:5003'],
      ai: ['http://127.0.0.1:8000'],
    },
    { maxFailures: 2, cooldownMs: 10_000, now: () => currentTime },
  );

  lb.markStart('lms', 'http://127.0.0.1:4000');
  lb.markFailure('lms', 'http://127.0.0.1:4000');
  lb.markStart('lms', 'http://127.0.0.1:4000');
  lb.markFailure('lms', 'http://127.0.0.1:4000');

  // Instance :4000 đã lỗi 2 lần liên tiếp → mọi lượt chọn đều sang :4001
  assert.equal(lb.selectTarget('lms').url, 'http://127.0.0.1:4001');
  assert.equal(lb.selectTarget('lms').url, 'http://127.0.0.1:4001');

  // Hết thời gian cooldown 10 giây → :4000 tự mở lại
  currentTime += 10_001;
  const urls = [lb.selectTarget('lms').url, lb.selectTarget('lms').url];
  assert.ok(urls.includes('http://127.0.0.1:4000'));
  assert.ok(urls.includes('http://127.0.0.1:4001'));
});

test('Least-Active tie-breaker prefers idle instance over busy instance', () => {
  const lb = new LoadBalancer({
    lms: ['http://127.0.0.1:4000', 'http://127.0.0.1:4001'],
    collab: ['http://127.0.0.1:5002'],
    analytics: ['http://127.0.0.1:5003'],
    ai: ['http://127.0.0.1:8000'],
  });

  lb.markStart('lms', 'http://127.0.0.1:4000');
  assert.equal(lb.selectTarget('lms').url, 'http://127.0.0.1:4001');
  lb.markSuccess('lms', 'http://127.0.0.1:4000', 18);
  assert.equal(lb.getPool('lms')[0].lastLatencyMs, 18);
});

test('setPool dynamically replaces upstream instances and strips /api/ai suffixes', () => {
  const lb = new LoadBalancer({
    lms: ['http://127.0.0.1:4000'],
    collab: ['http://127.0.0.1:5002'],
    analytics: ['http://127.0.0.1:5003'],
    ai: ['http://127.0.0.1:8000'],
  });

  const pool = lb.setPool('ai', ['https://ai-backup.onrender.com/api/ai/', 'https://ai-2.trycloudflare.com/']);
  assert.equal(pool.length, 2);
  assert.equal(pool[0].url, 'https://ai-backup.onrender.com');
  assert.equal(pool[1].url, 'https://ai-2.trycloudflare.com');
  assert.equal(lb.selectTarget('ai').url, 'https://ai-backup.onrender.com');
});

