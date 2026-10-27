'use client';

import React, { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button, ConfirmDialog, Modal } from '../components/ui';
import { notify } from './notify';

export type ModalType = 'success' | 'error' | 'warning' | 'info' | 'danger';

export interface AlertOptions {
  title?: string;
  message: string;
  type?: ModalType;
  buttonText?: string;
  onClose?: () => void;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  type?: ModalType;
  confirmText?: string;
  cancelText?: string;
}

interface ModalContextType {
  /** Thành công / thông tin / cảnh báo → toast (không chặn); lỗi → hộp thoại có nút "Đóng". */
  showAlert: (messageOrOptions: string | AlertOptions, type?: ModalType) => Promise<void>;
  /** Hộp xác nhận: tiêu đề nêu hành động + đối tượng, thân chỉ nêu hệ quả, nút là động từ. */
  showConfirm: (messageOrOptions: string | ConfirmOptions, type?: ModalType) => Promise<boolean>;
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

interface ErrorState {
  title: string;
  message: string;
  buttonText: string;
  resolve: () => void;
}

interface ConfirmState {
  title: string;
  message: string;
  danger: boolean;
  confirmText: string;
  cancelText: string;
  resolve: (value: boolean) => void;
}

export function ModalProvider({ children }: { children: ReactNode }) {
  const [errorState, setErrorState] = useState<ErrorState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const showAlert = useCallback((messageOrOptions: string | AlertOptions, defaultType: ModalType = 'info'): Promise<void> => {
    const opts: AlertOptions = typeof messageOrOptions === 'string' ? { message: messageOrOptions, type: defaultType } : messageOrOptions;
    const type = opts.type || defaultType;
    if (type !== 'error' && type !== 'danger') {
      notify(opts.message, type === 'success' ? 'success' : type === 'warning' ? 'error' : 'info');
      opts.onClose?.();
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      setErrorState({
        title: opts.title || 'Chưa thực hiện được',
        message: opts.message,
        buttonText: opts.buttonText || 'Đóng',
        resolve: () => {
          opts.onClose?.();
          resolve();
        },
      });
    });
  }, []);

  const showConfirm = useCallback((messageOrOptions: string | ConfirmOptions, defaultType: ModalType = 'warning'): Promise<boolean> => {
    const opts: ConfirmOptions = typeof messageOrOptions === 'string' ? { message: messageOrOptions, type: defaultType } : messageOrOptions;
    const type = opts.type || defaultType;
    return new Promise<boolean>((resolve) => {
      setConfirmState({
        // Không có tiêu đề riêng thì câu hỏi chính là tiêu đề.
        title: opts.title || opts.message,
        message: opts.title ? opts.message : '',
        danger: type === 'danger' || type === 'error',
        confirmText: opts.confirmText || 'Tiếp tục',
        cancelText: opts.cancelText || 'Hủy',
        resolve,
      });
    });
  }, []);

  const closeError = () => {
    errorState?.resolve();
    setErrorState(null);
  };

  const answer = (value: boolean) => {
    confirmState?.resolve(value);
    setConfirmState(null);
  };

  return (
    <ModalContext.Provider value={{ showAlert, showConfirm }}>
      {children}

      <Modal
        open={!!errorState}
        onClose={closeError}
        size="sm"
        title={
          <span className="flex items-start gap-2">
            <AlertCircle className="mt-1 h-5 w-5 shrink-0 text-rose-600" aria-hidden />
            <span>{errorState?.title}</span>
          </span>
        }
        footer={<Button onClick={closeError}>{errorState?.buttonText}</Button>}
      >
        <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">{errorState?.message}</p>
      </Modal>

      <ConfirmDialog
        open={!!confirmState}
        title={confirmState?.title ?? ''}
        body={confirmState?.message ? <span className="whitespace-pre-line">{confirmState.message}</span> : undefined}
        confirmLabel={confirmState?.confirmText ?? 'Tiếp tục'}
        cancelLabel={confirmState?.cancelText}
        danger={confirmState?.danger}
        onCancel={() => answer(false)}
        onConfirm={() => answer(true)}
      />
    </ModalContext.Provider>
  );
}

export function useModal() {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error('useModal must be used within a ModalProvider');
  }
  return context;
}
