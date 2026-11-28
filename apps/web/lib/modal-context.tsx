'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  X,
  Sparkles,
} from 'lucide-react';
import { useDialogA11y } from '../components/ui/Overlay';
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
  showAlert: (messageOrOptions: string | AlertOptions, type?: ModalType) => Promise<void>;
  showConfirm: (messageOrOptions: string | ConfirmOptions, type?: ModalType) => Promise<boolean>;
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export function ModalProvider({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);

  // Alert Modal State
  const [alertState, setAlertState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: ModalType;
    buttonText: string;
    resolve?: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'info',
    buttonText: 'Đóng',
  });

  // Confirm Modal State
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: ModalType;
    confirmText: string;
    cancelText: string;
    resolve?: (value: boolean) => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'warning',
    confirmText: 'Xác nhận',
    cancelText: 'Hủy',
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const showAlert = useCallback(
    (messageOrOptions: string | AlertOptions, defaultType: ModalType = 'info'): Promise<void> => {
      return new Promise<void>((resolve) => {
        let opts: AlertOptions;
        if (typeof messageOrOptions === 'string') {
          opts = {
            message: messageOrOptions,
            type: defaultType,
          };
        } else {
          opts = messageOrOptions;
        }

        const type = opts.type || defaultType;
        // Báo thành công không cần người dùng bấm "Đóng": hiện toast tự tắt cho thống nhất với các thao tác khác.
        // Chỉ giữ dạng hộp thoại khi trang tự đặt nút / hành động sau khi đóng.
        if (type === 'success' && !opts.buttonText && !opts.onClose) {
          notify.success(opts.message);
          resolve();
          return;
        }
        let defaultTitle = 'Thông báo';
        if (type === 'success') defaultTitle = 'Thành công';
        if (type === 'error' || type === 'danger') defaultTitle = 'Đã có lỗi xảy ra';
        if (type === 'warning') defaultTitle = 'Lưu ý';

        setAlertState({
          isOpen: true,
          title: opts.title || defaultTitle,
          message: opts.message,
          type,
          buttonText: opts.buttonText || 'Đóng',
          resolve: () => {
            if (opts.onClose) opts.onClose();
            resolve();
          },
        });
      });
    },
    []
  );

  const showConfirm = useCallback(
    (messageOrOptions: string | ConfirmOptions, defaultType: ModalType = 'warning'): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        let opts: ConfirmOptions;
        if (typeof messageOrOptions === 'string') {
          opts = {
            message: messageOrOptions,
            type: defaultType,
          };
        } else {
          opts = messageOrOptions;
        }

        const type = opts.type || defaultType;
        let defaultTitle = 'Xác nhận hành động';
        if (type === 'danger') defaultTitle = 'Cảnh báo nguy hiểm';

        setConfirmState({
          isOpen: true,
          title: opts.title || defaultTitle,
          message: opts.message,
          type,
          confirmText: opts.confirmText || 'Xác nhận',
          cancelText: opts.cancelText || 'Hủy bỏ',
          resolve: (val: boolean) => resolve(val),
        });
      });
    },
    []
  );

  // Global window.alert replacement on client side
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const originalAlert = window.alert;
    window.alert = (message?: any) => {
      const msgStr = typeof message === 'string' ? message : String(message ?? '');
      // Deduce type from keywords
      let type: ModalType = 'info';
      const lower = msgStr.toLowerCase();
      if (lower.includes('thành công') || lower.includes('hoàn thành') || lower.includes('chúc mừng')) {
        type = 'success';
      } else if (lower.includes('lỗi') || lower.includes('thất bại') || lower.includes('không thể')) {
        type = 'error';
      } else if (lower.includes('cảnh báo') || lower.includes('vui lòng') || lower.includes('yêu cầu')) {
        type = 'warning';
      }
      showAlert(msgStr, type);
    };

    return () => {
      window.alert = originalAlert;
    };
  }, [showAlert]);

  const handleCloseAlert = () => {
    setAlertState((prev) => {
      if (prev.resolve) prev.resolve();
      return { ...prev, isOpen: false };
    });
  };

  const handleConfirmAction = (confirmed: boolean) => {
    setConfirmState((prev) => {
      if (prev.resolve) prev.resolve(confirmed);
      return { ...prev, isOpen: false };
    });
  };

  const getIconForType = (type: ModalType) => {
    switch (type) {
      case 'success':
        return (
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-3.5 ring-8 ring-emerald-50/50 shadow-xs">
            <CheckCircle2 className="w-7 h-7" />
          </div>
        );
      case 'error':
      case 'danger':
        return (
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3.5 ring-8 ring-rose-50/50 shadow-xs">
            <AlertCircle className="w-7 h-7" />
          </div>
        );
      case 'warning':
        return (
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3.5 ring-8 ring-amber-50/50 shadow-xs">
            <AlertTriangle className="w-7 h-7" />
          </div>
        );
      default:
        return (
          <div className="w-14 h-14 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto mb-3.5 ring-8 ring-brand-50/50 shadow-xs">
            <Info className="w-7 h-7" />
          </div>
        );
    }
  };

  const getConfirmButtonClass = (type: ModalType) => {
    switch (type) {
      case 'danger':
      case 'error':
        return 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-500/20';
      case 'warning':
        return 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-500/20';
      case 'success':
        return 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/20';
      default:
        return 'bg-brand-600 hover:bg-brand-700 text-white shadow-brand-500/20';
    }
  };

  // Esc để đóng, giữ Tab trong hộp thoại, trả focus về chỗ cũ (cùng hành vi với components/ui Modal).
  const alertPanelRef = useRef<HTMLDivElement>(null);
  const alertButtonRef = useRef<HTMLButtonElement>(null);
  const confirmPanelRef = useRef<HTMLDivElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  useDialogA11y(alertState.isOpen, handleCloseAlert, alertPanelRef, alertButtonRef);
  useDialogA11y(confirmState.isOpen, () => handleConfirmAction(false), confirmPanelRef, confirmButtonRef);

  return (
    <ModalContext.Provider value={{ showAlert, showConfirm }}>
      {children}

      {/* 1. Alert Modal Popup */}
      {mounted &&
        alertState.isOpen &&
        createPortal(
          <div
            style={{ zIndex: 9999999 }}
            className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
            onMouseDown={(event) => event.target === event.currentTarget && handleCloseAlert()}
          >
            <div
              ref={alertPanelRef}
              className="bg-white rounded-3xl max-w-sm w-full p-6 sm:p-7 shadow-pop border border-slate-100 text-center animate-pop relative"
              role="dialog"
              aria-modal="true"
              aria-labelledby="app-alert-title"
            >
              <button
                onClick={handleCloseAlert}
                className="absolute top-4 right-4 p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>

              {getIconForType(alertState.type)}

              <h3 id="app-alert-title" className="text-lg font-bold text-slate-900 mb-1.5">{alertState.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 mb-6 leading-relaxed whitespace-pre-line">
                {alertState.message}
              </p>

              <button
                type="button"
                ref={alertButtonRef}
                onClick={handleCloseAlert}
                className={`w-full py-3 px-5 font-bold rounded-xl text-xs sm:text-sm shadow-md transition-ui cursor-pointer ${getConfirmButtonClass(
                  alertState.type
                )}`}
              >
                {alertState.buttonText}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* 2. Confirm Modal Popup */}
      {mounted &&
        confirmState.isOpen &&
        createPortal(
          <div
            style={{ zIndex: 9999999 }}
            className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in"
            onMouseDown={(event) => event.target === event.currentTarget && handleConfirmAction(false)}
          >
            <div
              ref={confirmPanelRef}
              className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-pop border border-slate-100 text-center animate-pop relative"
              role="dialog"
              aria-modal="true"
              aria-labelledby="app-confirm-title"
            >
              <button
                onClick={() => handleConfirmAction(false)}
                className="absolute top-4 right-4 p-1.5 text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors"
                aria-label="Hủy"
              >
                <X className="w-4 h-4" />
              </button>

              {getIconForType(confirmState.type)}

              <h3 id="app-confirm-title" className="text-lg font-bold text-slate-900 mb-1.5">{confirmState.title}</h3>
              <p className="text-xs sm:text-sm text-slate-600 mb-6 leading-relaxed whitespace-pre-line">
                {confirmState.message}
              </p>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleConfirmAction(false)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer"
                >
                  {confirmState.cancelText}
                </button>
                <button
                  type="button"
                  ref={confirmButtonRef}
                  onClick={() => handleConfirmAction(true)}
                  className={`flex-1 py-2.5 px-4 font-bold rounded-xl text-xs sm:text-sm shadow-md transition-ui cursor-pointer ${getConfirmButtonClass(
                    confirmState.type
                  )}`}
                >
                  {confirmState.confirmText}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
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
