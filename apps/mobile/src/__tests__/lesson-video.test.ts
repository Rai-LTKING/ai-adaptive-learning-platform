import { buildHtmlDocument, hasMath } from '@/components/content/HtmlContent';
import { ApiError } from '@/lib/api/errors';
import {
  formatClock,
  isSeekAttempt,
  MAX_HEARTBEAT_SECONDS,
  naturalWatchDelta,
  resumePosition,
  watchedPercent,
  WatchTracker,
  youtubeVideoId,
} from '@/lib/lesson-video';
import { viewerUrl } from '@/lib/links';
import * as db from '@/mocks/data';
import { lessonsService } from '@/services/lessons';
import { palettes } from '@/theme/tokens';

describe('lesson-video helpers (same rules as the web player)', () => {
  it('extracts YouTube ids from every common URL shape', () => {
    expect(youtubeVideoId('https://www.youtube.com/watch?v=SqcY0GlETPk')).toBe('SqcY0GlETPk');
    expect(youtubeVideoId('https://youtu.be/SqcY0GlETPk?t=3')).toBe('SqcY0GlETPk');
    expect(youtubeVideoId('https://www.youtube.com/embed/SqcY0GlETPk')).toBe('SqcY0GlETPk');
    expect(youtubeVideoId('https://youtube.com/shorts/SqcY0GlETPk')).toBe('SqcY0GlETPk');
    expect(youtubeVideoId('https://res.cloudinary.com/demo/video/upload/dog.mp4')).toBeNull();
  });

  it('formats clock times', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(3723)).toBe('1:02:03');
    expect(formatClock(Number.NaN)).toBe('0:00');
  });

  it('credits only natural playback steps', () => {
    expect(naturalWatchDelta(10, 10.5)).toBeCloseTo(0.5);
    expect(naturalWatchDelta(10, 15)).toBe(0);
    expect(naturalWatchDelta(10, 9)).toBe(0);
    expect(isSeekAttempt(10, 11)).toBe(false);
    expect(isSeekAttempt(10, 30)).toBe(true);
  });

  it('computes watched percentage and resume position', () => {
    expect(watchedPercent({ watched_seconds: 30, duration_seconds: 60 })).toBe(50);
    expect(watchedPercent({ watched_seconds: 90, duration_seconds: 60 })).toBe(100);
    expect(watchedPercent(null)).toBe(0);
    expect(resumePosition(42, 100)).toBe(42);
    expect(resumePosition(99, 100)).toBe(0);
    expect(resumePosition(0.5, 100)).toBe(0);
  });
});

describe('WatchTracker', () => {
  it('accumulates natural playback and caps each heartbeat at 60 seconds', () => {
    const tracker = new WatchTracker();
    let t = 0;
    for (let i = 0; i < 180; i += 1) {
      t += 0.5;
      tracker.tick(t, true);
    }
    expect(tracker.pending).toBeCloseTo(90);
    expect(tracker.take()).toBe(MAX_HEARTBEAT_SECONDS);
    expect(tracker.pending).toBeCloseTo(30);
  });

  it('does not credit time while paused', () => {
    const tracker = new WatchTracker();
    tracker.tick(0.5, false);
    tracker.tick(1, false);
    expect(tracker.pending).toBe(0);
  });

  it('snaps back when the learner seeks past what they watched, but allows rewinding', () => {
    const tracker = new WatchTracker(0, 20);
    expect(tracker.tick(19, true).snapBackTo).toBeNull();
    expect(tracker.tick(5, true).snapBackTo).toBeNull();
    expect(tracker.tick(80, true).snapBackTo).toBe(20);
  });

  it('restores a failed heartbeat so it is sent again later', () => {
    const tracker = new WatchTracker();
    tracker.tick(0.5, true);
    tracker.tick(1.5, true);
    const delta = tracker.take();
    expect(tracker.pending).toBe(0);
    tracker.restore(delta);
    expect(tracker.pending).toBeCloseTo(1.5);
  });
});

describe('lesson service (mock) completion rule', () => {
  it('refuses completion below 50% watched with VIDEO_WATCH_REQUIRED', async () => {
    db.videoProgress['c-web-l5'] = { watched_seconds: 10, duration_seconds: 60, last_position: 10, required_ratio: 0.5, requirement_met: false };
    await expect(lessonsService.complete('c-web-l5')).rejects.toMatchObject({ code: 'VIDEO_WATCH_REQUIRED' });
    const progress = await lessonsService.heartbeat('c-web-l5', { watched_delta: 25, position: 35, duration: 60 });
    expect(progress.requirement_met).toBe(true);
    const result = await lessonsService.complete('c-web-l5');
    expect(result.lesson_id).toBe('c-web-l5');
    expect(db.completedLessons.has('c-web-l5')).toBe(true);
  });

  it('reports a missing lesson as 404', async () => {
    await expect(lessonsService.get('nope')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('lesson content rendering helpers', () => {
  it('loads KaTeX only for lessons with formulas', () => {
    expect(hasMath('<p>\\(O(n)\\)</p>')).toBe(true);
    expect(hasMath('<p>$$x^2$$</p>')).toBe(true);
    expect(hasMath('<p>plain</p>')).toBe(false);
    expect(buildHtmlDocument('<p>a</p>', palettes.dark)).toContain(palettes.dark.fg);
    expect(buildHtmlDocument('<p>a</p>', palettes.light)).not.toContain('katex');
  });

  it('previews documents through the Google viewer and shows images directly', () => {
    expect(viewerUrl('https://x.vn/a.pdf')).toBe('https://docs.google.com/gview?embedded=true&url=https%3A%2F%2Fx.vn%2Fa.pdf');
    expect(viewerUrl('https://x.vn/a.png')).toBe('https://x.vn/a.png');
  });
});
