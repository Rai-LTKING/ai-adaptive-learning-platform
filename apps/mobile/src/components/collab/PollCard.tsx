import { CheckCircle2, Circle, Plus, Square, SquareCheck, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { AppButton, AppCard, AppInput, AppText, Badge, BottomSheet } from '@/components/ui';
import { pollStats } from '@/lib/chat';
import { relativeTime } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import type { Poll } from '@/types/collab';

/** Thẻ bình chọn: chạm phương án để bỏ phiếu/rút phiếu, thanh % cập nhật realtime. */
export function PollCard({ poll, myId, onVote, voting }: { poll: Poll; myId: string; onVote: (optionId: string) => void; voting?: boolean }) {
  const { colors } = useTheme();
  const stats = pollStats(poll, myId);
  const closed = !!poll.is_closed || (!!poll.expires_at && new Date(poll.expires_at).getTime() < Date.now());
  return (
    <AppCard className="gap-3">
      <View className="gap-1">
        <AppText variant="bodyStrong">{poll.question}</AppText>
        <View className="flex-row flex-wrap items-center gap-2">
          <Badge label={poll.is_multiple_choice ? 'Chọn nhiều' : 'Chọn một'} />
          {closed ? <Badge label="Đã đóng" tone="danger" /> : null}
          <AppText variant="caption" tone="muted">
            {stats.voters} người đã bình chọn · {poll.creator?.full_name ?? ''} · {relativeTime(poll.created_at)}
          </AppText>
        </View>
      </View>
      {stats.options.map((option) => {
        const Icon = poll.is_multiple_choice ? (option.mine ? SquareCheck : Square) : option.mine ? CheckCircle2 : Circle;
        return (
          <Pressable
            key={option.id}
            accessibilityRole={poll.is_multiple_choice ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: option.mine, disabled: closed || voting }}
            accessibilityLabel={`${option.text}, ${option.count} phiếu, ${option.percent}%`}
            disabled={closed || voting}
            onPress={() => onVote(option.id)}
            className={`overflow-hidden rounded-md border ${option.mine ? 'border-primary' : 'border-border'}`}
            style={{ minHeight: 48 }}
          >
            <View className="absolute bottom-0 left-0 top-0 bg-primary-soft" style={{ width: `${option.percent}%` }} />
            <View className="flex-row items-center gap-2 px-3 py-3">
              <Icon size={18} color={option.mine ? colors.primary : colors.muted} />
              <AppText variant="body" className="flex-1">
                {option.text}
              </AppText>
              <AppText variant="bodyStrong" tone={option.mine ? 'primary' : 'fg2'}>
                {option.percent}%
              </AppText>
            </View>
          </Pressable>
        );
      })}
    </AppCard>
  );
}

/** Tạo bình chọn: câu hỏi + 2–6 phương án, tùy chọn chọn nhiều. */
export function CreatePollSheet({ visible, onClose, onCreate, creating }: { visible: boolean; onClose: () => void; onCreate: (input: { question: string; options: string[]; is_multiple_choice: boolean }) => void; creating?: boolean }) {
  const { colors } = useTheme();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [multiple, setMultiple] = useState(false);
  const [touched, setTouched] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const valid = question.trim().length > 0 && filled.length >= 2 && new Set(filled).size === filled.length;

  const reset = () => {
    setQuestion('');
    setOptions(['', '']);
    setMultiple(false);
    setTouched(false);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Tạo bình chọn"
      footer={
        <AppButton
          label="Đăng bình chọn"
          fullWidth
          size="lg"
          loading={creating}
          onPress={() => {
            setTouched(true);
            if (!valid) return;
            onCreate({ question: question.trim(), options: filled, is_multiple_choice: multiple });
            reset();
          }}
        />
      }
    >
      <View className="gap-3 pb-2">
        <AppInput label="Câu hỏi" placeholder="VD: Họp nhóm vào lúc nào?" value={question} onChangeText={setQuestion} error={touched && !question.trim() ? 'Nhập câu hỏi bình chọn' : null} maxLength={255} />
        {options.map((option, index) => (
          <AppInput
            key={index}
            label={`Phương án ${index + 1}`}
            value={option}
            onChangeText={(value) => setOptions((list) => list.map((o, i) => (i === index ? value : o)))}
            maxLength={255}
            right={
              options.length > 2 ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Xóa phương án ${index + 1}`} onPress={() => setOptions((list) => list.filter((_, i) => i !== index))} className="h-10 w-10 items-center justify-center">
                  <X size={16} color={colors.muted} />
                </Pressable>
              ) : undefined
            }
          />
        ))}
        {touched && filled.length < 2 ? (
          <AppText variant="caption" tone="danger">
            Cần ít nhất 2 phương án khác nhau.
          </AppText>
        ) : touched && new Set(filled).size !== filled.length ? (
          <AppText variant="caption" tone="danger">
            Các phương án không được trùng nhau.
          </AppText>
        ) : null}
        {options.length < 6 ? <AppButton label="Thêm phương án" icon={Plus} variant="ghost" size="sm" onPress={() => setOptions((list) => [...list, ''])} /> : null}
        <View className="flex-row items-center gap-3">
          <AppText variant="body" className="flex-1">
            Cho phép chọn nhiều phương án
          </AppText>
          <Switch value={multiple} onValueChange={setMultiple} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel="Cho phép chọn nhiều phương án" />
        </View>
      </View>
    </BottomSheet>
  );
}
