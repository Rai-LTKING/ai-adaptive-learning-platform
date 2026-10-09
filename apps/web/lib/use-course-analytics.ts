'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from './socket-context';
import { fetchAnalytics } from './analytics-api';
import { mergeStudentRow, prependFeed } from './analytics-format';
import { applyRiskUpdate } from './risk-format';
import type { CourseKpi, FeedItem, HeatmapCell, LessonFunnelRow, PresenceState, RiskUpdateEvent, StudentMetrics, StudentRow } from './analytics-types';

const FLASH_MS = 2500;
const FUNNEL_REFRESH_MS = 15_000;

/**
 * Dữ liệu dashboard phân tích của một khóa cho giảng viên: tải qua REST, sau đó cập nhật
 * realtime qua room `course:<id>:staff`. Khi socket kết nối lại thì tải lại toàn bộ để
 * không sót cập nhật trong lúc mất kết nối.
 */
export function useCourseAnalytics(courseId: string, enabled: boolean) {
  const { socket, isConnected } = useSocket();
  const [kpi, setKpi] = useState<CourseKpi | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [lessons, setLessons] = useState<{ total_students: number; lessons: LessonFunnelRow[] } | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapCell[]>([]);
  const [presence, setPresence] = useState<PresenceState | null>(null);
  const [flashing, setFlashing] = useState<Set<string>>(new Set());
  const [interventionTick, setInterventionTick] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const funnelTimer = useRef<number | null>(null);

  const loadFunnel = useCallback(async () => {
    try {
      setLessons(await fetchAnalytics(`/courses/${courseId}/lessons`));
    } catch {
      // Phễu bài học là phụ; lỗi tạm thời không chặn dashboard.
    }
  }, [courseId]);

  const load = useCallback(async () => {
    if (!enabled || !courseId) return;
    setError(null);
    try {
      const [overview, rows, activity, heat] = await Promise.all([
        fetchAnalytics<{ kpi: CourseKpi }>(`/courses/${courseId}/overview`),
        fetchAnalytics<{ students: StudentRow[] }>(`/courses/${courseId}/students`),
        fetchAnalytics<{ items: FeedItem[] }>(`/courses/${courseId}/activity-feed?limit=30`),
        fetchAnalytics<{ cells: HeatmapCell[] }>(`/courses/${courseId}/heatmap?days=30`),
      ]);
      setKpi(overview.kpi);
      setStudents(rows.students);
      setFeed(activity.items);
      setHeatmap(heat.cells);
      void loadFunnel();
    } catch (err: any) {
      setError(err.message || 'Không tải được dữ liệu phân tích.');
    } finally {
      setLoading(false);
    }
  }, [courseId, enabled, loadFunnel]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!enabled || !socket || !isConnected || !courseId) return;

    const flash = (userId: string) => {
      setFlashing((prev) => new Set(prev).add(userId));
      window.setTimeout(() => setFlashing((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      }), FLASH_MS);
    };
    const scheduleFunnel = () => {
      if (funnelTimer.current) return;
      funnelTimer.current = window.setTimeout(() => {
        funnelTimer.current = null;
        void loadFunnel();
      }, FUNNEL_REFRESH_MS);
    };

    const onPresence = (data: PresenceState) => { if (data.courseId === courseId) setPresence(data); };
    const onStudent = (data: { courseId: string; student: StudentRow['student']; metrics: StudentMetrics }) => {
      if (data.courseId !== courseId) return;
      setStudents((rows) => mergeStudentRow(rows, data));
      flash(data.student.id);
    };
    const onRemoved = (data: { courseId: string; userId: string }) => {
      if (data.courseId === courseId) setStudents((rows) => rows.filter((row) => row.student.id !== data.userId));
    };
    const onKpi = (data: CourseKpi) => {
      if (data.courseId !== courseId) return;
      setKpi((prev) => (prev && new Date(prev.updated_at) > new Date(data.updated_at) ? prev : data));
    };
    // ai-service tính lại nguy cơ (ban đêm, nút "Tính lại", sau khi chấm điểm).
    // Thẻ KPI nguy cơ suy ra từ bảng nên chỉ cần vá bảng.
    const onRisk = (data: RiskUpdateEvent) => {
      if (data.courseId !== courseId) return;
      setStudents((rows) => applyRiskUpdate(rows, data).rows);
      data.students.filter((s) => s.risk_level !== s.previous_level).forEach((s) => flash(s.user_id));
    };
    const onIntervention = (data: { courseId: string; userId: string }) => {
      if (data.courseId === courseId) setInterventionTick((tick) => ({ ...tick, [data.userId]: (tick[data.userId] ?? 0) + 1 }));
    };
    const onActivity = (data: FeedItem) => {
      if (data.courseId !== courseId) return;
      setFeed((items) => prependFeed(items, data));
      if (data.event_type === 'LESSON_VIEW' || data.event_type === 'LESSON_COMPLETE') scheduleFunnel();
    };

    socket.on('analytics:presence', onPresence);
    socket.on('analytics:student_updated', onStudent);
    socket.on('analytics:student_removed', onRemoved);
    socket.on('analytics:course_kpi', onKpi);
    socket.on('risk:updated', onRisk);
    socket.on('risk:intervention', onIntervention);
    socket.on('analytics:activity', onActivity);
    socket.emit('join_course_analytics', { courseId }, (res: { success: boolean; presence?: PresenceState }) => {
      if (res?.success && res.presence) setPresence(res.presence);
    });

    return () => {
      socket.emit('leave_course_analytics', { courseId });
      socket.off('analytics:presence', onPresence);
      socket.off('analytics:student_updated', onStudent);
      socket.off('analytics:student_removed', onRemoved);
      socket.off('analytics:course_kpi', onKpi);
      socket.off('risk:updated', onRisk);
      socket.off('risk:intervention', onIntervention);
      socket.off('analytics:activity', onActivity);
      if (funnelTimer.current) {
        window.clearTimeout(funnelTimer.current);
        funnelTimer.current = null;
      }
    };
  }, [socket, isConnected, courseId, enabled, loadFunnel]);

  // Socket vừa kết nối lại sau khi mất mạng: tải lại để không sót sự kiện.
  const wasConnected = useRef(isConnected);
  useEffect(() => {
    if (isConnected && !wasConnected.current && enabled) void load();
    wasConnected.current = isConnected;
  }, [isConnected, enabled, load]);

  const recompute = useCallback(async () => {
    const result = await fetchAnalytics<{ recomputed: number; risk: { summary?: Record<string, number> } | null }>(`/courses/${courseId}/recompute`, { method: 'POST' });
    await load();
    return result;
  }, [courseId, load]);

  return { kpi, students, feed, lessons, heatmap, presence, flashing, loading, error, isLive: isConnected, reload: load, recompute, interventionTick };
}
