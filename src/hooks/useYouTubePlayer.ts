import { useCallback, useEffect, useRef, useState } from "react";

interface YouTubePlayerInstance {
  getCurrentTime?: () => number;
  getDuration?: () => number;
  seekTo?: (seconds: number, allowSeekAhead: boolean) => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  setPlaybackRate?: (rate: number) => void;
  mute?: () => void;
  unMute?: () => void;
  isMuted?: () => boolean;
  setSize?: (width: number, height: number) => void;
  destroy?: () => void;
}

interface YouTubePlayerEvent {
  data: number;
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement | string,
    config: {
      width?: string | number;
      height?: string | number;
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: YouTubePlayerEvent) => void;
        onError?: (event: YouTubePlayerEvent) => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState: {
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    ENDED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_API_LOAD_TIMEOUT_MS = 10000;
let apiLoadPromise: Promise<void> | null = null;

function formatYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return "YouTube 影片 ID 格式無效，請確認連結是否正確。";
    case 5:
      return "瀏覽器無法以 HTML5 播放此 YouTube 影片，請嘗試重新整理。";
    case 100:
      return "找不到此 YouTube 影片（可能已被刪除或設為私人）。";
    case 101:
    case 150:
      return "此影片的擁有者已禁止在外部網站嵌入播放，請改貼其他公開 MV 或音訊版本。";
    default:
      return `YouTube 播放器載入失敗（錯誤碼 ${code}）。`;
  }
}

export function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let injectedScript: HTMLScriptElement | null = null;

    const cleanupFailure = (message: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      injectedScript?.remove();
      apiLoadPromise = null;
      reject(new Error(message));
    };

    const timeoutId = window.setTimeout(() => {
      cleanupFailure("載入 YouTube IFrame API 逾時，請確認網路連線或廣告阻擋設定。");
    }, YT_API_LOAD_TIMEOUT_MS);

    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      previousReady?.();
      resolve();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        cleanupFailure("無法載入 YouTube 播放器腳本，請檢查網路或瀏覽器擴充功能。");
      };
      injectedScript = script;
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

export function useYouTubePlayer(videoId?: string) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const isReadyRef = useRef(false);
  const isPlayingRef = useRef(false);
  const playbackRateRef = useRef(1);
  const currentTimeMsRef = useRef(0);
  const pendingSeekRef = useRef<{ targetMs: number; expiresAt: number } | null>(null);
  const timeListenersRef = useRef(new Set<(timeMs: number) => void>());
  const clockAnchorRef = useRef({
    lastRawMs: 0,
    anchorPlayerMs: 0,
    anchorPerfNow: 0,
    lastRenderedMs: 0,
  });

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  // 僅在暫停、切歌或主動 seek 時更新的低頻時間，避免播放中 20fps 全頁重渲染
  const [settledTimeMs, setSettledTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);

  const notifyTimeListeners = useCallback((nextMs: number) => {
    currentTimeMsRef.current = nextMs;
    timeListenersRef.current.forEach((listener) => {
      listener(nextMs);
    });
  }, []);

  const subscribeTime = useCallback((listener: (timeMs: number) => void) => {
    timeListenersRef.current.add(listener);
    return () => {
      timeListenersRef.current.delete(listener);
    };
  }, []);

  const getSnapshotTimeMs = useCallback(() => currentTimeMsRef.current, []);

  // 在 seekTo 後短暫忽略 YouTube 尚未切換完成前仍回報的舊時間，避免切換上下句時彈回原句或卡頓
  const acceptRawTimeMs = useCallback((rawMs: number, now: number): number | null => {
    const pending = pendingSeekRef.current;
    if (!pending) return rawMs;
    if (now >= pending.expiresAt) {
      pendingSeekRef.current = null;
      return rawMs;
    }
    if (Math.abs(rawMs - pending.targetMs) <= 1200) {
      pendingSeekRef.current = null;
      return rawMs;
    }
    return null;
  }, []);

  useEffect(() => {
    let cancelled = false;

    const resetRefs = () => {
      isReadyRef.current = false;
      isPlayingRef.current = false;
      pendingSeekRef.current = null;
      clockAnchorRef.current = {
        lastRawMs: 0,
        anchorPlayerMs: 0,
        anchorPerfNow: 0,
        lastRenderedMs: 0,
      };
      notifyTimeListeners(0);
    };

    resetRefs();
    setSettledTimeMs(0);
    setPlayerError(null);

    if (!videoId || !containerRef.current) {
      setIsReady(false);
      setIsPlaying(false);
      setDurationMs(0);
      setPlaybackRateState(1);
      playbackRateRef.current = 1;
      setIsMuted(false);
      return;
    }

    const mountNode = document.createElement("div");
    containerRef.current.innerHTML = "";
    containerRef.current.appendChild(mountNode);

    const syncPlayerSize = () => {
      const container = containerRef.current;
      const player = playerRef.current;
      if (!container || !player || typeof player.setSize !== "function") return;
      const rect = container.getBoundingClientRect();
      if (rect.width >= 32 && rect.height >= 32) {
        player.setSize(Math.round(rect.width), Math.round(rect.height));
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (!cancelled && isReadyRef.current) {
          syncPlayerSize();
        }
      });
      resizeObserver.observe(containerRef.current);
    }

    loadYouTubeIframeApi()
      .then(() => {
        if (cancelled || !window.YT?.Player) return;

        playerRef.current?.destroy?.();
        playerRef.current = new window.YT.Player(mountNode, {
          width: "100%",
          height: "100%",
          videoId,
          playerVars: {
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              isReadyRef.current = true;
              setIsReady(true);
              setPlayerError(null);
              syncPlayerSize();

              const player = playerRef.current;
              const rawDur = player?.getDuration?.();
              if (typeof rawDur === "number" && Number.isFinite(rawDur) && rawDur > 0) {
                setDurationMs(Math.round(rawDur * 1000));
              }
              setIsMuted(Boolean(player?.isMuted?.()));

              // 切歌後若使用者先前切換過倍速，同步套用至新播放器
              if (playbackRateRef.current !== 1) {
                try {
                  player?.setPlaybackRate?.(playbackRateRef.current);
                } catch {
                  // 忽略不支援的倍速
                }
              }
            },
            onStateChange: (event) => {
              if (cancelled || !window.YT) return;
              const bufferingState = window.YT.PlayerState.BUFFERING ?? 3;
              const isBuffering = event.data === bufferingState;

              // 切句 seek 期間 YouTube 會短暫觸發 BUFFERING，維持播放狀態不中斷 rAF 與 UI
              if (isBuffering && (isPlayingRef.current || pendingSeekRef.current !== null)) {
                return;
              }

              const playingNow = event.data === window.YT.PlayerState.PLAYING;
              isPlayingRef.current = playingNow;
              setIsPlaying(playingNow);

              const player = playerRef.current;
              const rawSec = player?.getCurrentTime?.();
              if (typeof rawSec === "number" && Number.isFinite(rawSec)) {
                const now = performance.now();
                const acceptedMs = acceptRawTimeMs(Math.round(rawSec * 1000), now);
                if (acceptedMs !== null) {
                  clockAnchorRef.current = {
                    lastRawMs: acceptedMs,
                    anchorPlayerMs: acceptedMs,
                    anchorPerfNow: now,
                    lastRenderedMs: acceptedMs,
                  };
                  notifyTimeListeners(acceptedMs);
                  if (!playingNow) {
                    setSettledTimeMs(acceptedMs);
                  }
                }
              }

              const rawDur = player?.getDuration?.();
              if (typeof rawDur === "number" && Number.isFinite(rawDur) && rawDur > 0) {
                setDurationMs(Math.round(rawDur * 1000));
              }
            },
            onError: (event) => {
              if (cancelled) return;
              isPlayingRef.current = false;
              setIsPlaying(false);
              setPlayerError(formatYouTubeError(event.data));
            },
          },
        });
      })
      .catch((error) => {
        if (cancelled) return;
        setPlayerError(
          error instanceof Error ? error.message : "無法初始化 YouTube 播放器，請稍後再試。"
        );
      });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      resizeObserver = null;
      try {
        playerRef.current?.destroy?.();
      } catch {
        // 忽略卸載時錯誤
      }
      playerRef.current = null;
      resetRefs();
      setIsReady(false);
      setIsPlaying(false);
      setDurationMs(0);
    };
  }, [videoId, acceptRawTimeMs, notifyTimeListeners]);

  // 高頻時間輪詢僅派發給外部訂閱者（不觸發 Hook 宿主元件重渲染）
  useEffect(() => {
    if (!isReady || !isPlaying) return;

    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !isReadyRef.current || typeof player.getCurrentTime !== "function") return;
      const seconds = player.getCurrentTime();
      if (typeof seconds === "number" && Number.isFinite(seconds)) {
        const acceptedMs = acceptRawTimeMs(Math.round(seconds * 1000), performance.now());
        if (acceptedMs !== null) {
          notifyTimeListeners(acceptedMs);
        }
      }
    }, 60);

    return () => window.clearInterval(timer);
  }, [isReady, isPlaying, acceptRawTimeMs, notifyTimeListeners]);

  const seekTo = useCallback(
    (ms: number, autoPlay = false) => {
      const player = playerRef.current;
      if (!player || !isReadyRef.current || typeof player.seekTo !== "function") return;
      const safeSeconds = Math.max(0, ms / 1000);
      const targetMs = Math.round(safeSeconds * 1000);
      const now = performance.now();
      pendingSeekRef.current = {
        targetMs,
        expiresAt: now + 800,
      };
      player.seekTo(safeSeconds, true);
      clockAnchorRef.current = {
        lastRawMs: targetMs,
        anchorPlayerMs: targetMs,
        anchorPerfNow: now,
        lastRenderedMs: targetMs,
      };
      notifyTimeListeners(targetMs);
      setSettledTimeMs(targetMs);
      if (autoPlay) {
        player.playVideo?.();
      }
    },
    [notifyTimeListeners]
  );

  const togglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current) return;
    if (isPlayingRef.current) {
      player.pauseVideo?.();
    } else {
      player.playVideo?.();
    }
  }, []);

  const play = useCallback(() => {
    if (!isReadyRef.current) return;
    playerRef.current?.playVideo?.();
  }, []);

  const pause = useCallback(() => {
    if (!isReadyRef.current) return;
    playerRef.current?.pauseVideo?.();
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const player = playerRef.current;
    playbackRateRef.current = rate;
    setPlaybackRateState(rate);
    if (!player || !isReadyRef.current) return;
    try {
      player.setPlaybackRate?.(rate);
    } catch {
      // 部分瀏覽器不支援特定倍速時靜默略過
    }
  }, []);

  const toggleMute = useCallback(() => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current) return;
    setIsMuted((prev) => {
      if (prev) {
        player.unMute?.();
        return false;
      }
      player.mute?.();
      return true;
    });
  }, []);

  const getExactCurrentTimeMs = useCallback((): number => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current || typeof player.getCurrentTime !== "function") {
      return currentTimeMsRef.current;
    }
    const seconds = player.getCurrentTime();
    return typeof seconds === "number" && Number.isFinite(seconds)
      ? Math.round(seconds * 1000)
      : currentTimeMsRef.current;
  }, []);

  // 透過單調平滑時鐘插值補足 YouTube IFrame getCurrentTime() 更新間隙與回報抖動，供 60fps 卡拉 OK 掃描使用
  const getInterpolatedTimeMs = useCallback((): number => {
    const player = playerRef.current;
    const state = clockAnchorRef.current;
    if (!player || !isReadyRef.current || typeof player.getCurrentTime !== "function") {
      return state.lastRenderedMs;
    }

    const seconds = player.getCurrentTime();
    if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
      return state.lastRenderedMs;
    }

    const rawMs = seconds * 1000;
    const now = performance.now();

    const acceptedRawMs = acceptRawTimeMs(rawMs, now);
    if (acceptedRawMs === null) {
      return state.anchorPlayerMs;
    }

    if (!isPlayingRef.current) {
      state.lastRawMs = acceptedRawMs;
      state.anchorPlayerMs = acceptedRawMs;
      state.anchorPerfNow = now;
      state.lastRenderedMs = acceptedRawMs;
      return acceptedRawMs;
    }

    const elapsed = Math.min(300, Math.max(0, now - state.anchorPerfNow));
    const predictedMs = state.anchorPlayerMs + elapsed * playbackRateRef.current;

    if (Math.abs(acceptedRawMs - state.lastRawMs) >= 1) {
      state.lastRawMs = acceptedRawMs;
      const drift = acceptedRawMs - predictedMs;

      if (Math.abs(drift) > 400) {
        state.anchorPlayerMs = acceptedRawMs;
        state.anchorPerfNow = now;
        state.lastRenderedMs = acceptedRawMs;
        return acceptedRawMs;
      }

      const blendFactor = drift > 0 ? (drift > 80 ? 1 : 0.65) : 0.2;
      const blendedMs = predictedMs + drift * blendFactor;
      const monotonicMs = Math.max(state.lastRenderedMs, blendedMs);
      state.anchorPlayerMs = monotonicMs;
      state.anchorPerfNow = now;
      state.lastRenderedMs = monotonicMs;
      return monotonicMs;
    }

    const monotonicMs = Math.max(state.lastRenderedMs, predictedMs);
    state.lastRenderedMs = monotonicMs;
    return monotonicMs;
  }, [acceptRawTimeMs]);

  return {
    containerRef,
    isReady,
    isPlaying,
    settledTimeMs,
    durationMs,
    playbackRate,
    isMuted,
    playerError,
    subscribeTime,
    getSnapshotTimeMs,
    seekTo,
    togglePlay,
    play,
    pause,
    setPlaybackRate,
    toggleMute,
    getExactCurrentTimeMs,
    getInterpolatedTimeMs,
  };
}
