import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyVideoHeartbeat,
  isVideoRequirementMet,
  lessonHasVideo,
  summarizeVideoProgress,
  toVideoProgressState,
  videoHeartbeatSchema,
} from './video-progress';

const URL = 'https://res.cloudinary.com/demo/video/upload/lesson.mp4';
const t0 = new Date('2026-09-29T10:00:00.000Z');
const after = (seconds: number) => new Date(t0.getTime() + seconds * 1000);

test('accumulates real watch time from heartbeats', () => {
  let state = applyVideoHeartbeat(null, URL, { watched_delta: 10, position: 10, duration: 100 }, t0);
  assert.equal(state.watchedSeconds, 10);
  state = applyVideoHeartbeat(state, URL, { watched_delta: 10, position: 20, duration: 100 }, after(10));
  assert.equal(state.watchedSeconds, 20);
  assert.equal(state.lastPosition, 20);
  assert.equal(isVideoRequirementMet(state), false);
  for (let i = 1; i <= 3; i += 1) state = applyVideoHeartbeat(state, URL, { watched_delta: 10, position: 20 + i * 10, duration: 100 }, after(10 + i * 10));
  assert.equal(state.watchedSeconds, 50);
  assert.equal(isVideoRequirementMet(state), true, 'half of the video is enough');
});

test('cannot claim more watch time than real time allows', () => {
  const first = applyVideoHeartbeat(null, URL, { watched_delta: 60, position: 60, duration: 600 }, t0);
  assert.equal(first.watchedSeconds, 15, 'the first heartbeat is capped');
  const burst = applyVideoHeartbeat(first, URL, { watched_delta: 60, position: 120, duration: 600 }, after(2));
  assert.equal(burst.watchedSeconds, 15 + 2 * 1.25 + 3);
  const capped = applyVideoHeartbeat({ ...first, durationSeconds: 100, watchedSeconds: 99 }, URL, { watched_delta: 60, position: 100, duration: 100 }, after(120));
  assert.equal(capped.watchedSeconds, 100, 'never more than the video length');
});

test('duration can only grow and a replaced video starts over', () => {
  const state = applyVideoHeartbeat(null, URL, { watched_delta: 10, position: 10, duration: 300 }, t0);
  const shrunk = applyVideoHeartbeat(state, URL, { watched_delta: 5, position: 15, duration: 20 }, after(5));
  assert.equal(shrunk.durationSeconds, 300, 'reporting a shorter video does not lower the bar');
  const replaced = applyVideoHeartbeat(shrunk, 'https://youtu.be/abcdefghijk', { watched_delta: 5, position: 5, duration: 200 }, after(10));
  assert.deepEqual([replaced.watchedSeconds, replaced.durationSeconds], [5, 200]);
  assert.equal(toVideoProgressState({ video_url: URL, duration_seconds: 1, watched_seconds: 1, last_position: 1, last_heartbeat_at: t0 }, 'other'), null);
});

test('summary and helpers', () => {
  assert.deepEqual(summarizeVideoProgress(null), { watched_seconds: 0, duration_seconds: 0, last_position: 0, required_ratio: 0.5, requirement_met: false });
  assert.equal(isVideoRequirementMet({ durationSeconds: 0, watchedSeconds: 0 }), false);
  assert.equal(lessonHasVideo({ video_url: '  ' }), false);
  assert.equal(lessonHasVideo({ video_url: URL }), true);
  assert.equal(videoHeartbeatSchema.safeParse({ watched_delta: 61, position: 0, duration: 10 }).success, false);
  assert.equal(videoHeartbeatSchema.safeParse({ watched_delta: 1, position: 0, duration: 0 }).success, false);
});
