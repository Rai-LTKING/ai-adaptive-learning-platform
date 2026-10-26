import { createContext, useContext, type ReactNode } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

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
