'use client';

import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { StudentRow } from '../../lib/analytics-types';
import { attentionList, visibleFactors } from '../../lib/risk-format';
import { RiskBadge } from './AnalyticsParts';

/** "Cần chú ý": sinh viên nguy cơ cao trước, kèm 2 lý do chính và dự báo hoàn thành. */
export default function RiskAttentionPanel({ rows, flashing, onSelect, onShowAll }: {
  rows: StudentRow[];
  flashing: Set<string>;
  onSelect: (studentId: string) => void;
  onShowAll: () => void;
}) {
  const items = attentionList(rows);
  const total = rows.filter((row) => row.metrics?.risk_level === 'HIGH' || row.metrics?.risk_level === 'MEDIUM').length;
  const pending = rows.filter((row) => !row.metrics?.risk_level).length;

  if (items.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        Chưa có sinh viên cần chú ý.{pending > 0 && ` ${pending} sinh viên chưa đủ dữ liệu (học dưới 7 ngày) nên chưa được đánh giá.`}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
        {items.map((row) => {
          const m = row.metrics!;
          const reasons = visibleFactors(m.risk_factors).slice(0, 2);
          return (
            <li key={row.student.id}>
              <button
                type="button"
                onClick={() => onSelect(row.student.id)}
                className={`w-full text-left px-3 py-2.5 flex items-center gap-3 transition-colors duration-700 ${flashing.has(row.student.id) ? 'bg-brand-50' : 'hover:bg-slate-50'}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-slate-900">{row.student.full_name}</span>
                    <RiskBadge level={m.risk_level} factors={m.risk_factors} />
                    {m.projected_completion != null && <span className="text-[11px] text-slate-500">Dự kiến hoàn thành {Math.round(m.projected_completion)}%</span>}
                  </p>
                  {reasons.length > 0 && <p className="text-[11px] text-slate-600 mt-0.5 truncate">{reasons.map((r) => r.text).join(' · ')}</p>}
                </div>
                <span className="text-[11px] font-bold text-brand-700 inline-flex items-center gap-0.5 shrink-0">Xử lý <ChevronRight className="w-3.5 h-3.5" /></span>
              </button>
            </li>
          );
        })}
      </ul>
      {total > items.length && (
        <button type="button" onClick={onShowAll} className="text-[11px] font-bold text-brand-700 hover:underline">
          Xem tất cả {total} sinh viên cần chú ý trong bảng
        </button>
      )}
    </div>
  );
}
