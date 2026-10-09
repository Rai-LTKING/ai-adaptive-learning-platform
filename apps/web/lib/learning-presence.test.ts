import assert from 'node:assert/strict';
import test from 'node:test';
import { isActivelyLearning, PRESENCE_IDLE_AFTER_MS } from './learning-presence.ts';

test('a hidden tab is never counted as learning', () => {
  assert.equal(isActivelyLearning({ visible: false, lastInteractionAt: 1000 }, 1000), false);
  assert.equal(isActivelyLearning({ visible: false, lastInteractionAt: 1000, videoPlaying: true }, 1000), false);
});

test('a visible tab counts while the learner interacted recently', () => {
  const now = 10 * 60_000;
  assert.equal(isActivelyLearning({ visible: true, lastInteractionAt: now - 30_000 }, now), true);
  assert.equal(isActivelyLearning({ visible: true, lastInteractionAt: now - PRESENCE_IDLE_AFTER_MS - 1 }, now), false);
});

test('watching a video counts without mouse or keyboard input', () => {
  const now = 10 * 60_000;
  assert.equal(isActivelyLearning({ visible: true, lastInteractionAt: 0, videoPlaying: true }, now), true);
});
