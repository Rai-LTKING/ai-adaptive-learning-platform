'use client';

import React from 'react';
import { usePathname } from 'next/navigation';

export default function Footer() {
  const pathname = usePathname();

  // Hide footer on full-height application pages: /messages and /workspaces/[id]
  if (pathname?.startsWith('/messages') || (pathname?.startsWith('/workspaces/') && pathname !== '/workspaces')) {
    return null;
  }

  return (
    <footer className="border-t border-slate-200 bg-white py-8 text-center text-xs text-slate-500 flex-shrink-0">
      <div className="max-w-7xl mx-auto px-4">
        <p className="font-semibold text-slate-700">Smart LMS • AI-Driven Adaptive Learning Platform</p>
        <p className="mt-1">Nền tảng học tập thích ứng thông minh ứng dụng Trí tuệ Nhân tạo & Learning Analytics. Bản quyền © 2026.</p>
      </div>
    </footer>
  );
}
