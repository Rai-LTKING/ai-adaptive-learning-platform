import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, type Palette } from '@/theme/tokens';
import { gaugeArc, linePath, polarPoint, radarPolygon } from './geometry';

export interface RadarDatum {
  label: string;
  /** 0..1 */
  value: number;
}

/** Radar mức thành thạo theo chủ đề. */
export function RadarChart({ data, size = 260 }: { data: RadarDatum[]; size?: number }) {
  const { colors } = useTheme();
  const center = size / 2;
  const radius = size / 2 - 44;
  const n = Math.max(3, data.length);
  const padded = data.length >= 3 ? data : [...data, ...Array.from({ length: 3 - data.length }, () => ({ label: '', value: 0 }))];
  const summary = data.map((d) => `${d.label} ${Math.round(d.value * 100)}%`).join(', ');

  return (
    <View accessibilityLabel={`Biểu đồ mức thành thạo: ${summary}`} accessibilityRole="image" className="items-center">
      <Svg width={size} height={size}>
        {[0.25, 0.5, 0.75, 1].map((ring) => (
          <Polygon key={ring} points={radarPolygon(Array(n).fill(ring), radius, center)} fill="none" stroke={colors.border} strokeWidth={1} />
        ))}
        {padded.map((_, index) => {
          const p = polarPoint(index, n, radius, center);
          return <Line key={index} x1={center} y1={center} x2={p.x} y2={p.y} stroke={colors.border} strokeWidth={1} />;
        })}
        <Polygon points={radarPolygon(padded.map((d) => d.value), radius, center)} fill={colors.primary} fillOpacity={0.2} stroke={colors.primary} strokeWidth={2} />
        {padded.map((d, index) => {
          const p = polarPoint(index, n, radius * Math.max(0, Math.min(1, d.value)), center);
          return <Circle key={`dot-${index}`} cx={p.x} cy={p.y} r={3.5} fill={colors.primary} />;
        })}
        {padded.map((d, index) => {
          const p = polarPoint(index, n, radius + 22, center);
          const label = d.label.length > 14 ? `${d.label.slice(0, 13)}…` : d.label;
          return (
            <SvgText key={`label-${index}`} x={p.x} y={p.y} fill={colors.fg2} fontSize={11} fontFamily={fonts.semibold} textAnchor="middle" alignmentBaseline="middle">
              {label}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
}

/** Biểu đồ đường nhỏ (VD: phút học 14 ngày). */
export function LineChart({ values, labels, height = 120, tone = 'primary', unit = '' }: { values: number[]; labels?: string[]; height?: number; tone?: keyof Palette; unit?: string }) {
  const { colors } = useTheme();
  const width = 300;
  const max = Math.max(1, ...values);
  const path = linePath(values, width, height - 8, max);
  const total = values.reduce((sum, v) => sum + v, 0);
  return (
    <View accessibilityRole="image" accessibilityLabel={`Biểu đồ ${values.length} ngày, tổng ${Math.round(total)}${unit}, cao nhất ${Math.round(max)}${unit}`}>
      <Svg width="100%" height={height} viewBox={`0 -4 ${width} ${height}`} preserveAspectRatio="none">
        {[0.5, 1].map((g) => (
          <Line key={g} x1={0} x2={width} y1={(height - 8) * (1 - g)} y2={(height - 8) * (1 - g)} stroke={colors.border} strokeDasharray="4 4" />
        ))}
        <Path d={`${path} L${width} ${height - 8} L0 ${height - 8} Z`} fill={colors[tone]} fillOpacity={0.12} />
        <Path d={path} stroke={colors[tone]} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
      {labels && labels.length > 1 ? (
        <View className="mt-1 flex-row justify-between">
          <AppText variant="caption" tone="muted">
            {labels[0]}
          </AppText>
          <AppText variant="caption" tone="muted">
            {labels[labels.length - 1]}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  tone?: keyof Palette;
}

/** Biểu đồ cột ngang có nhãn (dễ đọc trên điện thoại hơn cột dọc). */
export function BarChart({ data, unit = '', max }: { data: BarDatum[]; unit?: string; max?: number }) {
  const { colors } = useTheme();
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <View className="gap-3">
      {data.map((d) => (
        <View key={d.label} accessibilityLabel={`${d.label}: ${d.value}${unit}`} className="gap-1">
          <View className="flex-row justify-between">
            <AppText variant="caption" tone="fg2" numberOfLines={1} className="flex-1">
              {d.label}
            </AppText>
            <AppText variant="caption" tone="fg">
              {d.value.toLocaleString('vi-VN')}
              {unit}
            </AppText>
          </View>
          <Svg width="100%" height={10}>
            <Rect x={0} y={0} width="100%" height={10} rx={5} fill={colors.border} />
            <Rect x={0} y={0} width={`${Math.max(2, (d.value / top) * 100)}%`} height={10} rx={5} fill={colors[d.tone ?? 'primary']} />
          </Svg>
        </View>
      ))}
    </View>
  );
}

/** Đồng hồ đo 0–100 (Engagement score). */
export function Gauge({ value, label, size = 200 }: { value: number; label: string; size?: number }) {
  const { colors } = useTheme();
  const radius = size / 2 - 14;
  const cx = size / 2;
  const cy = size / 2;
  const tone = value >= 70 ? colors.success : value >= 40 ? colors.warning : colors.danger;
  return (
    <View accessibilityRole="image" accessibilityLabel={`${label}: ${Math.round(value)} trên 100`} className="items-center">
      <Svg width={size} height={size / 2 + 12}>
        <G>
          <Path d={gaugeArc(100, radius, cx, cy)} stroke={colors.border} strokeWidth={14} fill="none" strokeLinecap="round" />
          <Path d={gaugeArc(value, radius, cx, cy)} stroke={tone} strokeWidth={14} fill="none" strokeLinecap="round" />
        </G>
      </Svg>
      <View className="-mt-14 items-center">
        <AppText variant="display">{Math.round(value)}</AppText>
        <AppText variant="caption" tone="muted">
          {label}
        </AppText>
      </View>
    </View>
  );
}
