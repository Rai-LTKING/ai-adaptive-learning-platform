'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAi } from './ai-api';
import { useSocket } from './socket-context';
import { applyJobEvent, isJobActive, type AiJob, type AiJobKind } from './ai-jobs';

export interface StartJobBody {
  kind: AiJobKind;
  lesson_id?: string;
  course_id?: string;
  quiz_id?: string;
  params?: Record<string, unknown>;
  force?: boolean;
}

/**
 * Theo dõi một tác vụ sinh nội dung AI: tiến độ qua realtime `ai:job_updated`, xong thì tải nội dung qua REST.
 * Khi tác vụ còn chạy vẫn hỏi lại định kỳ (5 giây nếu mất socket, 15 giây nếu có) để không kẹt khi lỡ sự kiện.
 */
export function useAiJob<C = Record<string, any>>() {
  const { socket, isConnected } = useSocket();
  const [job, setJob] = useState<AiJob<C> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const jobRef = useRef<AiJob<C> | null>(null);
  jobRef.current = job;

  const reload = useCallback(async (id?: string) => {
    const target = id ?? jobRef.current?.id;
    if (!target) return null;
    try {
      const data = await fetchAi<{ job: AiJob<C> }>(`/jobs/${target}`);
      setJob(data.job);
      return data.job;
    } catch (err: any) {
      setError(err.message || 'Không tải được tác vụ AI.');
      return null;
    }
  }, []);

  const start = useCallback(async (body: StartJobBody) => {
    setStarting(true);
    setError(null);
    try {
      const data = await fetchAi<{ job: AiJob<C>; reused: boolean }>('/generate', { method: 'POST', body: JSON.stringify(body) });
      setJob(data.job);
      return data;
    } catch (err: any) {
      setError(err.message || 'Không tạo được tác vụ AI.');
      return null;
    } finally {
      setStarting(false);
    }
  }, []);

  useEffect(() => {
    if (!socket || !isConnected) return;
    const onUpdate = (event: AiJob) => {
      const next = applyJobEvent(jobRef.current as AiJob | null, event);
      if (!next) return;
      setJob(next.job as AiJob<C>);
      if (next.needsContent) void reload(event.id);
    };
    socket.on('ai:job_updated', onUpdate);
    return () => {
      socket.off('ai:job_updated', onUpdate);
    };
  }, [socket, isConnected, reload]);

  const active = isJobActive(job);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => void reload(), isConnected ? 15_000 : 5_000);
    return () => window.clearInterval(timer);
  }, [active, isConnected, reload]);

  return { job, setJob, start, reload, starting, error, setError };
}
