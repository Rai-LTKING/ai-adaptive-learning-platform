import test from 'node:test';
import assert from 'node:assert/strict';
import { checkVote, isValidReaction } from './poll-rules';

const open = { id: 'p1', is_closed: false, expires_at: null, is_multiple_choice: false };

test('votes must target an option of the same open poll', () => {
  assert.deepEqual(checkVote({ pollId: 'p1', poll: open, optionPollId: 'p1' }), { ok: true });
  assert.equal(checkVote({ pollId: 'p1', poll: open, optionPollId: 'p2' }).ok, false);
  assert.equal(checkVote({ pollId: 'p1', poll: null, optionPollId: 'p1' }).ok, false);
  const closed = checkVote({ pollId: 'p1', poll: { ...open, is_closed: true }, optionPollId: 'p1' });
  assert.equal(closed.ok === false && closed.status, 409);
  const expired = checkVote({ pollId: 'p1', poll: { ...open, expires_at: new Date('2026-01-01') }, optionPollId: 'p1', now: new Date('2026-02-01') });
  assert.equal(expired.ok, false);
});

test('reactions are short emoji strings', () => {
  assert.equal(isValidReaction('👍'), true);
  assert.equal(isValidReaction(''), false);
  assert.equal(isValidReaction('<script>'), false);
  assert.equal(isValidReaction('a'.repeat(40)), false);
  assert.equal(isValidReaction(5), false);
});
