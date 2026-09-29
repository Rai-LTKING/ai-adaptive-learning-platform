'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Lock, Maximize, Minimize, Pause, Play, RotateCcw, Volume1, Volume2, VolumeX } from 'lucide-react';
import { fetchApi } from '../lib/api';
import {
  formatClock,
  isSeekAttempt,
  naturalWatchDelta,
  resumePosition,
  watchedPercent,
  youtubeVideoId,
  type VideoProgressSummary,
} from '../lib/lesson-video';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** Điều khiển chung cho video HTML5 (Cloudinary, link .mp4...) và YouTube. */
interface PlayerEngine {
  play(): void;
  pause(): void;
  seek(time: number): void;
  currentTime(): number;
  duration(): number;
  isPlaying(): boolean;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
}

const TICK_MS = 500;
const HEARTBEAT_MS = 8000;

let youtubeApi: Promise<any> | null = null;

function loadYouTubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubeApi) {
    youtubeApi = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        youtubeApi = null;
        reject(new Error('YouTube API unavailable'));
      };
      document.head.appendChild(script);
    });
  }
  return youtubeApi;
}

interface LessonVideoPlayerProps {
  lessonId: string;
  url: string;
  title: string;
  /** Sinh viên đã ghi danh: ghi nhận thời gian xem để mở khóa hoàn thành bài học. */
  trackProgress: boolean;
  initialProgress: VideoProgressSummary | null;
  onProgressChange?: (progress: VideoProgressSummary) => void;
}

export default function LessonVideoPlayer({ lessonId, url, title, trackProgress, initialProgress, onProgressChange }: LessonVideoPlayerProps) {
  const youtubeId = youtubeVideoId(url);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const youtubeHostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<PlayerEngine | null>(null);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(initialProgress?.duration_seconds || 0);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMutedState] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seekBlocked, setSeekBlocked] = useState(false);
  const [progress, setProgress] = useState<VideoProgressSummary | null>(initialProgress);

  // Mốc đã xem tới: không được phát vượt quá (tua tới) hay lùi lại (tua lui).
  const startAt = useRef(resumePosition(initialProgress?.last_position ?? 0, initialProgress?.duration_seconds ?? 0));
  const allowedTime = useRef(startAt.current);
  const lastTime = useRef(startAt.current);
  const pendingWatch = useRef(0);
  const sending = useRef(false);
  const seekNoticeTimer = useRef<number | null>(null);
  const onProgressRef = useRef(onProgressChange);
  onProgressRef.current = onProgressChange;

  const flush = useCallback(async (keepalive = false) => {
    const engine = engineRef.current;
    if (!trackProgress || !engine || sending.current) return;
    let total = 0;
    let position = 0;
    try {
      total = engine.duration();
      position = engine.currentTime();
    } catch {
      return;
    }
    const delta = Math.min(60, pendingWatch.current);
    if (!(total > 0) || delta < 0.5) return;
    pendingWatch.current -= delta;
    sending.current = true;
    try {
      const res = await fetchApi(`/lessons/${lessonId}/video-progress`, {
        method: 'POST',
        body: JSON.stringify({ watched_delta: Math.round(delta * 100) / 100, position, duration: total }),
        keepalive,
      });
      const next = res.data?.video_progress as VideoProgressSummary | undefined;
      if (next) {
        setProgress(next);
        onProgressRef.current?.(next);
      }
    } catch {
      pendingWatch.current += delta;
    } finally {
      sending.current = false;
    }
  }, [lessonId, trackProgress]);
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const showSeekBlocked = () => {
    setSeekBlocked(true);
    if (seekNoticeTimer.current !== null) window.clearTimeout(seekNoticeTimer.current);
    seekNoticeTimer.current = window.setTimeout(() => setSeekBlocked(false), 1800);
  };

  const handleEnded = () => {
    setEnded(true);
    setPlaying(false);
    void flushRef.current();
  };

  // Gửi phần thời gian xem còn lại khi rời bài học (khai báo trước để chạy trước khi hủy trình phát).
  useEffect(() => () => {
    void flushRef.current(true);
    if (seekNoticeTimer.current !== null) window.clearTimeout(seekNoticeTimer.current);
  }, []);

  // Video HTML5 (Cloudinary, link trực tiếp)
  useEffect(() => {
    if (youtubeId) return;
    const video = videoRef.current;
    if (!video) return;
    engineRef.current = {
      play: () => { void video.play().catch(() => undefined); },
      pause: () => video.pause(),
      seek: (target) => { video.currentTime = target; },
      currentTime: () => video.currentTime,
      duration: () => (Number.isFinite(video.duration) ? video.duration : 0),
      isPlaying: () => !video.paused && !video.ended,
      setVolume: (value) => { video.volume = value; },
      setMuted: (value) => { video.muted = value; },
    };
    return () => { engineRef.current = null; };
  }, [youtubeId]);

  // YouTube: ẩn điều khiển gốc, tắt phím tắt, lớp phủ bên trên chặn thao tác trực tiếp vào iframe.
  useEffect(() => {
    if (!youtubeId) return;
    let player: any = null;
    let cancelled = false;
    const host = document.createElement('div');
    host.className = 'w-full h-full';
    youtubeHostRef.current?.appendChild(host);

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        player = new YT.Player(host, {
          videoId: youtubeId,
          width: '100%',
          height: '100%',
          playerVars: { controls: 0, disablekb: 1, fs: 0, modestbranding: 1, rel: 0, iv_load_policy: 3, playsinline: 1, start: Math.floor(startAt.current) },
          events: {
            onReady: () => {
              if (cancelled) return;
              engineRef.current = {
                play: () => player.playVideo(),
                pause: () => player.pauseVideo(),
                seek: (target) => player.seekTo(target, true),
                currentTime: () => Number(player.getCurrentTime?.() || 0),
                duration: () => Number(player.getDuration?.() || 0),
                isPlaying: () => player.getPlayerState?.() === YT.PlayerState.PLAYING,
                setVolume: (value) => player.setVolume(Math.round(value * 100)),
                setMuted: (value) => (value ? player.mute() : player.unMute()),
              };
              allowedTime.current = Math.floor(startAt.current);
              lastTime.current = allowedTime.current;
              setDuration(Number(player.getDuration?.() || 0));
              setReady(true);
            },
            onStateChange: (event: any) => {
              setPlaying(event.data === YT.PlayerState.PLAYING);
              if (event.data === YT.PlayerState.PLAYING) setEnded(false);
              if (event.data === YT.PlayerState.PAUSED) void flushRef.current();
              if (event.data === YT.PlayerState.ENDED) handleEnded();
            },
            onError: () => setError('Không phát được video YouTube này (video riêng tư hoặc không cho phép nhúng). Vui lòng báo giảng viên.'),
          },
        });
      })
      .catch(() => setError('Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi tải lại trang.'));

    return () => {
      cancelled = true;
      engineRef.current = null;
      try { player?.destroy(); } catch { /* đã hủy */ }
      host.remove();
    };
  }, [youtubeId]);

  // Đo thời gian xem thật và chặn mọi cú nhảy vị trí phát.
  useEffect(() => {
    if (!ready) return;
    const tick = window.setInterval(() => {
      const engine = engineRef.current;
      if (!engine) return;
      const current = engine.currentTime();
      if (isSeekAttempt(allowedTime.current, current)) {
        engine.seek(allowedTime.current);
        lastTime.current = allowedTime.current;
        showSeekBlocked();
        return;
      }
      if (engine.isPlaying()) {
        pendingWatch.current += naturalWatchDelta(lastTime.current, current);
        allowedTime.current = Math.max(allowedTime.current, current);
      }
      lastTime.current = current;
      setTime(current);
      const total = engine.duration();
      if (total > 0) setDuration(total);
    }, TICK_MS);
    const heartbeat = window.setInterval(() => { void flushRef.current(); }, HEARTBEAT_MS);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(heartbeat);
    };
  }, [ready]);

  // Rời tab thì tạm dừng: thời gian xem chỉ tính khi sinh viên đang ở trang bài học.
  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) return;
      engineRef.current?.pause();
      void flushRef.current(true);
    };
    const onFullscreen = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, []);

  const togglePlay = () => {
    const engine = engineRef.current;
    if (!engine || error) return;
    if (ended) {
      // Xem lại từ đầu (không phải tua): đặt lại mốc cho phép về 0.
      allowedTime.current = 0;
      lastTime.current = 0;
      engine.seek(0);
      setEnded(false);
      engine.play();
      return;
    }
    if (engine.isPlaying()) engine.pause();
    else engine.play();
  };

  const changeVolume = (value: number) => {
    const engine = engineRef.current;
    setVolumeState(value);
    engine?.setVolume(value);
    if (value > 0 && muted) {
      setMutedState(false);
      engine?.setMuted(false);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMutedState(next);
    engineRef.current?.setMuted(next);
    if (!next && volume === 0) changeVolume(0.5);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void containerRef.current?.requestFullscreen?.();
  };

  const shownPercent = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  const requiredPercent = Math.round((progress?.required_ratio ?? 0.5) * 100);
  const watched = watchedPercent(progress);
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div className="space-y-3">
      <div
        ref={containerRef}
        className="relative aspect-video w-full bg-slate-950 rounded-3xl overflow-hidden shadow-2xl border border-slate-800 select-none"
        onContextMenu={(event) => event.preventDefault()}
      >
        {youtubeId ? (
          <div ref={youtubeHostRef} className="absolute inset-0 [&_iframe]:w-full [&_iframe]:h-full" />
        ) : (
          <video
            ref={videoRef}
            key={url}
            src={url}
            title={title}
            preload="metadata"
            playsInline
            disablePictureInPicture
            disableRemotePlayback
            controlsList="nodownload noplaybackrate noremoteplayback nofullscreen"
            className="absolute inset-0 w-full h-full object-contain"
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              setDuration(Number.isFinite(video.duration) ? video.duration : 0);
              if (startAt.current > 0) video.currentTime = startAt.current;
              setReady(true);
            }}
            onSeeking={(event) => {
              const video = event.currentTarget;
              if (isSeekAttempt(allowedTime.current, video.currentTime)) {
                video.currentTime = allowedTime.current;
                showSeekBlocked();
              }
            }}
            onRateChange={(event) => {
              if (event.currentTarget.playbackRate !== 1) event.currentTarget.playbackRate = 1;
            }}
            onPlay={() => { setPlaying(true); setEnded(false); }}
            onPause={() => { setPlaying(false); void flushRef.current(); }}
            onEnded={handleEnded}
            onError={() => setError('Không phát được video từ liên kết này. Vui lòng báo giảng viên kiểm tra lại video bài học.')}
          />
        )}

        {/* Lớp phủ: bấm để phát / dừng, chặn thao tác trực tiếp lên video */}
        <button
          type="button"
          aria-label={playing ? 'Tạm dừng video' : 'Phát video'}
          onClick={togglePlay}
          className="absolute inset-0 z-10 w-full h-full cursor-pointer bg-transparent"
        />
        {ready && !playing && !error && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="w-16 h-16 rounded-full bg-black/60 text-white flex items-center justify-center shadow-xl">
              {ended ? <RotateCcw className="w-7 h-7" /> : <Play className="w-7 h-7 ml-1" />}
            </span>
          </div>
        )}
        {seekBlocked && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-full bg-black/75 text-white text-xs font-bold flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" /> Video bài học không cho phép tua
          </div>
        )}
        {error && (
          <div className="absolute inset-0 z-30 bg-slate-950/90 text-slate-100 flex items-center justify-center text-center p-6 text-sm leading-relaxed">
            {error}
          </div>
        )}

        {/* Thanh điều khiển: chỉ phát / dừng, âm lượng, toàn màn hình */}
        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 pb-3 pt-10">
          <div className="relative h-1.5 rounded-full bg-white/20 overflow-hidden" aria-hidden="true">
            <div className="absolute inset-y-0 left-0 bg-brand-500" style={{ width: `${shownPercent}%` }} />
          </div>
          <div className="mt-2 flex items-center gap-3 text-white">
            <button type="button" onClick={togglePlay} disabled={!ready} aria-label={ended ? 'Xem lại' : playing ? 'Tạm dừng' : 'Phát'} className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-40">
              {ended ? <RotateCcw className="w-5 h-5" /> : playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
            </button>
            <span className="text-xs font-mono tabular-nums">{formatClock(time)} / {formatClock(duration)}</span>
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-white/60">
              <Lock className="w-3 h-3" /> Không tua được
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" onClick={toggleMute} aria-label={muted ? 'Bật tiếng' : 'Tắt tiếng'} className="p-1 rounded-lg hover:bg-white/10">
                <VolumeIcon className="w-5 h-5" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(event) => changeVolume(Number(event.target.value))}
                aria-label="Âm lượng"
                className="w-20 sm:w-28 accent-brand-500 cursor-pointer"
              />
              <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'} className="p-1 rounded-lg hover:bg-white/10">
                {fullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {trackProgress ? (
        <div className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs ${progress?.requirement_met ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
          {progress?.requirement_met ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <Clock className="w-5 h-5 shrink-0" />}
          <div className="flex-1 min-w-0">
            <p className="font-bold">
              {progress?.requirement_met
                ? `Đã xem đủ ${requiredPercent}% video — bạn có thể hoàn thành bài học.`
                : `Xem tối thiểu ${requiredPercent}% video để hoàn thành bài học.`}
            </p>
            <div className="relative mt-1.5 h-1.5 rounded-full bg-white overflow-hidden">
              <div className={`absolute inset-y-0 left-0 ${progress?.requirement_met ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${watched}%` }} />
              <div className="absolute inset-y-0 w-0.5 bg-slate-700/60" style={{ left: `${requiredPercent}%` }} />
            </div>
          </div>
          <span className="font-black tabular-nums text-sm">{watched}%</span>
        </div>
      ) : (
        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
          <Lock className="w-3 h-3" /> Video bài học chỉ phát tuần tự, không thể tua. Ghi danh khóa học để lưu tiến độ xem.
        </p>
      )}
    </div>
  );
}
