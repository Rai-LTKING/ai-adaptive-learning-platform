'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Check,
  CheckCheck,
  BookOpen,
  FileCheck2,
  Award,
  Calendar,
  HelpCircle,
  Clock,
  ExternalLink,
  Loader2,
  Users,
  ClipboardList,
  AtSign,
  Video,
} from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import { useSocket } from '../lib/socket-context';
import { fetchApi } from '../lib/api';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link_url?: string | null;
  is_read: boolean;
  created_at: string;
}

export default function NotificationBell() {
  const { user, token } = useAuth();
  const { socket, isConnected } = useSocket();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'unread'>('all');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Mốc lần tải gần nhất: socket nối xong ngay sau khi mở trang cũng kích hoạt đồng bộ lại → tránh gọi API 2 lần liền.
  const lastFetchRef = useRef(0);

  const fetchNotifications = async (force = true) => {
    if (!token) return;
    if (!force && Date.now() - lastFetchRef.current < 5000) return;
    lastFetchRef.current = Date.now();
    try {
      const data = await fetchApi('/notifications');
      if (data.success && data.data) {
        setNotifications(data.data.notifications || []);
        const rawCount = data.data.unreadCount ?? data.data.unread_count;
        const count = typeof rawCount === 'number' ? rawCount : 0;
        setUnreadCount(count);
      }
    } catch (err) {
      console.error('Failed to fetch notifications', err);
    }
  };

  // Đồng bộ lại toàn bộ khi mở trang, khi socket (re)connect và khi cửa sổ được focus.
  // Thông báo mới đến qua socket ('notification:new'); chỉ hỏi định kỳ khi mất socket.
  useEffect(() => {
    if (user && token) {
      void fetchNotifications(false);
      const interval = isConnected ? null : setInterval(fetchNotifications, 15000);
      const onFocus = () => void fetchNotifications(false);
      const onCustomRefresh = () => fetchNotifications();
      window.addEventListener('focus', onFocus);
      window.addEventListener('refresh-notifications', onCustomRefresh);
      return () => {
        if (interval) clearInterval(interval);
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('refresh-notifications', onCustomRefresh);
      };
    }
  }, [user, token, isConnected]);

  // Realtime: prepend newly created notifications pushed by collab-service over the socket
  useEffect(() => {
    if (!socket) return;

    const handleNewNotification = (notification: NotificationItem) => {
      setNotifications((prev) => {
        if (prev.some((n) => n.id === notification.id)) return prev;
        return [notification, ...prev];
      });
      if (!notification.is_read) {
        setUnreadCount((prev) => prev + 1);
      }
    };

    socket.on('notification:new', handleNewNotification);
    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [socket]);

  // Handle outside click to close dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleMarkAsRead = async (id: string, linkUrl?: string | null) => {
    if (!token) return;
    try {
      await fetchApi(`/notifications/${id}/read`, {
        method: 'PUT'
      });
      setNotifications(prev =>
        prev.map(n => (n.id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Error marking read', err);
    }

    if (linkUrl) {
      setIsOpen(false);
      router.push(linkUrl);
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      await fetchApi('/notifications/mark-all-read', {
        method: 'PUT'
      });
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Error mark all read', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!user) return null;

  const formatTimeAgo = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (diffSec < 60) return 'Vừa xong';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin} phút trước`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours} giờ trước`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays} ngày trước`;
    return date.toLocaleDateString('vi-VN');
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'ASSIGNMENT_SUBMITTED':
        return <FileCheck2 className="w-4 h-4 text-blue-600" />;
      case 'ASSIGNMENT_GRADED':
        return <Award className="w-4 h-4 text-emerald-600" />;
      case 'COURSE_ENROLLMENT':
        return <BookOpen className="w-4 h-4 text-indigo-600" />;
      case 'CLASS_SESSION_REMINDER':
        return <Calendar className="w-4 h-4 text-amber-600" />;
      case 'QUIZ_AVAILABLE':
        return <HelpCircle className="w-4 h-4 text-purple-600" />;
      case 'WORKSPACE_INVITE':
      case 'WORKSPACE_JOIN_REQUEST':
      case 'WORKSPACE_MEMBER_APPROVED':
        return <Users className="w-4 h-4 text-indigo-600" />;
      case 'TASK_ASSIGNED':
        return <ClipboardList className="w-4 h-4 text-orange-600" />;
      case 'MESSAGE_MENTION':
        return <AtSign className="w-4 h-4 text-sky-600" />;
      case 'MEETING_STARTED':
        return <Video className="w-4 h-4 text-rose-600" />;
      default:
        return <Bell className="w-4 h-4 text-slate-600" />;
    }
  };

  const filteredNotifications = notifications.filter(n => {
    if (activeFilter === 'unread') return !n.is_read;
    return true;
  });

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Bell Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) fetchNotifications();
        }}
        aria-label="Thông báo"
        className="relative p-2 rounded-xl text-slate-600 hover:text-brand-600 hover:bg-slate-100 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500/30 cursor-pointer flex items-center justify-center"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span
            className="absolute -top-1 -right-1 flex items-center justify-center min-w-[19px] h-[19px] px-1 text-xs font-bold leading-none text-white bg-red-600 rounded-full shadow-md ring-2 ring-white select-none transition-transform"
            title={`${unreadCount} thông báo chưa đọc`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notification Dropdown Panel */}
      {isOpen && (
        <div
          style={{ zIndex: 99999 }}
          className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden z-[9999] animate-pop duration-150"
        >
          {/* Header */}
          <div className="p-3.5 bg-gradient-to-r from-slate-50 to-slate-100/70 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-800 text-sm">Thông báo</h3>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 text-xs font-semibold bg-red-100 text-red-700 rounded-full">
                  {unreadCount} mới
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                disabled={isLoading}
                className="text-xs font-medium text-brand-600 hover:text-brand-700 hover:underline flex items-center gap-1"
              >
                {isLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <CheckCheck className="w-3.5 h-3.5" />
                )}
                Đã đọc tất cả
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 bg-white text-xs">
            <button
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                activeFilter === 'all'
                  ? 'bg-brand-50 text-brand-700 font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Tất cả ({notifications.length})
            </button>
            <button
              onClick={() => setActiveFilter('unread')}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                activeFilter === 'unread'
                  ? 'bg-red-50 text-red-700 font-bold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Chưa đọc ({unreadCount})
            </button>
          </div>

          {/* List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {filteredNotifications.length === 0 ? (
              <div className="py-10 text-center px-4">
                <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-2 text-slate-500">
                  <Bell className="w-6 h-6" />
                </div>
                <p className="text-sm font-medium text-slate-600">Không có thông báo nào</p>
                <p className="text-xs text-slate-500 mt-1">
                  Thông báo mới sẽ hiện ở đây.
                </p>
              </div>
            ) : (
              filteredNotifications.map(item => (
                <div
                  key={item.id}
                  onClick={() => handleMarkAsRead(item.id, item.link_url)}
                  className={`p-3.5 flex items-start gap-3 transition-colors cursor-pointer hover:bg-slate-50 ${
                    !item.is_read ? 'bg-blue-50/40' : 'bg-white'
                  }`}
                >
                  <div className="p-2 rounded-xl bg-slate-100 shrink-0 mt-0.5">
                    {getNotificationIcon(item.type)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <p className={`text-xs font-semibold truncate ${!item.is_read ? 'text-slate-900' : 'text-slate-700'}`}>
                        {item.title}
                      </p>
                      {!item.is_read && (
                        <span className="w-2 h-2 rounded-full bg-brand-500 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                      {item.message}
                    </p>
                    <div className="flex items-center justify-between mt-2 text-xs text-slate-500">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatTimeAgo(item.created_at)}
                      </span>
                      {item.link_url && (
                        <span className="text-brand-600 font-medium flex items-center gap-0.5">
                          Xem chi tiết <ExternalLink className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
