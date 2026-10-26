import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { ExternalLink, FileWarning } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { EmptyState, IconButton, Screen, Skeleton } from '@/components/ui';
import { viewerUrl } from '@/lib/links';

export default function ViewerScreen() {
  const { url, title } = useLocalSearchParams<{ url: string; title?: string }>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const open = () => void Linking.openURL(url);

  return (
    <Screen back title={title ?? 'Tài liệu'} scroll={false} right={<IconButton icon={ExternalLink} label="Mở bằng ứng dụng khác hoặc tải về" onPress={open} />}>
      {failed ? (
        <EmptyState icon={FileWarning} title="Không xem trước được tài liệu" body="Bạn vẫn có thể mở bằng trình duyệt hoặc ứng dụng khác để tải về." actionLabel="Mở bằng ứng dụng khác" onAction={open} />
      ) : (
        <View className="flex-1">
          {loading ? (
            <View className="absolute inset-0 gap-3 p-4">
              <Skeleton height={24} width="60%" />
              <Skeleton height={420} radius={12} />
            </View>
          ) : null}
          <WebView source={{ uri: viewerUrl(url) }} onLoadEnd={() => setLoading(false)} onError={() => setFailed(true)} onHttpError={() => setFailed(true)} style={{ flex: 1, opacity: loading ? 0 : 1 }} />
        </View>
      )}
    </Screen>
  );
}
