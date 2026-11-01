import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Gauge } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { AppText, Chip, ProgressBar, useToast } from '@/components/ui';
import { createHeartbeat, type HeartbeatSource } from '@/lib/heartbeat';
import { resumePosition, watchedPercent, WatchTracker, youtubeVideoId } from '@/lib/lesson-video';
import { lessonsService } from '@/services/lessons';
import { useTheme } from '@/theme/ThemeProvider';
import type { VideoProgress } from '@/types/domain';

const RATES = [0.75, 1, 1.25, 1.5, 2];

export interface LessonVideoProps {
  lessonId: string;
  url: string;
  progress: VideoProgress | null;
  /** Chỉ sinh viên mới gửi heartbeat (giảng viên/QTV xem trước). */
  track: boolean;
  onProgress?: (progress: VideoProgress) => void;
}

/**
 * Heartbeat của trình phát. `getPosition`/`onProgress` đổi mỗi lần render (phản hồi heartbeat làm màn bài học render
 * lại); trước đây chúng nằm trong deps nên effect chạy lại, cleanup gửi ngay và đặt lại đồng hồ — request bắn liên
 * tục thay vì 8s/lần. Giờ đọc qua ref, effect chỉ phụ thuộc bài học và cờ bật/tắt.
 */
export function useHeartbeat(lessonId: string, tracker: WatchTracker, getPosition: () => { position: number; duration: number }, enabled: boolean, onProgress?: (p: VideoProgress) => void) {
  const latest = useRef<HeartbeatSource>({ getPosition, onProgress, tracker });
  latest.current = { getPosition, onProgress, tracker };
  useEffect(() => {
    if (!enabled) return undefined;
    const heartbeat = createHeartbeat(lessonId, () => latest.current, lessonsService.heartbeat);
    heartbeat.start();
    return heartbeat.stop;
  }, [enabled, lessonId]);
}

function ProgressLine({ progress }: { progress: VideoProgress | null }) {
  if (!progress || progress.duration_seconds <= 0) return null;
  const pct = watchedPercent(progress);
  const need = Math.round(progress.required_ratio * 100);
  return (
    <View className="gap-1.5 px-4 pt-3" accessibilityLabel={`Đã xem ${pct}% video, cần ${need}% để hoàn thành`}>
      <ProgressBar value={pct} height={6} tone={progress.requirement_met ? 'success' : 'primary'} />
      <AppText variant="caption" tone={progress.requirement_met ? 'success' : 'muted'}>
        {progress.requirement_met ? `Đã xem ${pct}% — đủ điều kiện hoàn thành bài` : `Đã xem ${pct}% · cần xem ít nhất ${need}% để hoàn thành`}
      </AppText>
    </View>
  );
}

function NativeVideo({ lessonId, url, progress, track, onProgress }: LessonVideoProps) {
  const toast = useToast();
  const [rate, setRate] = useState(1);
  const start = resumePosition(progress?.last_position ?? 0, progress?.duration_seconds ?? 0);
  const tracker = useMemo(() => new WatchTracker(start, Math.max(start, progress?.last_position ?? 0)), [lessonId]);
  const warned = useRef(false);
  const player = useVideoPlayer(url, (p) => {
    p.timeUpdateEventInterval = 0.5;
    if (start > 0) p.currentTime = start;
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (!track) return;
    const { snapBackTo } = tracker.tick(currentTime, player.playing);
    if (snapBackTo !== null) {
      player.currentTime = snapBackTo;
      if (!warned.current) {
        warned.current = true;
        toast('Không thể tua qua phần chưa xem. Bạn vẫn có thể tua lại phần đã xem.', 'warning');
      }
    }
  });

  const getPosition = useCallback(() => ({ position: player.currentTime, duration: player.duration }), [player]);
  useHeartbeat(lessonId, tracker, getPosition, track, onProgress);

  return (
    <View>
      <View className="bg-black" style={{ aspectRatio: 16 / 9 }}>
        <VideoView player={player} style={{ flex: 1 }} nativeControls contentFit="contain" fullscreenOptions={{ enable: true, orientation: 'landscape' }} allowsPictureInPicture />
      </View>
      <SpeedRow
        rate={rate}
        onChange={(value) => {
          setRate(value);
          player.playbackRate = value;
        }}
      />
    </View>
  );
}

/**
 * Origin của trang nhúng. YouTube chặn trang tự nhận là youtube.com (lỗi 152-4) và trang không có Referer (lỗi 153),
 * nên dùng một origin https riêng theo app id, khai báo luôn trong `origin` của player cho khớp.
 */
const EMBED_ORIGIN = 'https://vn.edu.iuh.smartlms';

/**
 * Đọc vị trí YouTube mỗi 0,5s: ở tốc độ 2× mỗi lần đo cách nhau 1s video, vẫn dưới ngưỡng 1,5s phân biệt
 * phát bình thường với tua (MAX_NATURAL_STEP_SECONDS); đo thưa hơn sẽ khiến xem 2× bị coi là tua và bị kéo lại.
 */
function youtubeHtml(videoId: string, start: number): string {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;height:100%}#p{width:100%;height:100%}</style></head><body><div id="p"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
var player;function post(m){window.ReactNativeWebView.postMessage(JSON.stringify(m));}
function onYouTubeIframeAPIReady(){player=new YT.Player('p',{videoId:'${videoId}',playerVars:{playsinline:1,rel:0,modestbranding:1,origin:'${EMBED_ORIGIN}',start:${Math.floor(start)}},events:{onReady:function(){setInterval(function(){try{post({type:'time',t:player.getCurrentTime(),d:player.getDuration(),playing:player.getPlayerState()===1});}catch(e){}},500);}}});}
window.cmd=function(c){if(!player)return;if(c.type==='seek')player.seekTo(c.t,true);if(c.type==='rate')player.setPlaybackRate(c.r);};
</script></body></html>`;
}

function YouTubeVideo({ lessonId, url, progress, track, onProgress }: LessonVideoProps) {
  const toast = useToast();
  const ref = useRef<React.ComponentRef<typeof WebView>>(null);
  const [rate, setRate] = useState(1);
  const videoId = youtubeVideoId(url) as string;
  const start = resumePosition(progress?.last_position ?? 0, progress?.duration_seconds ?? 0);
  const tracker = useMemo(() => new WatchTracker(start, Math.max(start, progress?.last_position ?? 0)), [lessonId]);
  const position = useRef({ position: start, duration: 0 });
  const warned = useRef(false);
  const html = useMemo(() => youtubeHtml(videoId, start), [videoId]);
  const send = (command: object) => ref.current?.injectJavaScript(`window.cmd(${JSON.stringify(command)});true;`);

  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as { type: string; t: number; d: number; playing: boolean };
      if (data.type !== 'time') return;
      position.current = { position: data.t, duration: data.d };
      if (!track) return;
      const { snapBackTo } = tracker.tick(data.t, data.playing);
      if (snapBackTo !== null) {
        send({ type: 'seek', t: snapBackTo });
        if (!warned.current) {
          warned.current = true;
          toast('Không thể tua qua phần chưa xem.', 'warning');
        }
      }
    } catch {
      // bỏ qua thông điệp lạ
    }
  };

  const getPosition = useCallback(() => position.current, []);
  useHeartbeat(lessonId, tracker, getPosition, track, onProgress);

  return (
    <View>
      <View className="bg-black" style={{ aspectRatio: 16 / 9 }}>
        <WebView
          ref={ref}
          source={{ html, baseUrl: EMBED_ORIGIN }}
          onMessage={onMessage}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          style={{ backgroundColor: '#000' }}
        />
      </View>
      <SpeedRow
        rate={rate}
        onChange={(value) => {
          setRate(value);
          send({ type: 'rate', r: value });
        }}
      />
    </View>
  );
}

function SpeedRow({ rate, onChange }: { rate: number; onChange: (rate: number) => void }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-2 px-4 pt-3">
      <Gauge size={16} color={colors.muted} />
      <AppText variant="caption" tone="muted">
        Tốc độ
      </AppText>
      <View className="flex-1 flex-row flex-wrap gap-1.5">
        {RATES.map((value) => (
          <Chip key={value} label={`${value}×`} selected={rate === value} onPress={() => onChange(value)} />
        ))}
      </View>
    </View>
  );
}

/** Trình phát video bài học: Cloudinary/mp4 dùng expo-video, YouTube dùng IFrame API trong WebView. */
export function LessonVideo(props: LessonVideoProps) {
  const [progress, setProgress] = useState<VideoProgress | null>(props.progress);
  const onProgressRef = useRef(props.onProgress);
  onProgressRef.current = props.onProgress;
  const handle = useCallback((next: VideoProgress) => {
    setProgress(next);
    onProgressRef.current?.(next);
  }, []);
  const isYouTube = !!youtubeVideoId(props.url);
  return (
    <View>
      {isYouTube ? <YouTubeVideo {...props} onProgress={handle} /> : <NativeVideo {...props} onProgress={handle} />}
      {props.track ? <ProgressLine progress={progress} /> : null}
    </View>
  );
}
