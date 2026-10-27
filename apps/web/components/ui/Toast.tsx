'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from './cn';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  show: (message: string, options?: { tone?: ToastTone; action?: ToastItem['action']; duration?: number }) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const STYLE: Record<ToastTone, { icon: typeof Info; iconClass: string }> = {
  success: { icon: CheckCircle2, iconClass: 'text-emerald-400' },
  error: { icon: AlertCircle, iconClass: 'text-rose-400' },
  info: { icon: Info, iconClass: 'text-sky-300' },
};

/** Thông báo ngắn không chặn thao tác (thay modal "Thành công"). Tối đa 3 cái, tự ẩn. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    setMounted(true);
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);


  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const show = useCallback<ToastApi['show']>(
    (message, options = {}) => {
      const id = nextId.current++;
      const tone = options.tone ?? 'info';
      setItems((current) => [...current.slice(-2), { id, message, tone, action: options.action }]);
      timers.current.set(id, setTimeout(() => dismiss(id), options.duration ?? (tone === 'error' ? 6000 : 3500)));
    },
    [dismiss],
  );

  // lib/notify.ts phát sự kiện này cho code không dùng được hook.
  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message: string; tone?: ToastTone }>).detail;
      if (detail?.message) show(detail.message, { tone: detail.tone ?? 'info' });
    };
    window.addEventListener('lms:toast', onToast);
    return () => window.removeEventListener('lms:toast', onToast);
  }, [show]);

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success: (message) => show(message, { tone: 'success' }),
      error: (message) => show(message, { tone: 'error' }),
      info: (message) => show(message, { tone: 'info' }),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {mounted
        ? createPortal(
            <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-[1100] flex flex-col items-center gap-2 px-4">
              {items.map((item) => {
                const { icon: Icon, iconClass } = STYLE[item.tone];
                return (
                  <div key={item.id} role={item.tone === 'error' ? 'alert' : 'status'} className="pointer-events-auto flex w-full max-w-sm items-center gap-2.5 rounded-chip bg-slate-900 px-3.5 py-2.5 text-sm text-white shadow-lg">
                    <Icon className={cn('h-4 w-4 shrink-0', iconClass)} aria-hidden />
                    <span className="min-w-0 flex-1">{item.message}</span>
                    {item.action ? (
                      <button
                        type="button"
                        onClick={() => {
                          item.action?.onClick();
                          dismiss(item.id);
                        }}
                        className="shrink-0 text-xs font-bold text-brand-200 hover:text-white"
                      >
                        {item.action.label}
                      </button>
                    ) : null}
                    <button type="button" onClick={() => dismiss(item.id)} aria-label="Đóng thông báo" className="shrink-0 rounded-control p-0.5 text-slate-400 hover:text-white">
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within a ToastProvider');
  return context;
}
