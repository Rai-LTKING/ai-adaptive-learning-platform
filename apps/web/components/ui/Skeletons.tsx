/**
 * Khung chờ theo đúng bố cục từng khu (dùng cho `loading.tsx` và lúc trang đang lấy dữ liệu), để bấm chuyển trang là
 * thấy ngay hình dạng trang thay vì màn trắng hay dòng chữ "Đang tải…". Không có 'use client' để dùng được ở server.
 */
import { Skeleton } from './Feedback';

export function LearnSkeleton() {
  return (
    <div role="status" aria-label="Đang tải bài học" className="flex h-[calc(100dvh-65px)] flex-col overflow-hidden bg-slate-100">
      <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-3">
        <Skeleton className="h-9 w-9 rounded-xl" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="hidden h-2 w-48 rounded-full sm:block" />
      </div>
      <div className="flex flex-1 overflow-hidden">
        <div className="hidden w-80 shrink-0 space-y-3 border-r border-slate-200 bg-white p-4 lg:block">
          <Skeleton className="h-9 w-full rounded-xl" />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-7 w-7 rounded-xl" />
              <Skeleton className="h-4 flex-1" />
            </div>
          ))}
        </div>
        <div className="flex-1 space-y-4 p-4 sm:p-8">
          <div className="mx-auto max-w-4xl space-y-4">
            <Skeleton className="aspect-video w-full rounded-3xl" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-4/6" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Đang tải" className="pb-16">
      <div className="bg-gradient-to-r from-brand-700 via-indigo-700 to-slate-900 px-4 pb-16 pt-10 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl items-center gap-4">
          <div className="h-16 w-16 animate-pulse rounded-2xl bg-white/15" />
          <div className="space-y-2">
            <div className="h-3 w-32 animate-pulse rounded bg-white/15" />
            <div className="h-6 w-64 animate-pulse rounded bg-white/20" />
          </div>
        </div>
      </div>
      <div className="mx-auto -mt-8 max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-40 rounded-3xl" />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-72 rounded-3xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Đang tải" className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-5 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
        <Skeleton className="h-20 w-20 shrink-0 rounded-2xl" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-6 w-3/5" />
          <Skeleton className="h-3 w-2/5" />
        </div>
      </div>
      <Skeleton className="h-11 w-full max-w-xl rounded-2xl" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Skeleton className="h-64 rounded-3xl lg:col-span-2" />
        <Skeleton className="h-64 rounded-3xl" />
      </div>
    </div>
  );
}
