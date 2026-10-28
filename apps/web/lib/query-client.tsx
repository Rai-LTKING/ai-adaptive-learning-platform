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

/** Bộ nhớ đệm dữ liệu dùng chung cho các trang; đổi / đăng xuất tài khoản thì xóa sạch để không lộ dữ liệu người trước. */
export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(createQueryClient);
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const previous = useRef(userId);
  useEffect(() => {
    if (previous.current !== userId) client.clear();
    previous.current = userId;
  }, [client, userId]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
