'use client';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Info, X } from 'lucide-react';
import { Button } from './Button';
import { cn } from './cn';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Đóng khi bấm ra ngoài hoặc Esc. */
function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close, ref]);
}

/** Gợi ý ngắn khi rê chuột hoặc focus (không chứa thao tác). */
export function Tooltip({ content, children, side = 'top', className }: { content: React.ReactNode; children: React.ReactElement; side?: 'top' | 'bottom'; className?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
      {React.cloneElement(children, { 'aria-describedby': open ? id : undefined })}
      {open ? (
        <span
          role="tooltip"
          id={id}
          className={cn(
            'pointer-events-none absolute left-1/2 z-40 w-max max-w-[260px] -translate-x-1/2 rounded-control bg-slate-900 px-2.5 py-1.5 text-xs leading-snug text-white shadow-lg',
            side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
            className,
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}

/** Popover neo vào một nút; dùng cho ⓘ, chip có chi tiết, bộ chọn nhỏ. */
export function Popover({ trigger, children, align = 'start', className, label }: { trigger: (props: { open: boolean; toggle: () => void; id: string }) => React.ReactNode; children: React.ReactNode; align?: 'start' | 'end' | 'center'; className?: string; label?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, rootRef);
  return (
    <span ref={rootRef} className="relative inline-flex">
      {trigger({ open, toggle: () => setOpen((value) => !value), id })}
      {open ? (
        <span
          id={id}
          role="dialog"
          aria-label={label}
          className={cn(
            'absolute top-full z-40 mt-1.5 block w-max max-w-[300px] rounded-chip border border-slate-200 bg-white p-3 text-left text-xs leading-relaxed text-slate-600 shadow-lg',
            align === 'end' ? 'right-0' : align === 'center' ? 'left-1/2 -translate-x-1/2' : 'left-0',
            className,
          )}
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}

/** ⓘ cạnh nhãn: chứa quy tắc/cách tính thay vì hộp chữ luôn hiện. */
export function InfoTip({ children, label = 'Giải thích', align = 'start' }: { children: React.ReactNode; label?: string; align?: 'start' | 'end' | 'center' }) {
  return (
    <Popover
      label={label}
      align={align}
      trigger={({ open, toggle, id }) => (
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            toggle();
          }}
          className="inline-grid h-5 w-5 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
        >
          <Info className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    >
      {children}
    </Popover>
  );
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  /** Chỉ dùng khi thật cần (≤1 câu). */
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Không cho đóng khi bấm nền (form đang nhập dở). */
  dismissable?: boolean;
  initialFocus?: React.RefObject<HTMLElement>;
}

/**
 * Hành vi hộp thoại dùng chung: focus vào phần tử đầu (hoặc `initialFocus`), giữ Tab bên trong, Esc để đóng,
 * khóa cuộn trang, trả focus về chỗ cũ khi đóng. Dùng cho `Modal` và các hộp thoại tự vẽ (modal-context, Navbar…).
 */
export function useDialogA11y(open: boolean, onClose: () => void, panelRef: React.RefObject<HTMLElement>, initialFocus?: React.RefObject<HTMLElement>) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = initialFocus?.current ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, panelRef, initialFocus]);
}

/** Overlay tự vẽ chỉ cần Esc để đóng (không đổi markup): `useEscapeClose(open, () => setOpen(false))`. */
export function useEscapeClose(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
}

const MODAL_SIZE = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };

/** Hộp thoại: role=dialog, giữ focus bên trong, Esc để đóng, trả focus về nút đã mở. */
export function Modal({ open, onClose, title, description, children, footer, size = 'md', dismissable = true, initialFocus }: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useDialogA11y(open, onClose, panelRef, initialFocus);

  if (!open || !mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex animate-fade-in items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onMouseDown={(event) => dismissable && event.target === event.currentTarget && onClose()}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn('flex max-h-[92vh] w-full animate-pop flex-col overflow-hidden rounded-t-sheet bg-white shadow-pop sm:rounded-sheet', MODAL_SIZE[size])}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold leading-snug text-slate-900">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-0.5 text-sm text-slate-500">
                {description}
              </p>
            ) : null}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="-mr-1 inline-grid h-9 w-9 shrink-0 place-items-center rounded-control text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  /** Nêu hành động + đối tượng: "Xóa bài học “Giới thiệu”?" */
  title: string;
  /** ≤20 từ, chỉ nêu hệ quả. */
  body?: React.ReactNode;
  /** Động từ: "Xóa", "Đăng xuất", "Khóa tài khoản". */
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  /** Bắt gõ lại chuỗi này để bật nút (xóa không hoàn tác). */
  requireText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel = 'Hủy', danger, loading, requireText, onConfirm, onCancel }: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const inputId = useId();
  useEffect(() => {
    if (!open) setTyped('');
  }, [open]);
  const blocked = !!requireText && typed.trim() !== requireText;
  return (
    <Modal
      open={open}
      onClose={onCancel}
      size="sm"
      title={
        <span className="flex items-start gap-2">
          {danger ? <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-rose-600" aria-hidden /> : null}
          <span>{title}</span>
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} disabled={blocked}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {body ? <div className="text-sm leading-relaxed text-slate-600">{body}</div> : null}
      {requireText ? (
        <div className={cn(body && 'mt-3')}>
          <label htmlFor={inputId} className="mb-1.5 block text-xs font-semibold text-slate-700">
            Gõ <span className="font-bold text-slate-900">{requireText}</span> để xác nhận
          </label>
          <input
            id={inputId}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            className="h-10 w-full rounded-control border border-slate-200 px-3 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>
      ) : null}
    </Modal>
  );
}
