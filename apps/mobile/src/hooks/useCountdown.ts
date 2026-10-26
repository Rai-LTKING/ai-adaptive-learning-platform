import { useCallback, useEffect, useState } from 'react';

/** Đếm ngược theo giây (gửi lại OTP, hạn mã...). */
export function useCountdown(initialSeconds: number) {
  const [remaining, setRemaining] = useState(initialSeconds);
  useEffect(() => {
    if (remaining <= 0) return undefined;
    const timer = setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  const restart = useCallback((seconds: number = initialSeconds) => setRemaining(seconds), [initialSeconds]);
  return { remaining, restart, done: remaining <= 0 };
}
