'use client';

import { useEffect, useState } from 'react';
import { useSocket } from './socket-context';

export type MaterialIndexState = 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';

export interface MaterialIndexStatus {
  status: MaterialIndexState;
  chunk_count?: number | null;
  error?: string | null;
}

/**
 * Trạng thái đưa tài liệu vào AI (Qdrant) cập nhật realtime cho giảng viên.
 * ai-service đẩy `material:index_status` vào room `course:<id>:staff`.
 */
export function useMaterialIndexStatus(courseId: string, enabled: boolean) {
  const { socket, isConnected } = useSocket();
  const [live, setLive] = useState<Record<string, MaterialIndexStatus>>({});

  useEffect(() => {
    if (!enabled || !socket || !isConnected || !courseId) return;
    const onStatus = (data: { courseId: string; materialId: string; status: MaterialIndexState; chunk_count?: number | null; error?: string | null }) => {
      if (data.courseId !== courseId) return;
      setLive((prev) => ({ ...prev, [data.materialId]: { status: data.status, chunk_count: data.chunk_count, error: data.error } }));
    };
    socket.on('material:index_status', onStatus);
    socket.emit('join_course_analytics', { courseId });
    return () => {
      socket.off('material:index_status', onStatus);
    };
  }, [socket, isConnected, courseId, enabled]);

  const markPending = (materialId: string) => setLive((prev) => ({ ...prev, [materialId]: { status: 'PENDING', error: null } }));
  return { live, markPending };
}
