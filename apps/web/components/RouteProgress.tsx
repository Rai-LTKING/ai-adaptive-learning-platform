'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** Gọi trước `router.push(...)` để thanh tiến trình chạy ngay (link `<a>`/`<Link>` thì tự bắt). */
export function startRouteProgress() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('lms:navigate'));
}

/**
 * Thanh tiến trình mảnh ở mép trên: chạy ngay khi bấm link nội bộ (trước khi trang mới kịp tải/biên dịch),
 * hoàn tất khi đường dẫn đổi. Cho người dùng thấy cú bấm đã được nhận, kể cả khi trang mới cần vài trăm ms.
 */
export default function RouteProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');
  const stateRef = useRef(state);
  stateRef.current = state;

  // Đổi trang xong: chạy nốt tới 100% rồi ẩn.
  useEffect(() => {
    if (stateRef.current !== 'loading') return;
    setState('done');
    const timer = window.setTimeout(() => setState('idle'), 260);
    return () => window.clearTimeout(timer);
  }, [pathname, search]);

  useEffect(() => {
    let safety = 0;
    const start = () => {
      setState('loading');
      // Không treo mãi nếu điều hướng bị hủy (VD trang chặn rời đi).
      window.clearTimeout(safety);
      safety = window.setTimeout(() => setState((current) => (current === 'loading' ? 'idle' : current)), 10_000);
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a');
      if (!anchor || !anchor.href || anchor.hasAttribute('download')) return;
      if (anchor.target && anchor.target !== '_self') return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      start();
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('lms:navigate', start);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('lms:navigate', start);
      window.clearTimeout(safety);
    };
  }, []);

  if (state === 'idle') return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[10000] h-[3px]">
      <div
        className={`h-full bg-gradient-to-r from-brand-500 via-violet-500 to-amber-400 shadow-[0_0_8px_rgba(99,102,241,0.6)] ${
          state === 'loading' ? 'animate-route-progress' : 'w-full opacity-0 transition-opacity duration-200'
        }`}
      />
    </div>
  );
}
