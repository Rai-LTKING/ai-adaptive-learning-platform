import { eventHref } from '@/components/calendar/AgendaRow';
import { agendaSections, dayKey, groupEventsByDay, monthGrid, monthTitle, shiftMonth } from '@/lib/calendar-grid';
import { gradeLetter, transcriptSummary } from '@/lib/grades';
import { learningOverview } from '@/lib/learning-stats';
import { fileNameFromUrl } from '@/lib/pick-file';
import * as db from '@/mocks/data';
import { assignmentsService } from '@/services/assignments';

jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));

describe('month grid', () => {
  it('starts weeks on Monday and pads with neighbouring months', () => {
    const grid = monthGrid(2026, 9); // Tháng 10/2026: ngày 1 là thứ Năm
    expect(grid).toHaveLength(5);
    expect(grid[0][0].key).toBe('2026-09-28');
    expect(grid[0][0].inMonth).toBe(false);
    expect(grid[0][3].key).toBe('2026-10-01');
    expect(grid[4][6].key).toBe('2026-11-01');
    expect(grid.flat().filter((c) => c.inMonth)).toHaveLength(31);
  });

  it('uses six rows when the month spills over', () => {
    expect(monthGrid(2026, 7)).toHaveLength(6); // 8/2026 bắt đầu thứ Bảy, 31 ngày
  });

  it('moves between months across years', () => {
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month: 11 });
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month: 0 });
    expect(monthTitle(2026, 9)).toBe('Tháng 10, 2026');
  });

  it('groups events by local day in time order and builds the agenda from today', () => {
    const at = (d: number, h: number) => new Date(2026, 9, d, h).toISOString();
    const events = [
      { id: 'b', start_time: at(26, 15) },
      { id: 'a', start_time: at(26, 8) },
      { id: 'c', start_time: at(28, 9) },
      { id: 'old', start_time: at(20, 9) },
    ];
    const byDay = groupEventsByDay(events);
    expect(byDay.get('2026-10-26')?.map((e) => e.id)).toEqual(['a', 'b']);
    const agenda = agendaSections(events, new Date(2026, 9, 26, 12));
    expect(agenda.map((s) => s.key)).toEqual(['2026-10-26', '2026-10-28']);
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('opens the related screen for each calendar event type', () => {
    expect(eventHref({ event_type: 'ASSIGNMENT_DEADLINE', assignment_id: 'a-1', course_id: 'c' })).toBe('/assignment/a-1');
    expect(eventHref({ event_type: 'QUIZ_DEADLINE', quiz_id: 'q', course_id: 'c' })).toBe('/quiz/q?courseId=c');
    expect(eventHref({ event_type: 'CLASS_SESSION', meeting_url: 'https://meet.jit.si/smartlms-web', course_id: 'c' })).toBe('/meeting/smartlms-web');
    expect(eventHref({ event_type: 'COURSE_EVENT', course_id: 'c' })).toBe('/course/c?tab=calendar');
  });
});

describe('grades & analytics summaries', () => {
  it('averages final scores, falling back to the provisional weighted score', () => {
    const summary = transcriptSummary([db.grades['c-se'], db.grades['c-web']]);
    // c-se tổng kết 7,65; c-web tạm tính (9·10 + 8,5·10 + 7·10)/30 = 8,17
    expect(summary).toEqual({ average: 7.91, finished: 1 });
    expect(transcriptSummary([])).toEqual({ average: null, finished: 0 });
  });

  it('maps a 10-point score to a letter grade', () => {
    expect([9, 7.65, 6, 4.5, 2, null].map(gradeLetter)).toEqual(['A', 'B', 'C', 'D', 'F', '—']);
  });

  it('summarises engagement across courses and advises on the weakest one', () => {
    const overview = learningOverview(Object.values(db.myCourseAnalytics).map((c) => c.metrics));
    expect(overview.engagement).toBe(55);
    expect(overview.minutes).toBe(508);
    expect(overview.advice).toMatch(/chậm hơn lộ trình/);
    expect(learningOverview([null]).engagement).toBeNull();
  });

  it('reads a display name from an uploaded file URL', () => {
    expect(fileNameFromUrl('https://res.cloudinary.com/demo/raw/upload/assignments/Bai%20lam.pdf?v=1')).toBe('Bai lam.pdf');
    expect(fileNameFromUrl(null)).toBe('');
  });
});

describe('assignment submission (mock API)', () => {
  it('submits, reports unchanged resubmissions, then records an edit', async () => {
    const first = await assignmentsService.submit('a-4', { content: 'Notebook: colab.link/abc' });
    expect(first).toEqual({ unchanged: false });
    const detail = await assignmentsService.detail('a-4');
    expect(detail.my_submission).toMatchObject({ status: 'SUBMITTED', content: 'Notebook: colab.link/abc', edit_count: 0 });

    expect(await assignmentsService.submit('a-4', { content: 'Notebook: colab.link/abc' })).toEqual({ unchanged: true });

    await assignmentsService.submit('a-4', { content: 'Notebook v2', file_url: 'https://x/y.ipynb' });
    expect((await assignmentsService.detail('a-4')).my_submission).toMatchObject({ content: 'Notebook v2', edit_count: 1 });
  });

  it('rejects unknown assignments with a 404', async () => {
    await expect(assignmentsService.detail('missing')).rejects.toMatchObject({ status: 404 });
  });
});
