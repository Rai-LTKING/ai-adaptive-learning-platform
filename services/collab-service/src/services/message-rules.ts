/** Kiểm tra tin nhắn gửi qua socket (thuần, test được): loại hợp lệ, độ dài, liên kết tệp an toàn. */

export const MAX_MESSAGE_LENGTH = 4000;
const CLIENT_TYPES = new Set(['TEXT', 'IMAGE', 'FILE', 'AUDIO']);

export interface OutgoingMessage {
  message?: unknown;
  type?: unknown;
  fileUrl?: unknown;
  fileName?: unknown;
}

export type ClientMessageType = 'TEXT' | 'IMAGE' | 'FILE' | 'AUDIO';

export type MessageCheck = { ok: true; type: ClientMessageType } | { ok: false; error: string };

export function checkOutgoingMessage(data: OutgoingMessage): MessageCheck {
  const text = typeof data.message === 'string' ? data.message : '';
  const fileUrl = typeof data.fileUrl === 'string' ? data.fileUrl.trim() : '';
  if (!text.trim() && !fileUrl) return { ok: false, error: 'Tin nhắn trống.' };
  if (text.length > MAX_MESSAGE_LENGTH) return { ok: false, error: `Tin nhắn dài tối đa ${MAX_MESSAGE_LENGTH} ký tự.` };
  if (fileUrl) {
    try {
      const url = new URL(fileUrl);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, error: 'Liên kết tệp không hợp lệ.' };
    } catch {
      return { ok: false, error: 'Liên kết tệp không hợp lệ.' };
    }
  }
  if (data.fileName !== undefined && (typeof data.fileName !== 'string' || data.fileName.length > 255)) return { ok: false, error: 'Tên tệp không hợp lệ.' };
  const requested = typeof data.type === 'string' ? data.type : fileUrl ? 'FILE' : 'TEXT';
  // Tin hệ thống, bình chọn… chỉ máy chủ tạo; client chỉ gửi văn bản, ảnh, tệp, ghi âm.
  if (!CLIENT_TYPES.has(requested)) return { ok: false, error: 'Loại tin nhắn không được phép.' };
  if (requested !== 'TEXT' && !fileUrl) return { ok: false, error: 'Thiếu tệp đính kèm.' };
  return { ok: true, type: requested as ClientMessageType };
}

/** Tin được trả lời phải nằm cùng phòng với tin mới. */
export function replyInSameRoom(reply: { conversation_id: string | null; workspace_id: string | null; channel_id: string | null } | null, room: { conversationId?: string | null; workspaceId?: string | null; channelId?: string | null }): boolean {
  if (!reply) return false;
  if (room.conversationId && reply.conversation_id === room.conversationId) return true;
  if (room.workspaceId && reply.workspace_id === room.workspaceId) return !room.channelId || reply.channel_id === room.channelId;
  return false;
}
