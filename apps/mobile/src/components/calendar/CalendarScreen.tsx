import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { CalendarX2, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgendaRow, EVENT_META, eventHref } from '@/components/calendar/AgendaRow';
import { NotificationBell } from '@/components/shell/NotificationBell';
import { AppText, EmptyState, ErrorState, Header, IconButton, OfflineBanner, SegmentedControl, Skeleton, SkeletonList } from '@/components/ui';
import { errorMessage } from '@/lib/api/errors';
import { WEEKDAY_HEADERS, agendaSections, dayKey, groupEventsByDay, monthGrid, monthTitle, shiftMonth } from '@/lib/calendar-grid';
import { formatDate, isSameDay, weekdayShort } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { calendarService } from '@/services/engagement';
import { useTheme } from '@/theme/ThemeProvider';
import type { CalendarEvent } from '@/types/domain';

type Mode = 'month' | 'agenda';

function dayLabel(date: Date, today: Date): string {
  if (isSameDay(date, today)) return `Hôm nay · ${formatDate(date)}`;
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (isSameDay(date, tomorrow)) return `Ngày mai · ${formatDate(date)}`;
  return `${weekdayShort(date)} · ${formatDate(date)}`;
}

/** Lịch học dùng chung: tháng (chấm màu theo loại) + lịch trình. `right` cho phép vai trò thêm nút (VD giảng viên tạo buổi học). */
export function CalendarScreen({ right, footer, back }: { right?: ReactNode; footer?: ReactNode; back?: boolean }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const today = useMemo(() => new Date(), []);
  const [mode, setMode] = useState<Mode>('month');
  const [cursor, setCursor] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [selected, setSelected] = useState(dayKey(today));

  const query = useQuery({ queryKey: qk.calendar(cursor.month + 1, cursor.year), queryFn: () => calendarService.events(cursor.month + 1, cursor.year) });
  const byDay = useMemo(() => groupEventsByDay(query.data ?? []), [query.data]);
  const grid = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const agenda = useMemo(() => agendaSections(query.data ?? [], today), [query.data, today]);
  const selectedEvents = byDay.get(selected) ?? [];
  const selectedDate = grid.flat().find((cell) => cell.key === selected)?.date ?? today;

  const move = (delta: number) => {
    const next = shiftMonth(cursor.year, cursor.month, delta);
    setCursor(next);
    const isCurrent = next.year === today.getFullYear() && next.month === today.getMonth();
    setSelected(dayKey(isCurrent ? today : new Date(next.year, next.month, 1)));
  };

  const open = (event: CalendarEvent) => router.push(eventHref(event) as never);

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <Header
        title={back ? 'Lịch dạy' : 'Lịch'}
        large={!back}
        back={back}
        right={
          <>
            {right}
            <NotificationBell />
          </>
        }
      />
      <OfflineBanner />
      <View className="px-4 pb-3">
        <SegmentedControl<Mode>
          segments={[
            { value: 'month', label: 'Tháng' },
            { value: 'agenda', label: 'Lịch trình' },
          ]}
          value={mode}
          onChange={setMode}
        />
      </View>
      <ScrollView className="flex-1" contentContainerClassName="pb-24 gap-4" refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={colors.primary} />}>
        {mode === 'month' ? (
          <>
            <View className="mx-4 rounded-card border border-border bg-surface p-3">
              <View className="flex-row items-center">
                <IconButton icon={ChevronLeft} label="Tháng trước" onPress={() => move(-1)} />
                <AppText variant="h2" align="center" className="flex-1" accessibilityRole="header" accessibilityLiveRegion="polite">
                  {monthTitle(cursor.year, cursor.month)}
                </AppText>
                <IconButton icon={ChevronRight} label="Tháng sau" onPress={() => move(1)} />
              </View>
              <View className="mt-1 flex-row">
                {WEEKDAY_HEADERS.map((d) => (
                  <AppText key={d} variant="caption" tone="muted" align="center" className="flex-1">
                    {d}
                  </AppText>
                ))}
              </View>
              {grid.map((row) => (
                <View key={row[0].key} className="flex-row">
                  {row.map((cell) => {
                    const events = byDay.get(cell.key) ?? [];
                    const isSelected = cell.key === selected;
                    const isToday = isSameDay(cell.date, today);
                    const types = [...new Set(events.map((e) => e.event_type))].slice(0, 3);
                    return (
                      <Pressable
                        key={cell.key}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${formatDate(cell.date)}${events.length ? `, ${events.length} sự kiện` : ''}`}
                        onPress={() => setSelected(cell.key)}
                        className={`flex-1 items-center rounded-md py-1.5 ${isSelected ? 'bg-primary' : ''}`}
                        style={{ minHeight: 48 }}
                      >
                        <AppText variant={isToday ? 'bodyStrong' : 'body'} tone={isSelected ? 'onPrimary' : isToday ? 'primary' : cell.inMonth ? 'fg' : 'muted'} style={{ opacity: cell.inMonth ? 1 : 0.45 }}>
                          {cell.date.getDate()}
                        </AppText>
                        <View className="mt-1 h-1.5 flex-row gap-0.5">
                          {types.map((type) => (
                            <View key={type} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: isSelected ? colors.onPrimary : colors[EVENT_META[type].tone] }} />
                          ))}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              <View className="mt-2 flex-row flex-wrap gap-x-3 gap-y-1 border-t border-border pt-2">
                {Object.values(EVENT_META).map((meta) => (
                  <View key={meta.label} className="flex-row items-center gap-1">
                    <View className="h-2 w-2 rounded-full" style={{ backgroundColor: colors[meta.tone] }} />
                    <AppText variant="caption" tone="muted">
                      {meta.label}
                    </AppText>
                  </View>
                ))}
              </View>
            </View>

            <View className="gap-2 px-4">
              <AppText variant="h2" accessibilityRole="header">
                {dayLabel(selectedDate, today)}
              </AppText>
              {query.isPending ? (
                <Skeleton height={72} radius={16} />
              ) : query.isError && !query.data ? (
                <ErrorState compact message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />
              ) : selectedEvents.length === 0 ? (
                <EmptyState compact icon={CalendarX2} title="Không có lịch trong ngày" body="Chọn ngày có chấm màu để xem hạn nộp, bài kiểm tra và buổi học." />
              ) : (
                selectedEvents.map((event) => <AgendaRow key={event.id} event={event} onPress={() => open(event)} />)
              )}
            </View>
          </>
        ) : query.isPending ? (
          <View className="px-4">
            <SkeletonList count={5} withMedia={false} />
          </View>
        ) : query.isError && !query.data ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} retrying={query.isRefetching} />
        ) : agenda.length === 0 ? (
          <EmptyState icon={CalendarX2} title="Chưa có lịch sắp tới" body="Hạn nộp bài, bài kiểm tra và buổi học trực tuyến của bạn sẽ hiện ở đây." />
        ) : (
          agenda.map((section) => (
            <View key={section.key} className="gap-2 px-4">
              <AppText variant="label" tone="muted">
                {dayLabel(section.date, today).toUpperCase()}
              </AppText>
              {section.items.map((event) => (
                <AgendaRow key={event.id} event={event} onPress={() => open(event)} />
              ))}
            </View>
          ))
        )}
      </ScrollView>
      {footer}
    </View>
  );
}
