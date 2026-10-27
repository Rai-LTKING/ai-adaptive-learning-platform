'use client';

import React from 'react';
import { cn } from './cn';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** Ẩn trên màn hẹp (thẻ chỉ giữ cột chính + cột `primary`). */
  hideOnMobile?: boolean;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

/**
 * Bảng gọn: ≥ md là bảng, màn hẹp thành danh sách thẻ (cột đầu là tiêu đề thẻ).
 * Hành động của dòng nên là 1 cột cuối chứa ActionMenu "⋯".
 */
export function DataTable<T>({ columns, rows, rowKey, onRowClick, empty, className, label }: { columns: Column<T>[]; rows: T[]; rowKey: (row: T) => string; onRowClick?: (row: T) => void; empty?: React.ReactNode; className?: string; label?: string }) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  const align = (value?: Column<T>['align']) => (value === 'right' ? 'text-right' : value === 'center' ? 'text-center' : 'text-left');
  return (
    <div className={cn('overflow-hidden rounded-card border border-slate-200 bg-white', className)}>
      <table className="hidden w-full text-sm md:table" aria-label={label}>
        <thead className="border-b border-slate-100 bg-slate-50/60">
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={cn('px-4 py-2.5 text-xs font-semibold text-slate-500', align(column.align), column.className)}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className={cn(onRowClick && 'cursor-pointer hover:bg-slate-50')}>
              {columns.map((column) => (
                <td key={column.key} className={cn('px-4 py-3 align-middle text-slate-700', align(column.align), column.className)}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-slate-100 md:hidden" aria-label={label}>
        {rows.map((row) => {
          const [first, ...rest] = columns;
          const visible = rest.filter((column) => !column.hideOnMobile);
          return (
            <li key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined} className={cn('flex flex-col gap-2 px-4 py-3', onRowClick && 'cursor-pointer active:bg-slate-50')}>
              <div>{first.cell(row)}</div>
              {visible.length ? <div className="flex flex-wrap items-center gap-2">{visible.map((column) => <React.Fragment key={column.key}>{column.cell(row)}</React.Fragment>)}</div> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
