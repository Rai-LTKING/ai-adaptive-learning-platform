/** Quy tắc bỏ phiếu (thuần, test được): phương án phải thuộc đúng bình chọn, bình chọn còn mở. */

export interface PollFacts {
  id: string;
  is_closed: boolean;
  expires_at: Date | null;
  is_multiple_choice: boolean;
}

export type VoteCheck = { ok: true } | { ok: false; status: 400 | 404 | 409; message: string };

export function checkVote(input: { pollId: string; poll: PollFacts | null; optionPollId: string | null; now?: Date }): VoteCheck {
  const { poll, pollId, optionPollId } = input;
  if (!poll || poll.id !== pollId) return { ok: false, status: 404, message: 'Không tìm thấy bình chọn.' };
  if (optionPollId !== pollId) return { ok: false, status: 400, message: 'Phương án không thuộc bình chọn này.' };
  if (poll.is_closed || (poll.expires_at && poll.expires_at.getTime() <= (input.now ?? new Date()).getTime())) {
    return { ok: false, status: 409, message: 'Bình chọn đã đóng.' };
  }
  return { ok: true };
}

/** Emoji phản hồi: chuỗi ngắn, không phải văn bản tùy ý. */
export function isValidReaction(emoji: unknown): emoji is string {
  return typeof emoji === 'string' && emoji.length > 0 && emoji.length <= 16 && !/[\s<>]/.test(emoji);
}

export const MAX_DISTINCT_REACTIONS = 20;
