/**
 * Bong bóng thông báo nổi trong app (kiểu Messenger / Zalo): tin nhắn mới ở cuộc trò chuyện khác và thông báo quan
 * trọng (sắp hết hạn nộp bài, lịch học…). Phần này chỉ quyết định hiện gì; giao diện ở components/notify/HeadsUp.
 */
import { resolveDeepLink } from '@/lib/deep-link';
import type { Role } from '@/types/auth';
import type { ChatMessage, Conversation } from '@/types/collab';
import type { AppNotification, NotificationType } from '@/types/domain';

export interface HeadsUpItem {
  /** Khóa gộp: cùng một nơi đến (vd. cùng cuộc trò chuyện) chỉ giữ bong bóng mới nhất. */
  key: string;
  kind: 'message' | 'notification';
  title: string;
  body: string;
  href: string | null;
  avatarName?: string;
  avatarUri?: string | null;
  /** Nhắc hạn, lịch học: hiện lâu hơn và tô màu cảnh báo. */
  urgent: boolean;
  notificationId?: string;
}

export const URGENT_TYPES: NotificationType[] = ['ASSIGNMENT_DUE', 'REMINDER', 'CLASS_SESSION_REMINDER'];
/** Đã có banner riêng (mời họp) nên không hiện thêm bong bóng. */
const SKIPPED_TYPES: NotificationType[] = ['MEETING_STARTED'];
export const HEADS_UP_MS = 5_000;
export const HEADS_UP_URGENT_MS = 9_000;
export const HEADS_UP_QUEUE_LIMIT = 3;

export function messagePreview(msg: Pick<ChatMessage, 'type' | 'message' | 'file_name'>): string {
  switch (msg.type) {
    case 'IMAGE':
      return 'Đã gửi một ảnh';
    case 'AUDIO':
      return 'Đã gửi một tin nhắn thoại';
    case 'FILE':
      return msg.file_name ? `Đã gửi tệp ${msg.file_name}` : 'Đã gửi một tệp';
    case 'POLL':
      return 'Đã tạo một bình chọn';
    default:
      return (msg.message ?? '').replace(/\s+/g, ' ').trim() || 'Tin nhắn mới';
  }
}

/** Tin nhắn mới → bong bóng, hoặc null nếu là tin của mình, đang mở đúng cuộc trò chuyện đó, hay đã tắt thông báo. */
export function messageHeadsUp(
  msg: ChatMessage,
  ctx: { meId: string | undefined; pathname: string; conversations: Conversation[] | undefined },
): HeadsUpItem | null {
  if (!msg.conversation_id || msg.user_id === ctx.meId || msg.is_deleted || msg.type === 'SYSTEM') return null;
  const href = `/chat/${msg.conversation_id}`;
  if (ctx.pathname === href) return null;
  const conversation = ctx.conversations?.find((c) => c.id === msg.conversation_id);
  if (conversation?.is_muted) return null;
  const sender = msg.user?.full_name ?? conversation?.otherUser?.full_name ?? 'Tin nhắn mới';
  const preview = messagePreview(msg);
  if (conversation?.type === 'GROUP') {
    const name = conversation.title ?? conversation.workspace?.name ?? 'Nhóm chat';
    return { key: href, kind: 'message', title: name, body: `${sender}: ${preview}`, href, avatarName: name, avatarUri: conversation.avatar_url ?? conversation.workspace?.avatar_url, urgent: false };
  }
  return { key: href, kind: 'message', title: sender, body: preview, href, avatarName: sender, avatarUri: msg.user?.avatar_url, urgent: false };
}

/** Thông báo mới (chuông) → bong bóng; không hiện khi đang ở trang Thông báo. */
export function notificationHeadsUp(n: AppNotification, ctx: { pathname: string; role?: Role | null }): HeadsUpItem | null {
  if (SKIPPED_TYPES.includes(n.type) || ctx.pathname === '/notifications') return null;
  const target = resolveDeepLink(n.link_url, ctx.role);
  const href = target?.kind === 'route' ? target.href : null;
  if (href && href === ctx.pathname) return null;
  return { key: href ?? `notification:${n.id}`, kind: 'notification', title: n.title, body: n.message, href, urgent: URGENT_TYPES.includes(n.type), notificationId: n.id };
}

/** Thêm vào hàng đợi: cùng khóa thì thay bằng bản mới, giữ tối đa `limit` bong bóng mới nhất. */
export function pushHeadsUp(queue: HeadsUpItem[], item: HeadsUpItem, limit = HEADS_UP_QUEUE_LIMIT): HeadsUpItem[] {
  const index = queue.findIndex((q) => q.key === item.key);
  const next = index >= 0 ? queue.map((q, i) => (i === index ? item : q)) : [...queue, item];
  return next.slice(-limit);
}
