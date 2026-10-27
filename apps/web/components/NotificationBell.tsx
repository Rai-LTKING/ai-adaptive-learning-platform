'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck } from 'lucide-react';
import { notificationMeta } from '@khoaluanlms/ui-semantics';
import { useAuth } from '../lib/auth-context';
import { useSocket } from '../lib/socket-context';
import { fetchApi } from '../lib/api';
import { Button, EmptyState, SkeletonList, cn, iconOf, TONE_CHIP } from './ui';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link_url?: string | null;
  is_read: boolean;
  created_at: string;
}

function timeAgo(dateStr: string): string {
  const diffMin = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60_000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days} ngày trước` : new Date(dateStr).toLocaleDateString('vi-VN');
}

function isToday(dateStr: string): boolean {
  return new Date(dateStr).toDateString() === new Date().toDateString();
}

export default function NotificationBell() {
  const { user, token } = useAuth();
  const { socket, isConnected } = useSocket();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[] | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [marking, setMarking] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Badge chỉ cần số chưa đọc (endpoint nhẹ); danh sách chỉ tải khi mở.
  const fetchCount = useCallback(async () => {
    if (!token) return;
    try {
      const data = await fetchApi('/notifications/unread-count');
      setUnreadCount(Number(data.data?.unreadCount ?? 0));
    } catch {
      // Lỗi mạng: giữ số cũ.
    }
  }, [token]);

  const fetchList = useCallback(async () => {
    if (!token) return;
    try {
      const data = await fetchApi('/notifications?limit=30');
      setNotifications(data.data?.notifications ?? []);
      setUnreadCount(Number(data.data?.unreadCount ?? 0));
    } catch {
      setNotifications((current) => current ?? []);
    }
  }, [token]);

  useEffect(() => {
    if (!user || !token) return undefined;
    void fetchCount();
    // Thông báo mới đến qua socket; chỉ hỏi lại định kỳ khi mất socket.
    const interval = isConnected ? null : setInterval(fetchCount, 30_000);
    const onRefresh = () => void fetchCount();
    window.addEventListener('refresh-notifications', onRefresh);
    return () => {
      if (interval) clearInterval(interval);
      window.removeEventListener('refresh-notifications', onRefresh);
    };
  }, [user, token, isConnected, fetchCount]);

  useEffect(() => {
    if (!socket) return undefined;
    const onNew = (notification: NotificationItem) => {
      setNotifications((prev) => (prev && !prev.some((n) => n.id === notification.id) ? [notification, ...prev] : prev));
      if (!notification.is_read) setUnreadCount((prev) => prev + 1);
    };
    socket.on('notification:new', onNew);
    return () => {
      socket.off('notification:new', onNew);
    };
  }, [socket]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setIsOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  const open = (item: NotificationItem) => {
    if (!item.is_read) {
      setNotifications((prev) => prev?.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)) ?? prev);
      setUnreadCount((prev) => Math.max(0, prev - 1));
      void fetchApi(`/notifications/${item.id}/read`, { method: 'PUT' }).catch(() => undefined);
    }
    if (item.link_url) {
      setIsOpen(false);
      router.push(item.link_url);
    }
  };

  const markAll = async () => {
    setMarking(true);
    try {
      await fetchApi('/notifications/mark-all-read', { method: 'PUT' });
      setNotifications((prev) => prev?.map((n) => ({ ...n, is_read: true })) ?? prev);
      setUnreadCount(0);
    } finally {
      setMarking(false);
    }
  };

  if (!user) return null;

  const groups = notifications
    ? [
        { label: 'Hôm nay', items: notifications.filter((n) => isToday(n.created_at)) },
        { label: 'Trước đó', items: notifications.filter((n) => !isToday(n.created_at)) },
      ].filter((group) => group.items.length)
    : [];

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => {
          const next = !isOpen;
          setIsOpen(next);
          if (next) void fetchList();
        }}
        aria-label={unreadCount ? `Thông báo, ${unreadCount} chưa đọc` : 'Thông báo'}
        aria-expanded={isOpen}
        className="relative grid h-10 w-10 place-items-center rounded-control text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        <Bell className="h-5 w-5" aria-hidden />
        {unreadCount > 0 ? (
          <span className="absolute right-1 top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-600 px-1 text-xs font-bold leading-none text-white ring-2 ring-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        ) : null}
      </button>

      {isOpen ? (
        <div role="dialog" aria-label="Thông báo" className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-card border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-bold text-slate-900">Thông báo</h3>
            {unreadCount > 0 ? (
              <Button variant="ghost" size="sm" icon={CheckCheck} loading={marking} onClick={() => void markAll()}>
                Đọc tất cả
              </Button>
            ) : null}
          </div>
          <div className="max-h-[420px] overflow-y-auto">
            {notifications === null ? (
              <SkeletonList count={3} className="p-3" />
            ) : groups.length === 0 ? (
              <EmptyState compact icon={Bell} title="Chưa có thông báo" />
            ) : (
              groups.map((group) => (
                <section key={group.label}>
                  <h4 className="bg-slate-50 px-4 py-1.5 text-xs font-semibold text-slate-500">{group.label}</h4>
                  <ul className="divide-y divide-slate-100">
                    {group.items.map((item) => {
                      const meta = notificationMeta(item.type);
                      const Icon = iconOf(meta.icon);
                      return (
                        <li key={item.id}>
                          <button type="button" onClick={() => open(item)} className={cn('flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50', !item.is_read && 'bg-brand-50/40')}>
                            <span className={cn('mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-control', TONE_CHIP[meta.tone])}>
                              <Icon className="h-4 w-4" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className={cn('truncate text-sm', item.is_read ? 'text-slate-700' : 'font-semibold text-slate-900')}>{item.title}</span>
                                {!item.is_read ? <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="Chưa đọc" /> : null}
                              </span>
                              <span className="mt-0.5 line-clamp-2 block text-xs text-slate-600">{item.message}</span>
                              <span className="mt-1 block text-xs text-slate-500">{timeAgo(item.created_at)}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
