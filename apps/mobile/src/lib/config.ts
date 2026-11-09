/**
 * Địa chỉ API Gateway (hoặc từng dịch vụ backend). Đặt trong apps/mobile/.env (xem .env.example).
 * Mặc định mọi kết nối HTTP REST, SSE và WebSocket (Socket.IO) đều đi qua API Gateway (cổng 8080).
 * Chế độ mock bật khi EXPO_PUBLIC_USE_MOCK=1, hoặc khi chạy dev (Expo Go) mà chưa cấu hình API — để duyệt UI
 * không cần backend. Bản build phát hành thiếu API thì KHÔNG tự sang dữ liệu giả (dễ tưởng là dữ liệu thật):
 * `configError` báo rõ để màn đăng nhập hiển thị.
 */
const env = process.env;

function trimSlash(value: string | undefined, fallback: string): string {
  return (value && value.trim() ? value.trim() : fallback).replace(/\/+$/, '');
}

/** Rút origin "http://host:port" từ URL bất kỳ để suy ra địa chỉ Gateway khi chỉ cấu hình 1 biến. */
export function gatewayOriginFrom(url: string | undefined, fallback = 'http://10.0.2.2:8080'): string {
  const raw = url?.trim();
  if (!raw) return fallback;
  const match = /^(https?:\/\/[^/]+)/i.exec(raw);
  return match ? match[1] : raw.replace(/\/+$/, '');
}

const gatewayUrl = trimSlash(
  env.EXPO_PUBLIC_GATEWAY_URL,
  gatewayOriginFrom(env.EXPO_PUBLIC_API_URL, 'http://10.0.2.2:8080'),
);

const hasBackendUrl = Boolean(env.EXPO_PUBLIC_GATEWAY_URL?.trim() || env.EXPO_PUBLIC_API_URL?.trim());

export const config = {
  gatewayUrl,
  apiUrl: trimSlash(env.EXPO_PUBLIC_API_URL, `${gatewayUrl}/api`),
  collabUrl: trimSlash(env.EXPO_PUBLIC_COLLAB_URL, gatewayUrl),
  analyticsUrl: trimSlash(env.EXPO_PUBLIC_ANALYTICS_URL, `${gatewayUrl}/api/analytics`),
  aiUrl: trimSlash(env.EXPO_PUBLIC_AI_URL, `${gatewayUrl}/api/ai`),
  useMock: env.EXPO_PUBLIC_USE_MOCK === '1' || (typeof __DEV__ !== 'undefined' && __DEV__ && !hasBackendUrl),
};

/** Lỗi cấu hình bản phát hành (thiếu EXPO_PUBLIC_GATEWAY_URL / EXPO_PUBLIC_API_URL và không bật mock). */
export const configError: string | null =
  !config.useMock && !hasBackendUrl
    ? 'Ứng dụng chưa được cấu hình địa chỉ máy chủ (EXPO_PUBLIC_GATEWAY_URL hoặc EXPO_PUBLIC_API_URL). Liên hệ quản trị viên.'
    : null;

/** Origin của collab-service (qua API Gateway) cho Socket.IO và REST (`/api/...`). */
export const collabApiUrl = `${config.collabUrl}/api`;
