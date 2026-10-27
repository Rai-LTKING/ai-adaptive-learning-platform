import { Timer } from 'lucide-react-native';
import { memo, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/ui';
import { formatRemaining, remainingSeconds } from '@/lib/quiz-answer';
import { useTheme } from '@/theme/ThemeProvider';

export const LOW_TIME_SECONDS = 120;

/**
 * Đồng hồ làm bài tự giữ nhịp 1 giây: chỉ ô đồng hồ render lại mỗi giây, không phải cả màn câu hỏi
 * (trước đây cả dải câu, ô nhập tự luận… render lại mỗi giây gây giật khi gõ). Báo ra ngoài đúng hai lần:
 * khi còn 2 phút và khi hết giờ.
 */
export const QuizTimer = memo(function QuizTimer({ startedAt, timeLimit, onLowTime, onExpire }: { startedAt: string; timeLimit: number | null | undefined; onLowTime: () => void; onExpire: () => void }) {
  const { colors } = useTheme();
  const [now, setNow] = useState(Date.now());
  const callbacks = useRef({ onLowTime, onExpire });
  callbacks.current = { onLowTime, onExpire };
  const fired = useRef({ low: false, expired: false });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const remaining = remainingSeconds(startedAt, timeLimit ?? 0, now);
  useEffect(() => {
    if (remaining === null) return;
    if (remaining <= LOW_TIME_SECONDS && remaining > 0 && !fired.current.low) {
      fired.current.low = true;
      callbacks.current.onLowTime();
    }
    if (remaining === 0 && !fired.current.expired) {
      fired.current.expired = true;
      callbacks.current.onExpire();
    }
  }, [remaining]);

  if (remaining === null) return null;
  const lowTime = remaining <= LOW_TIME_SECONDS;
  return (
    <View
      accessibilityRole="timer"
      accessibilityLabel={`Còn ${formatRemaining(remaining)}`}
      accessibilityLiveRegion={lowTime ? 'assertive' : 'none'}
      className={`mr-2 flex-row items-center gap-1.5 rounded-xl px-3 py-2 ${lowTime ? 'bg-danger' : 'bg-primary-soft'}`}
    >
      <Timer size={16} color={lowTime ? '#FFFFFF' : colors.primary} />
      <AppText variant="bodyStrong" tone={lowTime ? 'white' : 'primary'} style={{ fontVariant: ['tabular-nums'] }}>
        {formatRemaining(remaining)}
      </AppText>
    </View>
  );
});
