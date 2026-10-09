'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { CHART } from './chart-theme';
import { EngagementBadge, ProgressMeter, RiskBadge, WarningTag } from './AnalyticsParts';
import {
  INACTIVE_DAYS_THRESHOLD, StudentFilter, StudentSortKey, filterStudentRows, formatMinutes, formatRelativeTime, sortStudentRows,
} from '../../lib/analytics-format';
import type { StudentRow } from '../../lib/analytics-types';

const FILTERS: Array<{ key: StudentFilter; label: string }> = [
  { key: 'all', label: 'Tất cả' },
  { key: 'online', label: 'Đang học' },
  { key: 'risk', label: 'Cần chú ý' },
  { key: 'risk_high', label: 'Nguy cơ cao' },
  { key: 'low', label: 'Engagement thấp' },
  { key: 'behind', label: 'Chậm tiến độ' },
  { key: 'inactive', label: `Không học ≥ ${INACTIVE_DAYS_THRESHOLD} ngày` },
];

export default function StudentMetricsTable({ rows, onlineIds, flashing, onSelect, filter, onFilterChange }: {
  rows: StudentRow[];
  onlineIds: Set<string>;
  flashing: Set<string>;
  onSelect: (studentId: string) => void;
  /** Bộ lọc do trang cha điều khiển (ví dụ mở từ thông báo cảnh báo nguy cơ). */
  filter: StudentFilter;
  onFilterChange: (filter: StudentFilter) => void;
}) {
  const setFilter = onFilterChange;
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ key: StudentSortKey; direction: 'asc' | 'desc' }>(
    filter === 'risk' || filter === 'risk_high' ? { key: 'risk', direction: 'desc' } : { key: 'engagement', direction: 'asc' },
  );

  const visible = useMemo(
    () => sortStudentRows(filterStudentRows(rows, filter, onlineIds, search), sort.key, sort.direction),
    [rows, filter, onlineIds, search, sort],
  );
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, filterStudentRows(rows, f.key, onlineIds).length])), [rows, onlineIds]);

  const header = (key: StudentSortKey, label: string, align = 'text-left') => (
    <th className={`py-3 px-3 ${align}`}>
      <button
        type="button"
        onClick={() => setSort((prev) => ({ key, direction: prev.key === key && prev.direction === 'desc' ? 'asc' : 'desc' }))}
        className="inline-flex items-center gap-1 hover:text-slate-900"
      >
        {label}
        {sort.key === key && (sort.direction === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
      </button>
    </th>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${filter === item.key ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
            >
              {item.label} <span className={filter === item.key ? 'text-slate-300' : 'text-slate-400'}>{counts[item.key]}</span>
            </button>
          ))}
        </div>
        <label className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên hoặc MSSV"
            className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs w-full lg:w-56 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </label>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-slate-600 font-bold text-[11px] border-b border-slate-200 whitespace-nowrap">
            <tr>
              {header('name', 'Sinh viên')}
              {header('risk', 'Nguy cơ')}
              {header('progress', 'Tiến độ')}
              {header('engagement', 'Engagement')}
              <th className="py-3 px-3 text-right">Học 14 ngày</th>
              <th className="py-3 px-3 text-center">Đúng hạn</th>
              {header('score', 'Điểm TB', 'text-right')}
              {header('last_active', 'Hoạt động gần nhất')}
              <th className="py-3 px-3">Lưu ý</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.length === 0 ? (
              <tr><td colSpan={9} className="py-10 text-center text-slate-400">Không có sinh viên phù hợp.</td></tr>
            ) : visible.map((row) => {
              const m = row.metrics;
              const online = onlineIds.has(row.student.id);
              const inactive = row.inactive_days === null || row.inactive_days >= INACTIVE_DAYS_THRESHOLD;
              return (
                <tr
                  key={row.student.id}
                  onClick={() => onSelect(row.student.id)}
                  className={`cursor-pointer transition-colors duration-700 ${flashing.has(row.student.id) ? 'bg-brand-50' : 'hover:bg-slate-50/70'}`}
                >
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2.5 min-w-[180px]">
                      <span className="relative shrink-0">
                        {row.student.avatar_url
                          ? <img src={row.student.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                          : <span className="w-8 h-8 rounded-full bg-slate-200 text-slate-600 font-black flex items-center justify-center">{row.student.full_name.charAt(0)}</span>}
                        {online && <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white" style={{ background: CHART.status.good }} title="Đang học" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-black text-slate-900 truncate">{row.student.full_name}</span>
                        <span className="block text-[11px] text-slate-500">{row.student.student_code ?? '—'}{online && ' · đang học'}</span>
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3"><RiskBadge level={m?.risk_level} factors={m?.risk_factors} compact /></td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <ProgressMeter value={row.progress_percentage} expected={m?.expected_progress} compact />
                      <span className="font-black text-slate-900 tabular-nums">{Math.round(row.progress_percentage)}%</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">{m ? <EngagementBadge level={m.engagement_level} score={m.engagement_score} /> : <span className="text-slate-400">—</span>}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 whitespace-nowrap">{m ? `${formatMinutes(m.active_minutes_14d)} · ${m.active_days_14d} ngày` : '—'}</td>
                  <td className="py-2.5 px-3 text-center tabular-nums text-slate-700">{m && m.due_count > 0 ? `${Math.round((m.on_time_rate ?? 0) * m.due_count)}/${m.due_count}` : '—'}</td>
                  <td className="py-2.5 px-3 text-right font-black text-slate-900 tabular-nums">{m?.avg_score ?? '—'}</td>
                  <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{online ? 'Đang học' : formatRelativeTime(m?.last_active_at)}</td>
                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap gap-1">
                      {row.behind_schedule && <WarningTag kind="behind" />}
                      {inactive && !online && <WarningTag kind="inactive" days={row.inactive_days} />}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
