/**
 * Địa chỉ API Gateway (hoặc từng dịch vụ backend). Đặt trong apps/mobile/.env (hoặc eas.json khi build APK).
 *
 * Lưu ý bắt buộc với Expo/Babel: PHẢI đọc trực tiếp `process.env.EXPO_PUBLIC_*` (không gán `const env = process.env`),
 * nếu không Babel sẽ bỏ qua bước inline biến môi trường khi build bản phát hành APK/IPA.
 */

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

const rawGatewayUrl = process.env.EXPO_PUBLIC_GATEWAY_URL;
const rawApiUrl = process.env.EXPO_PUBLIC_API_URL;
const rawCollabUrl = process.env.EXPO_PUBLIC_COLLAB_URL;
const rawAnalyticsUrl = process.env.EXPO_PUBLIC_ANALYTICS_URL;
const rawAiUrl = process.env.EXPO_PUBLIC_AI_URL;
const rawUseMock = process.env.EXPO_PUBLIC_USE_MOCK;
const rawWebUrl = process.env.EXPO_PUBLIC_WEB_URL;

const gatewayUrl = trimSlash(
  rawGatewayUrl,
  gatewayOriginFrom(rawApiUrl, 'http://10.0.2.2:8080'),
);

const hasBackendUrl = Boolean(rawGatewayUrl?.trim() || rawApiUrl?.trim());

export const config = {
  gatewayUrl,
  apiUrl: trimSlash(rawApiUrl, `${gatewayUrl}/api`),
  collabUrl: trimSlash(rawCollabUrl, gatewayUrl),
  analyticsUrl: trimSlash(rawAnalyticsUrl, `${gatewayUrl}/api/analytics`),
  aiUrl: trimSlash(rawAiUrl, `${gatewayUrl}/api/ai`),
  /** Origin https dùng làm Referer khi nhúng YouTube trong WebView (YouTube từ chối origin giả "youtube.com": lỗi 152/153). */
  embedOrigin: trimSlash(rawWebUrl, gatewayUrl),
  useMock: rawUseMock === '1' || (typeof __DEV__ !== 'undefined' && __DEV__ && !hasBackendUrl),
};

/** Lỗi cấu hình bản phát hành (thiếu EXPO_PUBLIC_GATEWAY_URL / EXPO_PUBLIC_API_URL và không bật mock). */
export const configError: string | null =
  !config.useMock && !hasBackendUrl
    ? 'Ứng dụng chưa được cấu hình địa chỉ máy chủ (EXPO_PUBLIC_GATEWAY_URL hoặc EXPO_PUBLIC_API_URL). Liên hệ quản trị viên.'
    : null;

/** Origin của collab-service (qua API Gateway) cho Socket.IO và REST (`/api/...`). */
export const collabApiUrl = `${config.collabUrl}/api`;
