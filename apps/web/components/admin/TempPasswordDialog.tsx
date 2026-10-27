'use client';

import React, { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { Button, Modal } from '../ui';

export interface IssuedPassword {
  student_code: string | null;
  full_name: string;
  temporaryPassword: string;
}

export function tempPasswordCsv(rows: IssuedPassword[]): string {
  const escape = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  return ['MSSV,Họ tên,Mật khẩu tạm', ...rows.map((row) => [row.student_code ?? '', row.full_name, row.temporaryPassword].map(escape).join(','))].join('\n');
}

function downloadCsv(rows: IssuedPassword[]) {
  // BOM để Excel đọc đúng tiếng Việt.
  const blob = new Blob(['﻿' + tempPasswordCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = href;
  link.download = `mat-khau-tam-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Mật khẩu tạm vừa cấp (tạo, import, đặt lại). Chỉ hiện một lần: đóng là không xem lại được. */
export function TempPasswordDialog({ rows, onClose }: { rows: IssuedPassword[] | null; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((current) => (current === key ? null : current)), 1500);
    } catch {
      setCopied(null);
    }
  };
  const list = rows ?? [];
  return (
    <Modal
      open={list.length > 0}
      onClose={onClose}
      dismissable={false}
      title="Mật khẩu tạm"
      description="Chỉ hiện một lần. Sinh viên đổi mật khẩu khi đăng nhập."
      size={list.length > 1 ? 'lg' : 'sm'}
      footer={
        <>
          {list.length > 1 ? (
            <Button variant="secondary" icon={Download} onClick={() => downloadCsv(list)}>
              Tải CSV
            </Button>
          ) : null}
          <Button onClick={onClose}>Xong</Button>
        </>
      }
    >
      <ul className="divide-y divide-slate-100">
        {list.map((row) => {
          const key = row.student_code ?? row.full_name;
          return (
            <li key={key} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{row.full_name}</p>
                {row.student_code ? <p className="text-xs text-slate-500">MSSV {row.student_code}</p> : null}
              </div>
              <code className="rounded-control bg-slate-100 px-2.5 py-1 font-mono text-sm font-bold tracking-wide text-slate-900">{row.temporaryPassword}</code>
              <Button variant="ghost" size="sm" icon={copied === key ? Check : Copy} onClick={() => copy(key, row.temporaryPassword)} aria-label={`Sao chép mật khẩu của ${row.full_name}`}>
                {copied === key ? 'Đã chép' : 'Chép'}
              </Button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
