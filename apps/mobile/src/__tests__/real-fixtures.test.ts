/**
 * Hợp đồng với backend thật: các tệp trong fixtures/real/ là phản hồi chụp từ stack test (npm run e2e:mobile ghi lại).
 * Mapper của app phải đọc đúng chúng — nếu backend đổi shape, chạy lại E2E sẽ cập nhật fixture và test này báo lỗi.
 */
import { mapCalendarEvent, mapLesson, mapMasteryUnit, mapTranscriptCourse, normalizeAdminUser } from '@/lib/api-mappers';

/* eslint-disable @typescript-eslint/no-require-imports */
const calendar = require('./fixtures/real/calendar-events.json');
const lesson = require('./fixtures/real/lesson.json');
const transcript = require('./fixtures/real/transcript-courses.json');
const mastery = require('./fixtures/real/mastery.json');
const createdStudent = require('./fixtures/real/admin-create-student.json');
const workspaces = require('./fixtures/real/workspaces.json');
/* eslint-enable @typescript-eslint/no-require-imports */

describe('mappers against real backend responses', () => {
  it('calendar: every event gets its course back and only real links count as online', () => {
    expect(calendar.length).toBeGreaterThan(0);
    for (const raw of calendar) {
      expect(raw).toHaveProperty('course_title');
      expect(raw).not.toHaveProperty('course');
      const event = mapCalendarEvent(raw);
      expect(event.course).toEqual({ id: raw.course_id, title: raw.course_title });
      if (event.meeting_url) expect(event.meeting_url).toMatch(/^https?:\/\//);
      expect(event).not.toHaveProperty('course_title');
    }
  });

  it('lesson detail: topics become {id, name} and nothing else is lost', () => {
    const mapped = mapLesson(lesson);
    expect(Array.isArray(mapped.topics)).toBe(true);
    for (const topic of mapped.topics ?? []) expect(topic).toEqual({ id: expect.any(String), name: expect.any(String) });
    expect(mapped.id).toBe(lesson.id);
    expect(mapped.title).toBe(lesson.title);
    expect(mapped.materials).toEqual(lesson.materials);
  });

  it('transcript: courses map to the gradebook shape', () => {
    expect(transcript.length).toBeGreaterThan(0);
    for (const raw of transcript) {
      const grades = mapTranscriptCourse(raw);
      expect(grades.course.id).toBe(raw.course_id);
      expect(grades.course.title).toBeTruthy();
      expect(Array.isArray(grades.columns)).toBe(true);
      for (const column of grades.columns) expect(typeof column.weight).toBe('number');
    }
  });

  it('mastery: units map to topic mastery', () => {
    expect(Array.isArray(mastery.units)).toBe(true);
    for (const unit of mastery.units) {
      const mapped = mapMasteryUnit(unit);
      expect(mapped.topic_id).toBeTruthy();
      expect(mapped.mastery).toBeGreaterThanOrEqual(0);
    }
  });

  it('admin create-student reply is partial and gets list defaults', () => {
    expect(createdStudent).not.toHaveProperty('is_locked');
    const user = normalizeAdminUser(createdStudent);
    expect(user).toMatchObject({ id: createdStudent.id, student_code: createdStudent.student_code, is_locked: false, lock_reason: null, last_login_at: null });
  });

  it('workspace list items carry no task array (app normalizes to [])', () => {
    expect(workspaces.length).toBeGreaterThan(0);
    for (const ws of workspaces) {
      expect(Array.isArray(ws.members)).toBe(true);
      expect(ws.tasks).toBeUndefined();
    }
  });
});
