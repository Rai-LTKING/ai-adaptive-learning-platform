import { createContext, useContext, useMemo, type ReactNode } from 'react';
import Animated, { Keyframe, useReducedMotion } from 'react-native-reanimated';

const StillContext = createContext(false);

/**
 * Vùng "đứng yên": mọi thành phần bên trong bỏ hiệu ứng (nhún khi chạm, thanh tiến độ chạy, sheet trượt…).
 * Dùng cho màn làm bài kiểm tra để thao tác chính xác, không bị phân tâm.
 */
export function StillMotion({ children }: { children: ReactNode }) {
  return <StillContext.Provider value>{children}</StillContext.Provider>;
}

/** true khi người dùng bật Giảm chuyển động hoặc đang ở trong vùng StillMotion. */
export function useMotionOff(): boolean {
  const reduceMotion = useReducedMotion();
  const still = useContext(StillContext);
  return reduceMotion || still;
}

/**
 * Khối trên màn tổng quan hiện dần: mờ → rõ và dịch lên 8px trong 220ms, lệch nhau 40ms theo `index` (tối đa 5 khối).
 * Tắt hẳn khi bật Giảm chuyển động hoặc trong StillMotion.
 */
export function Enter({ index = 0, children }: { index?: number; children: ReactNode }) {
  const off = useMotionOff();
  const entering = useMemo(
    () =>
      new Keyframe({ 0: { opacity: 0, transform: [{ translateY: 8 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }] } })
        .duration(220)
        .delay(Math.min(index, 4) * 40),
    [index],
  );
  if (off) return <>{children}</>;
  return <Animated.View entering={entering}>{children}</Animated.View>;
}
