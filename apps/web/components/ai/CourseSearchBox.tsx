'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpen, FileText, Loader2, Search, Sparkles, X } from 'lucide-react';
import { fetchAi, highlightSegments, materialHref, type SearchResult } from '../../lib/ai-api';
import { trackClientEvent } from '../../lib/learning-tracker';

/**
 * Tìm kiếm ngữ nghĩa trong tài liệu và nội dung bài học (ai-service, không dùng LLM).
 * Không truyền courseId thì tìm trong mọi khóa người dùng đang học / đang dạy.
 */
export default function CourseSearchBox({ courseId, lessonId, placeholder, compact }: {
  courseId?: string;
  lessonId?: string | null;
  placeholder?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      setError(null);
      return;
    }
    const current = ++requestId.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ q: trimmed, limit: '8' });
        if (courseId) params.set('course_id', courseId);
        if (lessonId) params.set('lesson_id', lessonId);
        const data = await fetchAi<{ results: SearchResult[] }>(`/search?${params.toString()}`);
        if (current === requestId.current) {
          setResults(data.results);
          setError(null);
        }
      } catch (err: any) {
        if (current === requestId.current) setError(err.message || 'Không tìm kiếm được, vui lòng thử lại.');
      } finally {
        if (current === requestId.current) setLoading(false);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [query, courseId, lessonId]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const openResult = (result: SearchResult) => {
    setOpen(false);
    if (result.source_type === 'MATERIAL' && result.file_url) {
      if (result.material_id) trackClientEvent({ event_type: 'MATERIAL_OPEN', course_id: result.course_id, entity_id: result.material_id, metadata: { from: 'search' } });
      window.open(materialHref(result.file_url, result.page), '_blank', 'noopener,noreferrer');
      return;
    }
    if (result.lesson_id) router.push(`/courses/${result.course_id}/learn?lessonId=${result.lesson_id}`);
  };

  const showPanel = open && query.trim().length >= 2;
  return (
    <div ref={boxRef} className="relative w-full">
      <label className="relative block">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); if (e.key === 'Enter' && results?.[0]) openResult(results[0]); }}
          placeholder={placeholder ?? 'Tìm trong tài liệu theo ý nghĩa, ví dụ: "vì sao cần chống trùng sự kiện"'}
          aria-label="Tìm kiếm tài liệu"
          className={`w-full pl-9 pr-9 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${compact ? 'py-2' : 'py-2.5'}`}
        />
        {loading ? (
          <Loader2 className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 animate-spin" />
        ) : query && (
          <button type="button" onClick={() => { setQuery(''); setResults(null); }} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700" aria-label="Xóa tìm kiếm">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </label>

      {showPanel && (
        <div className="absolute z-40 mt-2 w-full min-w-[300px] max-h-[420px] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
          {error ? (
            <p className="p-4 text-xs text-slate-600">{error}</p>
          ) : results === null ? (
            <p className="p-4 text-xs text-slate-400">Đang tìm...</p>
          ) : results.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">Không tìm thấy nội dung phù hợp trong tài liệu môn học.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {results.map((result) => {
                const Icon = result.source_type === 'MATERIAL' ? FileText : BookOpen;
                return (
                  <li key={`${result.source_type}-${result.material_id ?? result.lesson_id}`}>
                    <button type="button" onClick={() => openResult(result)} className="w-full text-left p-3 hover:bg-slate-50 flex gap-3">
                      <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"><Icon className="w-4 h-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-black text-slate-900 truncate">{result.title}</span>
                        <span className="block text-[11px] text-slate-500 truncate">
                          {[!courseId && result.course_title, result.lesson_title, result.page ? `trang ${result.page}` : null, result.matches > 1 ? `${result.matches} đoạn khớp` : null].filter(Boolean).join(' · ')}
                        </span>
                        <span className="block text-[11px] text-slate-600 leading-relaxed mt-1 line-clamp-3">
                          {highlightSegments(result.snippet, result.highlights).map((segment, index) => (
                            segment.mark ? <mark key={index} className="bg-amber-100 text-slate-900 rounded px-0.5">{segment.text}</mark> : <React.Fragment key={index}>{segment.text}</React.Fragment>
                          ))}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="px-3 py-2 border-t border-slate-100 text-[10px] text-slate-400 flex items-center gap-1"><Sparkles className="w-3 h-3" /> Tìm theo ý nghĩa, không cần đúng từ khóa</p>
        </div>
      )}
    </div>
  );
}
