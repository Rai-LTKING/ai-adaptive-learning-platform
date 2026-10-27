import assert from 'node:assert/strict';
import test from 'node:test';
import { formatClock, isSkipAhead, naturalWatchDelta, resumePosition, watchedPercent, youtubeVideoId } from './lesson-video.ts';

test('recognizes YouTube links in their common shapes', () => {
  assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=10'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://res.cloudinary.com/demo/video/upload/v1/lesson.mp4'), null);
  assert.equal(youtubeVideoId('https://example.com/watch?v=short'), null);
});

test('only natural playback counts as watch time', () => {
  assert.equal(naturalWatchDelta(10, 10.5), 0.5);
  assert.equal(naturalWatchDelta(10, 40), 0, 'a forward jump is not watching');
  assert.equal(naturalWatchDelta(10, 5), 0, 'going back is not new watch time');
  assert.equal(isSkipAhead(30, 31), false);
  assert.equal(isSkipAhead(30, 120), true, 'skipping past what was watched is blocked');
  assert.equal(isSkipAhead(30, 3), false, 'going back is allowed');
});

test('formats clock times and watch percentages', () => {
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(75.9), '1:15');
  assert.equal(formatClock(3725), '1:02:05');
  assert.equal(formatClock(Number.NaN), '0:00');
  assert.equal(watchedPercent({ watched_seconds: 33, duration_seconds: 100 }), 33);
  assert.equal(watchedPercent({ watched_seconds: 120, duration_seconds: 100 }), 100);
  assert.equal(watchedPercent(null), 0);
});

test('resumes where the student stopped unless the video was almost over', () => {
  assert.equal(resumePosition(42, 100), 42);
  assert.equal(resumePosition(0.5, 100), 0);
  assert.equal(resumePosition(99, 100), 0);
  assert.equal(resumePosition(42, 0), 0);
});
