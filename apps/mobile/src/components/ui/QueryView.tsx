import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { SkeletonList } from './Skeleton';
import { EmptyState, ErrorState, type EmptyStateProps } from './States';

export interface QueryViewProps<T> {
  query: Pick<UseQueryResult<T>, 'data' | 'isPending' | 'isError' | 'error' | 'refetch' | 'isRefetching'>;
  children: (data: T) => ReactNode;
  /** Dữ liệu được coi là rỗng (mặc định: mảng rỗng). */
  isEmpty?: (data: T) => boolean;
  empty?: EmptyStateProps;
  skeleton?: ReactNode;
  compact?: boolean;
}

function defaultIsEmpty(data: unknown): boolean {
  return Array.isArray(data) && data.length === 0;
}

/**
 * Hiển thị đủ trạng thái của một truy vấn: đang tải (skeleton) → lỗi (thử lại) → rỗng → nội dung.
 * Khi đã có dữ liệu cũ mà tải lại lỗi, vẫn giữ dữ liệu cũ (banner mất mạng báo riêng).
 */
export function QueryView<T>({ query, children, isEmpty = defaultIsEmpty, empty, skeleton, compact }: QueryViewProps<T>) {
  if (query.isPending) return <>{skeleton ?? <SkeletonList />}</>;
  if (query.isError && query.data === undefined) {
    return <ErrorState compact={compact} message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />;
  }
  const data = query.data as T;
  if (empty && isEmpty(data)) return <EmptyState compact={compact} {...empty} />;
  return <>{children(data)}</>;
}
