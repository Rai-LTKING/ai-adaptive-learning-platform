/** Hình học thuần cho biểu đồ SVG (tách riêng để test). */

export interface Point {
  x: number;
  y: number;
}

/** Đỉnh thứ i của đa giác đều bán kính r, bắt đầu từ hướng 12 giờ. */
export function polarPoint(index: number, count: number, radius: number, center: number): Point {
  const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
  return { x: center + radius * Math.cos(angle), y: center + radius * Math.sin(angle) };
}

/** Chuỗi điểm cho radar: giá trị 0..1 theo từng trục. */
export function radarPolygon(values: number[], radius: number, center: number): string {
  return values
    .map((value, index) => {
      const p = polarPoint(index, values.length, radius * Math.max(0, Math.min(1, value)), center);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');
}

/** Đường gấp khúc cho biểu đồ đường; trục y đảo (SVG). */
export function linePath(values: number[], width: number, height: number, max?: number): string {
  if (values.length === 0) return '';
  const top = max ?? Math.max(1, ...values);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values
    .map((value, index) => {
      const x = index * step;
      const y = height - (Math.max(0, value) / top) * height;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

/** Cung tròn cho đồng hồ đo 0..100 (nửa vòng 180°). */
export function gaugeArc(percent: number, radius: number, cx: number, cy: number): string {
  const clamped = Math.max(0, Math.min(100, percent));
  const end = Math.PI * (1 - clamped / 100);
  const startX = cx - radius;
  const endX = cx + radius * Math.cos(end);
  const endY = cy - radius * Math.sin(end);
  return `M${startX.toFixed(1)} ${cy.toFixed(1)} A${radius} ${radius} 0 0 1 ${endX.toFixed(1)} ${endY.toFixed(1)}`;
}
