import { NavigationContext } from 'expo-router/react-navigation';
import { useContext, useEffect, useState } from 'react';
import { useRealtimeState } from '@/components/collab/RealtimeBridge';
import { pollInterval } from '@/lib/query-policy';

/** Màn có đang hiển thị không (tab ẩn / màn bị đè vẫn còn mounted). Ngoài navigator (test, sheet) coi như đang hiển thị. */
export function useScreenFocused(): boolean {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => navigation?.isFocused() ?? true);
  useEffect(() => {
    if (!navigation) return undefined;
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);
  return focused;
}

/** `refetchInterval` cho polling dự phòng: tắt khi màn không hiển thị, và khi socket đang lo phần làm mới. */
export function usePollInterval(base: number, coveredByRealtime = false): number | false {
  const focused = useScreenFocused();
  const realtime = useRealtimeState();
  return pollInterval(base, { focused, realtimeOnline: realtime === 'online', coveredByRealtime });
}
