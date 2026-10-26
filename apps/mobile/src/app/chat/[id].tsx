import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Info, Video } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatRoom } from '@/components/collab/ChatRoom';
import { Avatar, Header, IconButton, OfflineBanner } from '@/components/ui';
import { sanitizeRoomCode, type ChatTarget } from '@/lib/chat';
import { qk } from '@/lib/query-keys';
import { realtime } from '@/lib/realtime';
import { ROLE_LABEL } from '@/lib/roles';
import { conversationsService } from '@/services/collab';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const conversations = useQuery({ queryKey: qk.conversations, queryFn: conversationsService.list });
  const conversation = conversations.data?.find((c) => c.id === id);
  const target = useMemo<ChatTarget>(() => ({ kind: 'conversation', conversationId: id }), [id]);

  const isDirect = conversation?.type === 'DIRECT';
  const title = conversation ? (isDirect ? conversation.otherUser?.full_name : conversation.title ?? conversation.workspace?.name) : undefined;
  const subtitle = conversation
    ? isDirect
      ? [conversation.otherUser?.role ? ROLE_LABEL[conversation.otherUser.role as keyof typeof ROLE_LABEL] : null, conversation.otherUser?.student_code ?? conversation.otherUser?.instructor_code].filter(Boolean).join(' · ')
      : `${conversation.membersCount} thành viên`
    : undefined;

  const call = () => {
    const room = conversation?.workspace?.jitsi_room_code ?? sanitizeRoomCode(`smartlms-chat-${id}`);
    if (conversation?.workspace_id) realtime.emit('meeting_call_initiate', { workspaceId: conversation.workspace_id, roomCode: room });
    router.push(`/meeting/${room}${conversation?.workspace_id ? `?workspaceId=${conversation.workspace_id}` : ''}`);
  };

  return (
    <View className="flex-1 bg-bg" style={{ paddingTop: insets.top }}>
      <View className="border-b border-border">
        <Header
          back
          title={title ?? 'Trò chuyện'}
          subtitle={subtitle}
          right={
            <View className="flex-row items-center">
              <IconButton icon={Video} label="Gọi video nhóm" tone="primary" onPress={call} />
              {conversation?.workspace_id ? <IconButton icon={Info} label="Mở không gian nhóm" onPress={() => router.push(`/workspace/${conversation.workspace_id}`)} /> : null}
              {title ? (
                <View className="pr-2">
                  <Avatar name={title} uri={conversation?.avatar_url ?? conversation?.otherUser?.avatar_url} size={32} />
                </View>
              ) : null}
            </View>
          }
        />
      </View>
      <OfflineBanner />
      <View className="flex-1" style={{ paddingBottom: insets.bottom }}>
        <ChatRoom target={target} />
      </View>
    </View>
  );
}
