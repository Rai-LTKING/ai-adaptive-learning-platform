'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModal } from '../../lib/modal-context';
import { AlertTriangle, ArrowUp, BookOpen, Bot, FileText, History, Lightbulb, Loader2, Lock, MessageSquarePlus, RotateCcw, SearchX, ThumbsDown, ThumbsUp, Trash2, X, Sparkles, MessageCircleQuestion, ArrowUpRight } from 'lucide-react';
import { ApiError } from '../../lib/api';
import { materialHref } from '../../lib/ai-api';
import { relativeTime } from '../../lib/ai-format';
import {
  pendingToMessage, quotaLabel, reduceTutorEvent, sourceLabels, startPending, streamTutorAnswer, tutorApi,
  type PendingAnswer, type TutorConversation, type TutorMessage, type TutorSource, type TutorStatus,
} from '../../lib/ai-tutor';
import { useSocket } from '../../lib/socket-context';
import AiMarkdown from './AiMarkdown';
import { useEscapeClose } from '../ui/Overlay';

interface Props {
  courseId: string;
  lessonId?: string | null;
  lessonTitle?: string | null;
  /** Mở bài học được trích dẫn ngay trên trang học (không tải lại trang). */
  onOpenLesson?: (lessonId: string) => void;
  /** Nhúng trong Trợ lý AI / trang /assistant: luôn mở, không có nút nổi và nút đóng. */
  embedded?: boolean;
  /** Câu hỏi gửi từ bên ngoài (thao tác nhanh "Giải thích đoạn đang chọn"); đổi `nonce` để gửi lại. */
  ask?: { text: string; nonce: number } | null;
  /** Trang /assistant tự hiển thị danh sách hội thoại: chọn hội thoại từ bên ngoài (null = hội thoại mới). */
  conversationId?: string | null;
  hideHistory?: boolean;
  onConversationsChange?: (conversations: TutorConversation[], activeId: string | null) => void;
  /** Nguồn của câu trả lời gần nhất (cột nguồn bên phải của trang /assistant). */
  onSourcesChange?: (sources: TutorSource[], open: (source: TutorSource) => void) => void;
}

type ShownMessage = TutorMessage & { hintAssignment?: string | null };

const SLOW_AFTER_MS = 12_000;
const POLL_MS = 3_000;


/**
 * AI Tutor trên trang học: hỏi đáp dựa trên tài liệu của khóa, có trích dẫn nguồn, câu trả lời hiện dần.
 * Đóng panel giữa chừng không mất câu trả lời (server vẫn lưu); mở lại hội thoại là thấy.
 */
export default function AiTutorPanel({
  courseId, lessonId, lessonTitle, onOpenLesson, embedded = false, ask, conversationId, hideHistory = false, onConversationsChange, onSourcesChange,
}: Props) {
  const { socket } = useSocket();
  const { showConfirm } = useModal();
  const [open, setOpen] = useState(embedded);
  useEscapeClose(open && !embedded, () => setOpen(false));
  const [status, setStatus] = useState<TutorStatus | null>(null);
  const [conversations, setConversations] = useState<TutorConversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ShownMessage[]>([]);
  const [pending, setPending] = useState<PendingAnswer | null>(null);
  const [input, setInput] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [highlight, setHighlight] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const initialised = useRef(false);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await tutorApi.status(courseId));
    } catch {
      /* ai-service chưa chạy: giữ trạng thái cũ, lỗi hiện khi gửi câu hỏi */
    }
  }, [courseId]);

  const openConversation = useCallback(async (conversationId: string) => {
    setLoadingConversation(true);
    setShowHistory(false);
    setNotice(null);
    try {
      const data = await tutorApi.get(conversationId);
      setActiveId(conversationId);
      setMessages(data.messages);
    } catch (err: any) {
      setNotice(err.message || 'Không mở được cuộc trò chuyện.');
    } finally {
      setLoadingConversation(false);
    }
  }, []);

  // Trạng thái (bị khóa? còn lượt?) cần cả khi panel đóng để ẩn nút khi giảng viên tắt AI.
  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!open || initialised.current) return;
    initialised.current = true;
    void (async () => {
      try {
        const list = await tutorApi.conversations(courseId);
        setConversations(list);
        if (conversationId === undefined && list[0]) await openConversation(list[0].id);
      } catch (err: any) {
        setNotice(err.message || 'Không tải được lịch sử hỏi đáp.');
      }
    })();
  }, [open, courseId, openConversation]);

  // Giảng viên bật / tắt AI Tutor: cập nhật ngay. Quay lại tab (có thể vừa nộp quiz): kiểm tra lại.
  useEffect(() => {
    if (!socket) return;
    const onToggle = (data: { course_id: string }) => {
      if (data?.course_id === courseId) void loadStatus();
    };
    socket.on('ai:tutor-status', onToggle);
    return () => {
      socket.off('ai:tutor-status', onToggle);
    };
  }, [socket, courseId, loadStatus]);

  useEffect(() => {
    if (!open) return;
    const onFocus = () => void loadStatus();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [open, loadStatus]);

  // Câu trả lời đang được tạo ở server (ví dụ đã đóng panel lúc đang trả lời): hỏi lại định kỳ.
  const waitingServer = messages.some((m) => m.status === 'STREAMING');
  useEffect(() => {
    if (!open || !activeId || !waitingServer || pending) return;
    const timer = window.setInterval(() => void openConversation(activeId), POLL_MS);
    return () => window.clearInterval(timer);
  }, [open, activeId, waitingServer, pending, openConversation]);

  useEffect(() => {
    if (!pending || pending.text || pending.stage === 'done' || pending.stage === 'error') {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  useEffect(() => {
    const box = scrollRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages.length, pending?.text, pending?.stage, open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Báo cho bong bóng chat dịch sang trái khi panel chiếm cạnh phải. Bản nhúng (trang /assistant, trong panel trợ lý)
  // không chiếm cạnh phải nên không báo — panel trợ lý tự báo khi nó mở.
  useEffect(() => {
    if (embedded) return;
    window.dispatchEvent(new CustomEvent('lms:ai-tutor-open', { detail: open }));
    return () => {
      window.dispatchEvent(new CustomEvent('lms:ai-tutor-open', { detail: false }));
    };
  }, [open, embedded]);

  const blocked = status?.blocked ?? null;
  const hiddenForStudent = blocked?.reason === 'DISABLED';
  const maxChars = status?.max_question_chars ?? 2000;
  const busy = Boolean(pending) || waitingServer;

  const suggestions = useMemo(() => {
    if (lessonTitle) {
      return [
        `Tóm tắt các ý chính của bài "${lessonTitle}"`,
        `Giải thích các khái niệm quan trọng trong bài "${lessonTitle}"`,
        `Cho mình một ví dụ minh họa nội dung bài "${lessonTitle}"`,
      ];
    }
    return ['Khóa học này gồm những nội dung chính nào?'];
  }, [lessonTitle]);
  // Gợi ý chưa hỏi: vẫn hiện (gọn) phía trên ô nhập sau khi đã có hội thoại.
  const remainingSuggestions = suggestions.filter((item) => !messages.some((message) => message.sender === 'USER' && message.message === item));

  const send = async (raw: string) => {
    const question = raw.trim();
    if (!question || busy || blocked) return;
    if (question.length > maxChars) {
      setNotice(`Câu hỏi quá dài (tối đa ${maxChars} ký tự).`);
      return;
    }
    setNotice(null);
    let conversationId = activeId;
    if (!conversationId) {
      try {
        const created = await tutorApi.create(courseId, lessonId);
        conversationId = created.id;
        setActiveId(created.id);
        setConversations((list) => [created, ...list]);
      } catch (err: any) {
        setNotice(err.message || 'Không tạo được cuộc trò chuyện.');
        return;
      }
    }

    const now = new Date().toISOString();
    const local: ShownMessage = { id: `local-${now}`, sender: 'USER', message: question, sources: [], mode: null, status: 'COMPLETED', feedback: null, created_at: now };
    setMessages((list) => [...list, local]);
    setInput('');
    let state = startPending(question);
    setPending(state);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamTutorAnswer(conversationId, { question, lesson_id: lessonId }, (event) => {
        state = reduceTutorEvent(state, event);
        setPending(state);
        if (event.event === 'meta') {
          const { title, quota } = event.data;
          setConversations((list) => {
            const current = list.find((c) => c.id === conversationId);
            const rest = list.filter((c) => c.id !== conversationId);
            return current ? [{ ...current, title: title ?? current.title, updated_at: new Date().toISOString(), question_count: current.question_count + 1 }, ...rest] : list;
          });
          if (quota) setStatus((s) => (s ? { ...s, quota } : s));
        }
      }, controller.signal);
      if (state.stage === 'done' || state.stage === 'error') {
        setMessages((list) => [...list, { ...pendingToMessage(state, new Date().toISOString()), hintAssignment: state.hintAssignment }]);
        setPending(null);
      } else {
        // Mất kết nối trước khi xong: server vẫn trả lời và lưu, tải lại hội thoại để chờ.
        setPending(null);
        await openConversation(conversationId);
      }
    } catch (err: any) {
      setPending(null);
      if (err?.name === 'AbortError') return;
      if (err instanceof ApiError) {
        // Bị từ chối trước khi lưu câu hỏi (khóa, hết lượt...): trả lại nội dung để hỏi lại sau.
        setMessages((list) => list.filter((m) => m.id !== local.id));
        setInput(question);
        setNotice(err.message);
        if (err.status === 403 || err.status === 423 || err.status === 429) void loadStatus();
      } else {
        await openConversation(conversationId);
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const newConversation = () => {
    if (busy) return;
    setActiveId(null);
    setMessages([]);
    setNotice(null);
    setShowHistory(false);
  };

  // Chọn hội thoại từ danh sách bên ngoài (trang /assistant).
  useEffect(() => {
    if (conversationId === undefined || conversationId === activeId) return;
    if (conversationId) void openConversation(conversationId);
    else newConversation();
  }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    onConversationsChange?.(conversations, activeId);
  }, [conversations, activeId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!onSourcesChange) return;
    const latest = [...messages].reverse().find((m) => m.sender !== 'USER' && m.sources.length);
    onSourcesChange(latest?.sources ?? [], openSource);
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps

  // Thao tác nhanh từ Trợ lý AI: gửi câu hỏi được soạn sẵn (đang bận / bị khóa thì chỉ điền vào ô nhập).
  const lastAsk = useRef<number | null>(null);
  useEffect(() => {
    if (!ask || !status || ask.nonce === lastAsk.current) return;
    lastAsk.current = ask.nonce;
    if (busy || blocked) setInput(ask.text);
    else void send(ask.text);
  }, [ask, status]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeConversation = async (conversation: TutorConversation) => {
    if (!(await showConfirm({ title: `Xóa “${conversation.title}”?`, message: '', type: 'danger', confirmText: 'Xóa' }))) return;
    try {
      await tutorApi.remove(conversation.id);
      setConversations((list) => list.filter((c) => c.id !== conversation.id));
      if (conversation.id === activeId) newConversation();
    } catch (err: any) {
      setNotice(err.message || 'Không xóa được cuộc trò chuyện.');
    }
  };

  const rate = async (message: ShownMessage, value: 1 | -1) => {
    const next = message.feedback === value ? 0 : value;
    const apply = (feedback: number | null) => setMessages((list) => list.map((m) => (m.id === message.id ? { ...m, feedback } : m)));
    apply(next || null);
    try {
      await tutorApi.feedback(message.id, next as -1 | 0 | 1);
    } catch {
      apply(message.feedback);
    }
  };

  const showSource = (messageId: string, n: number) => {
    setExpanded((state) => ({ ...state, [messageId]: true }));
    setHighlight(`${messageId}-${n}`);
    window.setTimeout(() => document.getElementById(`tutor-src-${messageId}-${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  };

  const openSource = (source: TutorSource) => {
    if (source.source_type === 'MATERIAL' && source.file_url) {
      window.open(materialHref(source.file_url, source.page), '_blank', 'noopener');
    } else if (source.lesson_id) {
      onOpenLesson?.(source.lesson_id);
    }
  };

  const previousQuestion = (index: number) => {
    for (let i = index - 1; i >= 0; i--) if (messages[i].sender === 'USER') return messages[i].message;
    return null;
  };

  if (!status || (hiddenForStudent && !open && !embedded)) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-24 right-6 z-30 inline-flex items-center gap-2 pl-3 pr-4 py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold shadow-xl shadow-violet-600/30"
      >
        <Bot className="w-5 h-5" /> Hỏi AI Tutor
      </button>
    );
  }

  const renderSources = (message: ShownMessage) => {
    if (!message.sources.length) return null;
    const cited = message.sources.filter((s) => s.cited);
    const labels = sourceLabels(message.sources);
    const isOpen = expanded[message.id];
    const shown = isOpen ? message.sources : cited;
    return (
      <div className="mt-2 space-y-1.5">
        {shown.map((source) => {
          const key = `${message.id}-${source.n}`;
          return (
            <button
              key={key}
              id={`tutor-src-${key}`}
              type="button"
              onClick={() => openSource(source)}
              className={`w-full text-left p-2 rounded-xl border text-xs transition-colors ${
                highlight === key ? 'border-violet-400 bg-violet-50' : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-1.5 font-bold text-slate-700">
                <span className="w-4 h-4 shrink-0 rounded bg-violet-100 text-violet-700 text-xs font-bold flex items-center justify-center">{source.n}</span>
                {source.source_type === 'MATERIAL' ? <FileText className="w-3.5 h-3.5 shrink-0 text-slate-500" /> : <BookOpen className="w-3.5 h-3.5 shrink-0 text-slate-500" />}
                <span className="truncate">{labels[source.n]}</span>
              </span>
              {(isOpen || highlight === key) && <span className="block mt-1 text-slate-500 line-clamp-3">{source.snippet}</span>}
            </button>
          );
        })}
        {message.sources.length > cited.length && (
          <button type="button" onClick={() => setExpanded((s) => ({ ...s, [message.id]: !isOpen }))} className="text-xs font-bold text-violet-700 hover:underline">
            {isOpen ? 'Thu gọn nguồn' : cited.length ? `Xem thêm ${message.sources.length - cited.length} nguồn liên quan` : `Xem ${message.sources.length} nguồn liên quan`}
          </button>
        )}
      </div>
    );
  };

  const renderAnswer = (message: ShownMessage, index: number) => {
    const citations = sourceLabels(message.sources);
    const failed = message.status === 'FAILED';
    const retryQuestion = failed ? previousQuestion(index) : null;
    return (
      <div key={message.id} className="flex gap-2">
        <div className="w-7 h-7 shrink-0 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center"><Bot className="w-4 h-4" /></div>
        <div className="min-w-0 flex-1">
          {message.mode === 'HINT' && (
            <p className="mb-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                Chế độ gợi ý: câu hỏi giống đề {message.hintAssignment ? <strong>{message.hintAssignment}</strong> : 'một bài tập'} chưa tới hạn nộp, nên AI chỉ gợi ý hướng làm.
              </span>
            </p>
          )}
          <div className={`px-3 py-2.5 rounded-2xl rounded-tl-md ${message.mode === 'NO_SOURCE' ? 'bg-slate-100' : 'bg-white border border-slate-200'}`}>
            {message.mode === 'NO_SOURCE' && <SearchX className="w-4 h-4 text-slate-500 mb-1" />}
            {message.status === 'STREAMING' ? (
              <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang trả lời…</p>
            ) : message.message ? (
              <AiMarkdown text={message.message} citations={citations} onCite={(n) => showSource(message.id, n)} />
            ) : null}
            {failed && (
              <p className="mt-1.5 text-xs text-rose-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> Câu trả lời bị gián đoạn.
                {retryQuestion && !busy && !blocked && (
                  <button type="button" onClick={() => void send(retryQuestion)} className="inline-flex items-center gap-1 font-bold hover:underline">
                    <RotateCcw className="w-3 h-3" /> Hỏi lại
                  </button>
                )}
              </p>
            )}
          </div>
          {renderSources(message)}
          {message.status === 'COMPLETED' && !message.id.startsWith('pending-') && (
            <div className="mt-1 flex items-center gap-1 text-slate-500">
              <button type="button" onClick={() => void rate(message, 1)} title="Hữu ích" className={`p-1 rounded-lg hover:bg-slate-100 ${message.feedback === 1 ? 'text-emerald-600' : ''}`}>
                <ThumbsUp className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => void rate(message, -1)} title="Chưa tốt" className={`p-1 rounded-lg hover:bg-slate-100 ${message.feedback === -1 ? 'text-rose-600' : ''}`}>
                <ThumbsDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const pendingStage = pending && !pending.text
    ? slow
      ? 'Mô hình đang phản hồi chậm hơn thường lệ, bạn chờ thêm chút nhé...'
      : pending.stage === 'writing'
        ? 'Đang soạn câu trả lời...'
        : 'Đang tìm trong tài liệu khóa học...'
    : null;
  const quota = quotaLabel(status.quota);

  return (
    <aside className={embedded ? 'flex flex-col flex-1 min-h-0 bg-slate-50' : 'fixed inset-0 z-50 flex flex-col bg-slate-50 lg:static lg:z-auto lg:w-[400px] lg:shrink-0 lg:border-l lg:border-slate-200'}>
      <div className="flex items-center gap-2 px-4 py-3 bg-white border-b border-slate-200">
        <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center"><Bot className="w-4 h-4" /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900">AI Tutor</p>
          <p className="text-xs text-slate-500 truncate">{lessonTitle ? `Đang học: ${lessonTitle}` : 'Hỏi về tài liệu của khóa học'}</p>
        </div>
        {!hideHistory && (
          <button type="button" onClick={() => setShowHistory((v) => !v)} title="Lịch sử hỏi đáp" className={`p-2 rounded-xl hover:bg-slate-100 ${showHistory ? 'text-violet-700 bg-violet-50' : 'text-slate-500'}`}>
            <History className="w-4 h-4" />
          </button>
        )}
        <button type="button" onClick={newConversation} disabled={busy} title="Cuộc trò chuyện mới" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40">
          <MessageSquarePlus className="w-4 h-4" />
        </button>
        {!embedded && (
          <button type="button" onClick={() => setOpen(false)} title="Đóng" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {showHistory ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {conversations.length === 0 && <p className="text-xs text-slate-500 text-center py-8">Chưa có cuộc trò chuyện.</p>}
          {conversations.map((conversation) => (
            <div key={conversation.id} className={`group flex items-start gap-2 p-2.5 rounded-xl border ${conversation.id === activeId ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white'}`}>
              <button type="button" onClick={() => void openConversation(conversation.id)} className="min-w-0 flex-1 text-left">
                <p className="text-xs font-bold text-slate-800 truncate">{conversation.title}</p>
                <p className="text-xs text-slate-500 truncate">
                  {[conversation.lesson_title, `${conversation.question_count} câu hỏi`, relativeTime(conversation.updated_at)].filter(Boolean).join(' · ')}
                </p>
              </button>
              <button type="button" onClick={() => void removeConversation(conversation)} disabled={busy && conversation.id === activeId} title="Xóa" className="p-1 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {loadingConversation && messages.length === 0 && <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tải...</p>}
          {!loadingConversation && messages.length === 0 && !pending && (
            <div className="text-center py-6 space-y-4 animate-fade-up">
              <span aria-hidden className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-brand-600 text-white shadow-lg shadow-violet-600/25">
                <Sparkles className="h-7 w-7" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-800">Bạn cần giải thích phần nào?</p>
                <p className="text-xs text-slate-500">AI trả lời dựa trên tài liệu của khóa học.</p>
              </div>
              {!blocked && (
                <div className="space-y-1.5 text-left">
                  {suggestions.map((suggestion, index) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void send(suggestion)}
                      style={{ animationDelay: `${80 + index * 40}ms` }}
                      className="group flex w-full items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 shadow-2xs transition-ui hover:-translate-y-0.5 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-800 animate-fade-up"
                    >
                      <MessageCircleQuestion className="h-4 w-4 shrink-0 text-violet-500" />
                      <span className="min-w-0 flex-1">{suggestion}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition-colors group-hover:text-violet-500" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {messages.map((message, index) =>
            message.sender === 'USER' ? (
              <div key={message.id} className="flex justify-end">
                <p className="max-w-[85%] px-3 py-2 rounded-2xl rounded-tr-md bg-violet-600 text-white text-[13px] whitespace-pre-wrap break-words">{message.message}</p>
              </div>
            ) : (
              renderAnswer(message, index)
            ),
          )}
          {pending && (
            pending.text
              ? renderAnswer({ ...pendingToMessage(pending, 'now'), id: 'pending-live', status: 'COMPLETED', hintAssignment: pending.hintAssignment }, messages.length)
              : (
                <div className="flex gap-2 items-center text-xs text-slate-500">
                  <div className="w-7 h-7 shrink-0 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center"><Loader2 className="w-4 h-4 animate-spin" /></div>
                  {pendingStage}
                </div>
              )
          )}
        </div>
      )}

      <div className="p-3 bg-white border-t border-slate-200 space-y-2">
        {notice && <p className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">{notice}</p>}
        {status.unavailable && !blocked && <p className="px-3 py-2 rounded-xl bg-slate-100 text-xs text-slate-600">{status.unavailable}</p>}
        {!blocked && !busy && messages.length > 0 && remainingSuggestions.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-0.5" aria-label="Gợi ý câu hỏi">
            {remainingSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => void send(suggestion)}
                title={suggestion}
                className="shrink-0 max-w-[260px] truncate px-2.5 py-1.5 rounded-lg border border-violet-200 bg-violet-50 text-xs font-semibold text-violet-800 hover:bg-violet-100 transition-colors"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
        {blocked ? (
          <p className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex gap-2">
            <Lock className="w-4 h-4 shrink-0" /> {blocked.message}
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(input);
            }}
            className="flex items-end gap-2"
          >
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(input);
                }
              }}
              rows={Math.min(5, Math.max(1, input.split('\n').length))}
              placeholder="Hỏi về bài học…"
              className="flex-1 resize-none px-3 py-2 rounded-xl border border-slate-200 text-[13px] focus:outline-none focus:ring-2 focus:ring-violet-200 focus:border-violet-400"
            />
            <button type="submit" disabled={busy || !input.trim()} title="Gửi" aria-label="Gửi câu hỏi" className="p-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-40">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
            </button>
          </form>
        )}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span>AI có thể nhầm — hãy đối chiếu với nguồn được trích dẫn.</span>
          <span className={input.length > maxChars ? 'text-rose-600 font-bold' : ''}>
            {input.length > maxChars * 0.8 ? `${input.length}/${maxChars}` : quota}
          </span>
        </div>
      </div>
    </aside>
  );
}
