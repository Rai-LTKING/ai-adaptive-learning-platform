import assert from 'node:assert/strict';
import test from 'node:test';
import { applyIntegrityEvent, integrityEventSchema, MAX_STORED_INTEGRITY_EVENTS, parseStoredEvents } from './integrity.service';

const now = new Date('2026-09-29T10:00:00.000Z');

test('leaving the page counts as a violation and returning records how long the student was away', () => {
  const left = applyIntegrityEvent({ tabSwitchCount: 0, events: [] }, { type: 'LEAVE_TAB' }, 0, now);
  assert.equal(left.tabSwitchCount, 1);
  assert.equal(left.isViolation, true);
  assert.equal(left.limitExceeded, false, '0 means warn only');
  assert.deepEqual(left.events, [{ type: 'LEAVE_TAB', at: now.toISOString() }]);

  const back = applyIntegrityEvent(left, { type: 'RETURN', duration_ms: 4200 }, 0, now);
  assert.equal(back.tabSwitchCount, 1);
  assert.equal(back.isViolation, false);
  assert.deepEqual(back.events, [{ type: 'LEAVE_TAB', at: now.toISOString(), duration_ms: 4200 }]);

  const again = applyIntegrityEvent(back, { type: 'RETURN', duration_ms: 99 }, 0, now);
  assert.equal(again.events[0].duration_ms, 4200, 'a stray RETURN must not overwrite the recorded duration');
});

test('copy, paste and context menu are logged without counting as violations', () => {
  const copied = applyIntegrityEvent({ tabSwitchCount: 2, events: [] }, { type: 'COPY' }, 3, now);
  assert.equal(copied.tabSwitchCount, 2);
  assert.equal(copied.isViolation, false);
  assert.equal(copied.limitExceeded, false);
  assert.equal(copied.events[0].type, 'COPY');
});

test('the attempt must be submitted once leaves exceed the quiz limit', () => {
  const atLimit = applyIntegrityEvent({ tabSwitchCount: 2, events: [] }, { type: 'LEAVE_WINDOW' }, 3, now);
  assert.equal(atLimit.tabSwitchCount, 3);
  assert.equal(atLimit.limitExceeded, false);
  const over = applyIntegrityEvent(atLimit, { type: 'LEAVE_TAB' }, 3, now);
  assert.equal(over.tabSwitchCount, 4);
  assert.equal(over.limitExceeded, true);
});

test('stored events are capped and malformed history is ignored', () => {
  const many = Array.from({ length: MAX_STORED_INTEGRITY_EVENTS }, () => ({ type: 'COPY' as const, at: now.toISOString() }));
  const next = applyIntegrityEvent({ tabSwitchCount: 0, events: many }, { type: 'LEAVE_TAB' }, 0, now);
  assert.equal(next.events.length, MAX_STORED_INTEGRITY_EVENTS);
  assert.equal(next.events.at(-1)?.type, 'LEAVE_TAB');
  assert.deepEqual(parseStoredEvents([{ type: 'LEAVE_TAB', at: 'x' }, { type: 'HACK' }, null, 'x']), [{ type: 'LEAVE_TAB', at: 'x' }]);
  assert.deepEqual(parseStoredEvents(null), []);
});

test('event payload validation', () => {
  assert.equal(integrityEventSchema.safeParse({ type: 'LEAVE_TAB' }).success, true);
  assert.equal(integrityEventSchema.safeParse({ type: 'SCREENSHOT' }).success, false);
  assert.equal(integrityEventSchema.safeParse({ type: 'RETURN', duration_ms: -1 }).success, false);
});
