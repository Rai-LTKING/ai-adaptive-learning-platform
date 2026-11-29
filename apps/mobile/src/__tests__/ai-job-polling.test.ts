import { backoffInterval, jobStartedAt } from '@/lib/query-policy';

describe('AI job polling', () => {
  it('keeps polling a fresh job and gives up only after the wait limit, measured on the device clock', () => {
    const t0 = 1_800_000_000_000;
    const startedAt = jobStartedAt('job-1', t0);
    expect(jobStartedAt('job-1', t0 + 60_000)).toBe(startedAt); // lần thấy sau không dời mốc
    const opts = { base: 5000, max: 20_000, giveUpMs: 10 * 60_000 };
    expect(backoffInterval(1, startedAt, t0 + 1000, opts)).toBe(5000);
    expect(backoffInterval(3, startedAt, t0 + 60_000, opts)).toBe(20_000);
    expect(backoffInterval(30, startedAt, t0 + 11 * 60_000, opts)).toBe(false);
  });
});
