'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { notify } from '../../lib/notify';
import { Button, Field, Input, Modal, SegmentedControl, Select, Switch, Textarea, cn } from '../ui';

const TIMES = ['07:00', '09:00', '13:00', '15:00', '18:00', '19:30'];
const DURATIONS = [45, 60, 90, 120];
const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Ngày (offset từ hôm nay) + giờ "HH:MM" → Date giờ địa phương. */
export function eventStartFrom(dayOffset: number, time: string, now: Date = new Date()): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, Number(match[1]), Number(match[2]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function roomCode(courseId: string): string {
  return `LMS-${courseId.slice(0, 6)}-${Math.floor(1000 + Math.random() * 9000)}`;
}

/** Tạo buổi học / sự kiện như app mobile: chọn nhanh ngày, giờ, thời lượng; tự tạo phòng Jitsi hoặc dán link. */
export function CreateEventModal({ open, onClose, courses, defaultCourseId, onCreated }: { open: boolean; onClose: () => void; courses: { id: string; title: string }[]; defaultCourseId?: string; onCreated: () => void }) {
  const [courseId, setCourseId] = useState(defaultCourseId || '');
  const [type, setType] = useState<'CLASS_SESSION' | 'COURSE_EVENT'>('CLASS_SESSION');
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(0);
  const [time, setTime] = useState('19:30');
  const [duration, setDuration] = useState(90);
  const [jitsi, setJitsi] = useState(true);
  const [meetingUrl, setMeetingUrl] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCourseId(defaultCourseId || courses[0]?.id || '');
    setType('CLASS_SESSION');
    setTitle('');
    setDay(0);
    setTime('19:30');
    setDuration(90);
    setJitsi(true);
    setMeetingUrl('');
    setNote('');
    setTouched({});
  }, [open, defaultCourseId, courses]);

  const days = useMemo(
    () =>
      Array.from({ length: 14 }, (_, offset) => {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        return { offset, label: offset === 0 ? 'Hôm nay' : offset === 1 ? 'Ngày mai' : `${WEEKDAY[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}` };
      }),
    [open], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const start = eventStartFrom(day, time);
  const online = type === 'CLASS_SESSION';
  const errors = {
    title: title.trim().length < 2 ? 'Nhập tiêu đề (từ 2 ký tự).' : null,
    time: !start ? 'Giờ theo dạng HH:MM.' : start.getTime() < Date.now() ? 'Thời gian đã qua.' : null,
    meeting: online && !jitsi && !/^https?:\/\//i.test(meetingUrl.trim()) ? 'Dán link bắt đầu bằng https://' : null,
    course: !courseId ? 'Chọn khóa học.' : null,
  };
  const show = (key: keyof typeof errors) => (touched[key] || touched.submit ? errors[key] : null);

  const submit = async () => {
    setTouched((t) => ({ ...t, submit: true }));
    if (Object.values(errors).some(Boolean) || !start) return;
    setSaving(true);
    try {
      const end = new Date(start.getTime() + duration * 60_000);
      await fetchApi('/calendar/events', {
        method: 'POST',
        body: JSON.stringify({
          course_id: courseId,
          title: title.trim(),
          description: note.trim() || undefined,
          event_type: type,
          start_time: start.toISOString(),
          end_time: end.toISOString(),
          meeting_url: online ? (jitsi ? `https://meet.jit.si/${roomCode(courseId)}` : meetingUrl.trim()) : undefined,
        }),
      });
      notify.success(`Đã tạo “${title.trim()}”`);
      onCreated();
      onClose();
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Không tạo được sự kiện.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissable={false}
      title={online ? 'Tạo buổi học' : 'Tạo sự kiện'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button icon={CalendarPlus} loading={saving} onClick={() => void submit()}>
            Tạo
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <SegmentedControl
          label="Loại"
          value={type}
          onChange={setType}
          options={[
            { value: 'CLASS_SESSION', label: 'Buổi học trực tuyến' },
            { value: 'COURSE_EVENT', label: 'Sự kiện khóa học' },
          ]}
        />

        {!defaultCourseId ? (
          <Field label="Khóa học" error={show('course')}>
            {(props) => (
              <Select {...props} value={courseId} onChange={(e) => setCourseId(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, course: true }))}>
                <option value="" disabled>
                  Chọn khóa học
                </option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}

        <Field label="Tiêu đề" error={show('title')}>
          {(props) => <Input {...props} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, title: true }))} placeholder="VD: Buổi 3 — Ôn tập giữa kỳ" />}
        </Field>

        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-700">Ngày</p>
          <div className="flex gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label="Ngày">
            {days.map((d) => (
              <button
                key={d.offset}
                type="button"
                role="radio"
                aria-checked={day === d.offset}
                onClick={() => setDay(d.offset)}
                className={cn('shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold', day === d.offset ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Giờ bắt đầu" error={show('time')}>
            {(props) => (
              <>
                <Input {...props} value={time} onChange={(e) => setTime(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, time: true }))} inputMode="numeric" list="event-times" placeholder="19:30" />
                <datalist id="event-times">
                  {TIMES.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="Thời lượng">
            {(props) => (
              <Select {...props} value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {DURATIONS.map((m) => (
                  <option key={m} value={m}>
                    {m} phút
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>

        {online ? (
          <div className="space-y-2">
            <Switch checked={jitsi} onChange={setJitsi} label="Tự tạo phòng Jitsi" />
            {!jitsi ? (
              <Field label="Link phòng học" error={show('meeting')}>
                {(props) => <Input {...props} type="url" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} onBlur={() => setTouched((t) => ({ ...t, meeting: true }))} placeholder="https://meet.google.com/…" />}
              </Field>
            ) : null}
          </div>
        ) : null}

        <Field label="Ghi chú" optional>
          {(props) => <Textarea {...props} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}
