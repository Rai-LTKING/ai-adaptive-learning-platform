'use client';

import React, { useEffect, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from './auth-context';
import { DEFAULT_STALE_MS, retryDelay, shouldRetry, staleRoots } from './query-policy';

function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_STALE_MS,
        gcTime: 5 * 60_000,
        retry: shouldRetry,
        retryDelay,
        refetchOnWindowFocus: true,
      },
    },
  });
  // staleTime theo loại dữ liệu (phần tử đầu của queryKey) thay vì một con số chung.
  for (const [root, staleTime] of staleRoots()) client.setQueryDefaults([root], { staleTime });
  return client;
}

/**
 * Bộ nhớ đệm dữ liệu dùng chung cho các trang.
 * - Đổi sang tài khoản khác hoặc đăng xuất: xóa sạch để không lộ dữ liệu người trước.
 * - Khách vừa đăng nhập / phiên vừa khôi phục (null → user): cache chỉ có dữ liệu công khai, nên chỉ đánh dấu cũ.
 *   `clear()` ở đây sẽ hủy các request đang chạy (CancelledError) và làm trang đang tải báo "không tìm thấy".
 */
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(createQueryClient);
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const previous = useRef(userId);
  useEffect(() => {
    const before = previous.current;
    previous.current = userId;
    if (before === userId) return;
    if (before === null) {
      void client.invalidateQueries(undefined, { cancelRefetch: false });
    } else {
      client.clear();
    }
  }, [client, userId]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
