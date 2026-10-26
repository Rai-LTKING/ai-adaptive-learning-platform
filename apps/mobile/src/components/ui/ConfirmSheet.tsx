import { useEffect, useState } from 'react';
import { BottomSheet } from './BottomSheet';
import { AppButton } from './AppButton';
import { AppInput } from './AppInput';
import { AppText } from './AppText';

export interface ConfirmSheetProps {
  visible: boolean;
  title: string;
  message?: string;
  /** Động từ cụ thể, VD: "Nộp bài", "Khóa tài khoản". */
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  /** Hành động phá hủy: bắt người dùng gõ lại tên để xác nhận. */
  typeToConfirm?: string;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmSheet({ visible, title, message, confirmLabel, cancelLabel = 'Để sau', tone = 'primary', loading, typeToConfirm, children, onConfirm, onCancel }: ConfirmSheetProps) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (!visible) setTyped('');
  }, [visible]);
  const blocked = typeToConfirm !== undefined && typed.trim() !== typeToConfirm.trim();

  return (
    <BottomSheet
      visible={visible}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <AppButton label={confirmLabel} variant={tone === 'danger' ? 'danger' : 'primary'} size="lg" fullWidth loading={loading} disabled={blocked} onPress={onConfirm} />
          <AppButton label={cancelLabel} variant="ghost" fullWidth onPress={onCancel} />
        </>
      }
    >
      {message ? (
        <AppText variant="body" tone="fg2">
          {message}
        </AppText>
      ) : null}
      {children}
      {typeToConfirm !== undefined ? (
        <AppInput label={`Gõ "${typeToConfirm}" để xác nhận`} value={typed} onChangeText={setTyped} autoCapitalize="none" autoCorrect={false} />
      ) : null}
    </BottomSheet>
  );
}
