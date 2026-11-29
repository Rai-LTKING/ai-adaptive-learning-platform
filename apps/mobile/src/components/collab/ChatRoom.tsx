import { Image } from 'expo-image';
import { cdnImage } from '@/lib/cdn-image';
import { useRouter } from 'expo-router';
import { AlertCircle, Camera, Clock, CornerUpLeft, FileText, Images, MessagesSquare, Paperclip, Pin, PinOff, Plus, Send, Trash2, Undo2, X } from 'lucide-react-native';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { AppText, Avatar, BottomSheet, Divider, EmptyState, ErrorState, ListItem, SkeletonList, useToast } from '@/components/ui';
import { useChatRoom } from '@/hooks/useChatRoom';
import { errorMessage } from '@/lib/api/errors';
import { QUICK_REACTIONS, chatRows, reactionSummary, typingLabel, type ChatRow, type ChatTarget } from '@/lib/chat';
import { formatBytes, formatTime } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { materialHref } from '@/lib/links';
import { pickFile, type PickSource } from '@/lib/pick-file';
import { uploadsService, validateFile, type UploadedFile } from '@/services/uploads';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import type { ChatMessage } from '@/types/collab';

const Bubble = memo(function Bubble({ row, myId, onLongPress, onRetry, onOpenFile }: { row: Extract<ChatRow, { kind: 'message' }>; myId: string; onLongPress: (m: ChatMessage) => void; onRetry: (m: ChatMessage) => void; onOpenFile: (m: ChatMessage) => void }) {
  const { colors } = useTheme();
  const { message: m, mine, showAuthor, showAvatar } = row;
  if (m.type === 'SYSTEM') {
    return (
      <AppText variant="caption" tone="muted" align="center" className="px-8 py-1">
        {m.message}
      </AppText>
    );
  }
  const reactions = reactionSummary(m.reactions, myId);
  const isImage = m.type === 'IMAGE' || (m.mime_type?.startsWith('image/') ?? false);
  const bubbleClass = m.is_deleted ? 'border border-border bg-transparent' : mine ? 'bg-primary' : 'border border-border bg-surface';
  const textTone = m.is_deleted ? 'muted' : mine ? 'onPrimary' : 'fg';

  return (
    <View className={`flex-row items-end gap-2 px-3 ${mine ? 'justify-end' : ''}`} style={{ marginTop: showAuthor || mine ? 6 : 2 }}>
      {!mine ? <View style={{ width: 28 }}>{showAvatar ? <Avatar name={m.user?.full_name} uri={m.user?.avatar_url} size={28} /> : null}</View> : null}
      <View style={{ maxWidth: '78%' }} className={mine ? 'items-end' : 'items-start'}>
        {showAuthor ? (
          <AppText variant="caption" tone="muted" className="mb-0.5 px-1">
            {m.user?.full_name}
          </AppText>
        ) : null}
        <Pressable
          onLongPress={() => !m.is_deleted && onLongPress(m)}
          onPress={() => (m.local_status === 'failed' ? onRetry(m) : m.file_url && !m.is_deleted ? onOpenFile(m) : undefined)}
          delayLongPress={300}
          accessibilityRole="text"
          accessibilityHint="Chạm giữ để thả cảm xúc, trả lời hoặc ghim"
          accessibilityLabel={`${mine ? 'Bạn' : m.user?.full_name ?? ''}: ${m.is_deleted ? 'tin nhắn đã thu hồi' : m.message || m.file_name || ''}, ${formatTime(m.sent_at)}`}
          className={`gap-1 rounded-2xl px-3 py-2 ${bubbleClass}`}
          style={{ opacity: m.local_status === 'sending' ? 0.7 : 1 }}
        >
          {m.reply_to && !m.is_deleted ? (
            <View className={`rounded-md border-l-2 px-2 py-1 ${mine ? 'border-on-primary bg-on-primary/15' : 'border-primary bg-bg'}`}>
              <AppText variant="caption" tone={mine ? 'onPrimary' : 'primary'} numberOfLines={1}>
                {m.reply_to.user?.full_name ?? 'Tin nhắn'}
              </AppText>
              <AppText variant="caption" tone={mine ? 'onPrimary' : 'fg2'} numberOfLines={2}>
                {m.reply_to.message}
              </AppText>
            </View>
          ) : null}
          {m.is_deleted ? (
            <AppText variant="body" tone="muted" style={{ fontStyle: 'italic' }}>
              Tin nhắn đã được thu hồi
            </AppText>
          ) : (
            <>
              {m.file_url && isImage ? <Image source={{ uri: cdnImage(m.file_url, 200, 150) ?? m.file_url }} recyclingKey={m.id} cachePolicy="memory-disk" style={{ width: 200, height: 150, borderRadius: 12 }} contentFit="cover" accessibilityLabel={m.file_name ?? 'Ảnh'} /> : null}
              {m.file_url && !isImage ? (
                <View className="flex-row items-center gap-2">
                  <FileText size={20} color={mine ? colors.onPrimary : colors.primary} />
                  <View className="flex-shrink">
                    <AppText variant="bodyStrong" tone={textTone} numberOfLines={1}>
                      {m.file_name ?? 'Tệp đính kèm'}
                    </AppText>
                    {m.file_size ? (
                      <AppText variant="caption" tone={mine ? 'onPrimary' : 'muted'}>
                        {formatBytes(m.file_size)}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              ) : null}
              {m.message ? (
                <AppText variant="body" tone={textTone}>
                  {m.message}
                </AppText>
              ) : null}
            </>
          )}
          <View className="flex-row items-center justify-end gap-1">
            {m.is_pinned ? <Pin size={11} color={mine ? colors.onPrimary : colors.warning} /> : null}
            {m.local_status === 'sending' ? <Clock size={11} color={mine ? colors.onPrimary : colors.muted} /> : null}
            <AppText variant="caption" tone={mine && !m.is_deleted ? 'onPrimary' : 'muted'} style={{ fontSize: 10, lineHeight: 13, opacity: 0.85 }}>
              {formatTime(m.sent_at)}
            </AppText>
          </View>
        </Pressable>
        {m.local_status === 'failed' ? (
          <Pressable accessibilityRole="button" onPress={() => onRetry(m)} className="mt-0.5 flex-row items-center gap-1 px-1" style={{ minHeight: 28 }}>
            <AlertCircle size={13} color={colors.danger} />
            <AppText variant="caption" tone="danger">
              Chưa gửi được · Chạm để gửi lại
            </AppText>
          </Pressable>
        ) : null}
        {reactions.length ? (
          <View className="-mt-1 flex-row flex-wrap gap-1 px-1">
            {reactions.map((r) => (
              <View key={r.emoji} className={`flex-row items-center gap-0.5 rounded-full border px-1.5 py-0.5 ${r.mine ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}>
                <AppText variant="caption">{r.emoji}</AppText>
                {r.count > 1 ? (
                  <AppText variant="caption" tone="muted">
                    {r.count}
                  </AppText>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
});

export interface ChatRoomProps {
  target: ChatTarget;
  /** Kênh thông báo: chỉ người quản lý được gửi. */
  readOnly?: boolean;
  readOnlyHint?: string;
}

/** Phòng chat dùng chung cho hội thoại 1-1/nhóm và kênh của workspace. */
export function ChatRoom({ target, readOnly, readOnlyHint }: ChatRoomProps) {
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const room = useChatRoom(target);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [selected, setSelected] = useState<ChatMessage | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const typingRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const myId = room.me?.id ?? '';
  const messages = room.query.data;

  const rows = useMemo(() => (messages ? chatRows(messages, myId).reverse() : []), [messages, myId]);
  const pinned = useMemo(() => (messages ?? []).filter((m) => m.is_pinned && !m.is_deleted).pop() ?? null, [messages]);
  const typing = typingLabel(room.typingNames);

  const onChange = (value: string) => {
    setText(value);
    if (!typingRef.current) room.typingStart();
    if (typingRef.current) clearTimeout(typingRef.current);
    typingRef.current = setTimeout(() => {
      room.typingStop();
      typingRef.current = null;
    }, 2500);
  };

  const send = (file?: UploadedFile) => {
    const body = text.trim();
    if (!body && !file) return;
    haptics.light();
    void room.send({ text: file ? '' : body, replyTo, file });
    if (!file) setText('');
    setReplyTo(null);
    if (typingRef.current) {
      clearTimeout(typingRef.current);
      typingRef.current = null;
      room.typingStop();
    }
  };

  const attach = async (source: PickSource) => {
    setAttachOpen(false);
    try {
      const file = await pickFile(source);
      if (!file) return;
      const invalid = validateFile(file, { maxSizeMb: 25 });
      if (invalid) return toast(invalid, 'warning');
      setUploading(true);
      send(await uploadsService.upload(file, 'chat', 'collab'));
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setUploading(false);
    }
  };

  const openFile = useCallback((m: ChatMessage) => router.push(materialHref({ file_url: m.file_url as string, file_name: m.file_name ?? 'Tệp đính kèm' }) as never), [router]);
  // Hàm ổn định + renderItem ổn định: gõ phím / "đang soạn tin" không còn render lại mọi bong bóng (Bubble là memo).
  const roomSend = room.send;
  const onLongPress = useCallback((m: ChatMessage) => {
    haptics.selection();
    setSelected(m);
  }, []);
  const onRetry = useCallback((m: ChatMessage) => void roomSend({ text: m.message, retryOf: m }), [roomSend]);
  const renderRow = useCallback(
    ({ item }: { item: ChatRow }) =>
      item.kind === 'day' ? (
        <View className="items-center py-2">
          <View className="rounded-full bg-surface px-3 py-1">
            <AppText variant="caption" tone="muted">
              {item.label}
            </AppText>
          </View>
        </View>
      ) : (
        <Bubble row={item} myId={myId} onLongPress={onLongPress} onRetry={onRetry} onOpenFile={openFile} />
      ),
    [myId, onLongPress, onRetry, openFile],
  );

  return (
    <KeyboardAvoidingView className="flex-1" behavior="padding" keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      {pinned ? (
        <View className="flex-row items-center gap-2 border-b border-border bg-warning-soft px-4 py-2" accessibilityRole="summary">
          <Pin size={14} color={colors.warning} />
          <AppText variant="caption" tone="fg2" numberOfLines={1} className="flex-1">
            <AppText variant="caption" tone="warning">
              Đã ghim:{' '}
            </AppText>
            {pinned.message || pinned.file_name}
          </AppText>
        </View>
      ) : null}

      {room.query.isPending ? (
        <View className="flex-1 px-4 pt-2">
          <SkeletonList count={6} />
        </View>
      ) : room.query.isError && !messages ? (
        <ErrorState message={errorMessage(room.query.error)} onRetry={() => void room.query.refetch()} retrying={room.query.isRefetching} />
      ) : rows.length === 0 ? (
        <View className="flex-1 justify-center">
          <EmptyState icon={MessagesSquare} title="Chưa có tin nhắn" body="Gửi lời chào đầu tiên để bắt đầu cuộc trò chuyện." compact />
        </View>
      ) : (
        <FlatList
          inverted
          data={rows}
          keyExtractor={(row) => row.key}
          contentContainerStyle={{ paddingVertical: 12 }}
          keyboardShouldPersistTaps="handled"
          renderItem={renderRow}
        />
      )}

      {typing ? (
        <AppText variant="caption" tone="muted" className="px-4 pb-1" accessibilityLiveRegion="polite">
          {typing}
        </AppText>
      ) : null}

      {readOnly ? (
        <View className="border-t border-border bg-surface px-4 py-3">
          <AppText variant="caption" tone="muted" align="center">
            {readOnlyHint ?? 'Chỉ trưởng nhóm và giảng viên được đăng trong kênh này.'}
          </AppText>
        </View>
      ) : (
        <View className="border-t border-border bg-surface px-2 pb-2 pt-2">
          {replyTo ? (
            <View className="mb-2 flex-row items-center gap-2 rounded-md bg-bg px-3 py-2">
              <CornerUpLeft size={16} color={colors.primary} />
              <View className="flex-1">
                <AppText variant="caption" tone="primary">
                  Trả lời {replyTo.user_id === myId ? 'chính bạn' : replyTo.user?.full_name}
                </AppText>
                <AppText variant="caption" tone="fg2" numberOfLines={1}>
                  {replyTo.message || replyTo.file_name}
                </AppText>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Hủy trả lời" onPress={() => setReplyTo(null)} className="h-9 w-9 items-center justify-center">
                <X size={16} color={colors.muted} />
              </Pressable>
            </View>
          ) : null}
          <View className="flex-row items-end gap-1">
            <Pressable accessibilityRole="button" accessibilityLabel="Đính kèm tệp hoặc ảnh" onPress={() => setAttachOpen(true)} disabled={uploading} className="h-11 w-11 items-center justify-center">
              {uploading ? <Clock size={22} color={colors.muted} /> : <Plus size={24} color={colors.primary} />}
            </Pressable>
            <TextInput
              value={text}
              onChangeText={onChange}
              placeholder="Nhập tin nhắn…"
              placeholderTextColor={colors.muted}
              multiline
              accessibilityLabel="Nội dung tin nhắn"
              className="flex-1 rounded-3xl border border-border bg-bg px-4 py-2.5 text-fg"
              style={{ fontFamily: fonts.regular, fontSize: 15, maxHeight: 120, minHeight: 44 }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Gửi tin nhắn"
              accessibilityState={{ disabled: !text.trim() }}
              disabled={!text.trim()}
              onPress={() => send()}
              className={`h-11 w-11 items-center justify-center rounded-full ${text.trim() ? 'bg-primary' : 'bg-border'}`}
            >
              <Send size={18} color={colors.onPrimary} />
            </Pressable>
          </View>
        </View>
      )}

      <BottomSheet visible={!!selected} onClose={() => setSelected(null)} title="Tin nhắn">
        {selected ? (
          <View className="gap-3 pb-2">
            <View className="flex-row justify-between px-1">
              {QUICK_REACTIONS.map((emoji) => (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={`Thả cảm xúc ${emoji}`}
                  onPress={() => {
                    room.react(selected, emoji);
                    setSelected(null);
                  }}
                  className="h-12 w-12 items-center justify-center rounded-full bg-bg"
                >
                  <AppText style={{ fontSize: 24, lineHeight: 30 }}>{emoji}</AppText>
                </Pressable>
              ))}
            </View>
            <View className="rounded-card border border-border bg-surface">
              {!readOnly ? (
                <>
                  <ListItem icon={CornerUpLeft} title="Trả lời" onPress={() => { setReplyTo(selected); setSelected(null); }} />
                  <Divider inset={68} />
                </>
              ) : null}
              <ListItem icon={selected.is_pinned ? PinOff : Pin} iconTone="warning" title={selected.is_pinned ? 'Bỏ ghim' : 'Ghim tin nhắn'} onPress={() => { room.pin(selected); setSelected(null); }} />
              {selected.user_id === myId && !selected.local_status ? (
                <>
                  <Divider inset={68} />
                  <ListItem icon={Undo2} iconTone="danger" title="Thu hồi với mọi người" destructive onPress={() => { room.recall(selected); setSelected(null); }} />
                </>
              ) : null}
              <Divider inset={68} />
              <ListItem icon={Trash2} iconTone="danger" title="Xóa ở phía tôi" destructive onPress={() => { room.removeForMe(selected); setSelected(null); }} />
            </View>
          </View>
        ) : null}
      </BottomSheet>

      <BottomSheet visible={attachOpen} onClose={() => setAttachOpen(false)} title="Đính kèm">
        <View className="rounded-card border border-border bg-surface">
          <ListItem icon={Images} title="Ảnh từ thư viện" onPress={() => void attach('library')} />
          <Divider inset={68} />
          <ListItem icon={Camera} title="Chụp ảnh" onPress={() => void attach('camera')} />
          <Divider inset={68} />
          <ListItem icon={Paperclip} title="Tệp tài liệu" subtitle="PDF, Word, ZIP… tối đa 25 MB" onPress={() => void attach('document')} />
        </View>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}
