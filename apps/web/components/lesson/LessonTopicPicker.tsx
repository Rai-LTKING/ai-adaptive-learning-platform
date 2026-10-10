'use client';

import React, { useEffect, useState } from 'react';
import { Check, Loader2, Plus, Tags, Wand2 } from 'lucide-react';
import { fetchApi } from '../../lib/api';
import { fetchAi } from '../../lib/ai-api';

interface Topic {
  id: string;
  name: string;
  code: string | null;
}

/**
 * Chủ đề kiến thức của bài học (dùng cho mức thành thạo và lộ trình gợi ý). `value = null` nghĩa là chưa
 * tải xong danh sách đã gắn, form bài học khi đó không gửi `topic_ids` để tránh xóa nhầm.
 */
export default function LessonTopicPicker({ courseId, lessonId, value, onChange }: {
  courseId: string;
  lessonId?: string | null;
  value: string[] | null;
  onChange: (topicIds: string[]) => void;
}) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState<'create' | 'suggest' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchApi(`/courses/${courseId}/topics`)
      .then((res) => setTopics(res.data?.topics ?? []))
      .catch(() => setTopics([]));
  }, [courseId]);

  const selected = new Set(value ?? []);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(Array.from(next));
  };

  const create = async () => {
    const name = newName.trim();
    if (name.length < 2) return;
    setBusy('create');
    setMessage(null);
    try {
      const res = await fetchApi(`/courses/${courseId}/topics`, { method: 'POST', body: JSON.stringify({ name }) });
      const topic = res.data.topic as Topic;
      setTopics((list) => [...list, topic]);
      onChange(Array.from(selected).concat(topic.id));
      setNewName('');
    } catch (err: any) {
      setMessage(err.message || 'Không tạo được chủ đề.');
    } finally {
      setBusy(null);
    }
  };

  const suggest = async () => {
    if (!lessonId) return;
    setBusy('suggest');
    setMessage(null);
    try {
      const data = await fetchAi<{ topics: Array<Topic & { suggested: boolean; similarity: number }> }>(`/lessons/${lessonId}/suggest-topics`, { method: 'POST' });
      const ids = data.topics.filter((topic) => topic.suggested).map((topic) => topic.id);
      setSuggested(new Set(ids));
      if (ids.length) onChange(Array.from(new Set(Array.from(selected).concat(ids))));
      setMessage(ids.length ? `Đã chọn ${ids.length} chủ đề gần nội dung bài nhất, bạn kiểm tra lại trước khi lưu.` : 'Chưa tìm được chủ đề nào đủ gần nội dung bài.');
    } catch (err: any) {
      setMessage(err.message || 'Không gợi ý được chủ đề.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="font-bold text-slate-700 text-xs flex items-center gap-1.5">
          <Tags className="w-3.5 h-3.5 text-brand-600" /> Chủ đề kiến thức
          <span className="font-normal text-slate-400">— dùng để tính mức thành thạo và gợi ý ôn tập</span>
        </label>
        {lessonId && topics.length > 0 && (
          <button type="button" onClick={() => void suggest()} disabled={busy !== null} className="text-[11px] font-bold text-brand-700 hover:underline inline-flex items-center gap-1 disabled:opacity-50">
            {busy === 'suggest' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />} Gợi ý chủ đề
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {topics.length === 0 && <span className="text-[11px] text-slate-400">Khóa chưa có chủ đề. Tạo chủ đề đầu tiên bên dưới.</span>}
        {topics.map((topic) => {
          const on = selected.has(topic.id);
          return (
            <button
              key={topic.id}
              type="button"
              onClick={() => toggle(topic.id)}
              disabled={value === null}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                on ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              } ${suggested.has(topic.id) && on ? 'ring-2 ring-amber-300' : ''}`}
            >
              {on && <Check className="w-3 h-3" />} {topic.name}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <input
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void create();
            }
          }}
          placeholder="Thêm chủ đề mới, ví dụ: Chuẩn hóa dữ liệu"
          className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
        <button type="button" onClick={() => void create()} disabled={busy !== null || newName.trim().length < 2} className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40">
          {busy === 'create' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Thêm
        </button>
      </div>
      {message && <p className="text-[11px] text-slate-500">{message}</p>}
    </div>
  );
}
