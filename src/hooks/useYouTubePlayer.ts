import { useCallback, useEffect, useRef, useState } from "react";

interface YouTubePlayerInstance {
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  setPlaybackRate: (rate: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  destroy: () => void;
}

interface YouTubePlayerEvent {
  data: number;
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement | string,
    config: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: YouTubePlayerEvent) => void;
        onError?: () => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState: {
    PLAYING: number;
    PAUSED: number;
    ENDED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoadPromise: Promise<void> | null = null;

export function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<void>((resolve) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      resolve();
    };

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

export function useYouTubePlayer(videoId?: string) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    let cancelled = false;

    if (!videoId || !containerRef.current) {
      setIsReady(false);
      setIsPlaying(false);
      setCurrentTimeMs(0);
      setDurationMs(0);
      setPlaybackRateState(1);
      setIsMuted(false);
      return;
    }

    const mountNode = document.createElement("div");
    containerRef.current.innerHTML = "";
    containerRef.current.appendChild(mountNode);

    loadYouTubeIframeApi().then(() => {
      if (cancelled || !window.YT?.Player) return;

      playerRef.current?.destroy();
      playerRef.current = new window.YT.Player(mountNode, {
        videoId,
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onReady: () => {
            if (cancelled) return;
            setIsReady(true);
            const rawDur = playerRef.current?.getDuration();
            if (typeof rawDur === "number" && Number.isFinite(rawDur) && rawDur > 0) {
              setDurationMs(Math.round(rawDur * 1000));
            }
            setIsMuted(Boolean(playerRef.current?.isMuted?.()));
          },
          onStateChange: (event) => {
            if (cancelled || !window.YT) return;
            setIsPlaying(event.data === window.YT.PlayerState.PLAYING);
            const rawDur = playerRef.current?.getDuration();
            if (typeof rawDur === "number" && Number.isFinite(rawDur) && rawDur > 0) {
              setDurationMs(Math.round(rawDur * 1000));
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      setIsReady(false);
      setIsPlaying(false);
      setDurationMs(0);
    };
  }, [videoId]);

  useEffect(() => {
    if (!isReady || !isPlaying) return;

    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      const seconds = player.getCurrentTime();
      if (typeof seconds === "number" && !Number.isNaN(seconds)) {
        setCurrentTimeMs(Math.round(seconds * 1000));
      }
    }, 80);

    return () => window.clearInterval(timer);
  }, [isReady, isPlaying]);

  const seekTo = useCallback((ms: number, autoPlay = false) => {
    const player = playerRef.current;
    if (!player) return;
    const safeSeconds = Math.max(0, ms / 1000);
    player.seekTo(safeSeconds, true);
    setCurrentTimeMs(Math.round(safeSeconds * 1000));
    if (autoPlay) {
      player.playVideo();
    }
  }, []);

  const seekBy = useCallback(
    (deltaMs: number) => {
      const player = playerRef.current;
      if (!player) return;
      const current = player.getCurrentTime();
      const baseMs = typeof current === "number" && !Number.isNaN(current) ? current * 1000 : currentTimeMs;
      const maxMs = durationMs > 0 ? durationMs : Number.POSITIVE_INFINITY;
      const targetMs = Math.min(maxMs, Math.max(0, baseMs + deltaMs));
      player.seekTo(targetMs / 1000, true);
      setCurrentTimeMs(Math.round(targetMs));
    },
    [currentTimeMs, durationMs]
  );

  const togglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }
  }, [isPlaying]);

  const pause = useCallback(() => {
    playerRef.current?.pauseVideo();
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const player = playerRef.current;
    setPlaybackRateState(rate);
    if (!player) return;
    try {
      player.setPlaybackRate(rate);
    } catch {
      // 部分瀏覽器不支援特定倍速時靜默略過
    }
  }, []);

  const toggleMute = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isMuted) {
      player.unMute();
      setIsMuted(false);
    } else {
      player.mute();
      setIsMuted(true);
    }
  }, [isMuted]);

  const getExactCurrentTimeMs = useCallback((): number => {
    const player = playerRef.current;
    if (!player) return currentTimeMs;
    const seconds = player.getCurrentTime();
    return typeof seconds === "number" && !Number.isNaN(seconds)
      ? Math.round(seconds * 1000)
      : currentTimeMs;
  }, [currentTimeMs]);

  return {
    containerRef,
    isReady,
    isPlaying,
    currentTimeMs,
    durationMs,
    playbackRate,
    isMuted,
    seekTo,
    seekBy,
    togglePlay,
    pause,
    setPlaybackRate,
    toggleMute,
    getExactCurrentTimeMs,
  };
}
