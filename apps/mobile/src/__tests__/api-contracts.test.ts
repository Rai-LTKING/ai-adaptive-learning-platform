/** Hợp đồng dữ liệu với backend thật: các phản hồi lms-api / ai-service được chuẩn hóa đúng cho giao diện. */
import { mapTranscriptCourse } from '@/services/assignments';
import { mapMasteryUnit } from '@/services/engagement';

describe('lms-api academic transcript', () => {
  it('maps a transcript course into the shared course-grades shape and hides hidden scores', () => {
    const grades = mapTranscriptCourse({
      course_id: 'c1',
      course_title: 'Lập trình Web',
      course_code: 'IT4409',
      weighted_final: 7.65,
      letter_grade: 'B',
      gpa4: 3,
      assessments: [
        { id: 'a1', title: 'Giữa kỳ', type: 'MIDTERM', weight: 30, max_score: 10, score: 7 },
        { id: 'a2', title: 'Quiz ẩn điểm', type: 'QUIZ', weight: 10, max_score: 10, score: 9, hidden: true },
      ],
    });
    expect(grades).toEqual({
      course: { id: 'c1', title: 'Lập trình Web', course_code: 'IT4409' },
      columns: [
        { id: 'a1', title: 'Giữa kỳ', type: 'MIDTERM', weight: 30, max_score: 10, score: 7 },
        { id: 'a2', title: 'Quiz ẩn điểm', type: 'QUIZ', weight: 10, max_score: 10, score: null },
      ],
      final_score: 7.65,
      letter_grade: 'B',
      gpa4: 3,
    });
    expect(mapTranscriptCourse({ course_id: 'c2', title: 'Không điểm' })).toMatchObject({ course: { title: 'Không điểm' }, columns: [], final_score: null });
  });
});

describe('ai-service mastery units', () => {
  it('maps topic units and lesson units (courses without topics)', () => {
    expect(mapMasteryUnit({ unit_key: 'topic:t1', topic_id: 't1', lesson_id: null, name: 'REST API', mastery: 0.42, evidence_count: 9, weak: true })).toEqual({
      topic_id: 't1',
      topic_name: 'REST API',
      mastery: 0.42,
      attempts: 9,
      lesson_id: null,
      weak: true,
    });
    expect(mapMasteryUnit({ unit_key: 'lesson:l3', topic_id: null, lesson_id: 'l3', name: 'Bài 3', mastery: 0.8, evidence_count: 2 })).toMatchObject({ topic_id: 'lesson:l3', lesson_id: 'l3', topic_name: 'Bài 3' });
  });
});

describe('ai-service practice start (real API mode)', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.resetModules();
  });

  it('waits for the AI job when the bank is short, then opens the session', async () => {
    jest.useFakeTimers();
    const post = jest
      .fn()
      .mockResolvedValueOnce({ status: 'GENERATING', topic_name: 'REST API', job: { id: 'j1', status: 'RUNNING' } })
      .mockResolvedValueOnce({ status: 'READY', session: { id: 's1', status: 'IN_PROGRESS', questions: [] } });
    const get = jest.fn().mockResolvedValueOnce({ job: { id: 'j1', status: 'READY' } });
    let service: typeof import('@/services/ai').practiceService;
    jest.isolateModules(() => {
      jest.doMock('@/lib/config', () => ({ config: { useMock: false, aiUrl: 'http://x/api/ai' } }));
      jest.doMock('@/lib/api/client', () => ({ aiApi: { post, get } }));
      service = require('@/services/ai').practiceService;
    });
    const onGenerating = jest.fn();
    const promise = service!.start({ course_id: 'c1', topic_id: 't1', count: 5 }, onGenerating);
    await jest.advanceTimersByTimeAsync(4100);
    await expect(promise).resolves.toMatchObject({ id: 's1' });
    expect(onGenerating).toHaveBeenCalledWith('REST API');
    expect(get).toHaveBeenCalledWith('/jobs/j1');
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('unwraps { session } for get and submit', async () => {
    const post = jest.fn().mockResolvedValue({ session: { id: 's1', status: 'COMPLETED' } });
    const get = jest.fn().mockResolvedValue({ session: { id: 's1', status: 'IN_PROGRESS' } });
    let service: typeof import('@/services/ai').practiceService;
    jest.isolateModules(() => {
      jest.doMock('@/lib/config', () => ({ config: { useMock: false, aiUrl: 'http://x/api/ai' } }));
      jest.doMock('@/lib/api/client', () => ({ aiApi: { post, get } }));
      service = require('@/services/ai').practiceService;
    });
    await expect(service!.get('s1')).resolves.toMatchObject({ id: 's1', status: 'IN_PROGRESS' });
    await expect(service!.submit('s1', {})).resolves.toMatchObject({ status: 'COMPLETED' });
  });
});
