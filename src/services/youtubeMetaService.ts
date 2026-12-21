import { loadYouTubeIframeApi } from "../hooks/useYouTubePlayer";
import type { LrcLibTrack } from "./lrclibService";

interface YouTubeTrackMeta {
  rawTitle: string;
  title: string;
  artist: string;
}

export const DURATION_MATCH_TOLERANCE_SEC = 5;
const OEMBED_TIMEOUT_MS = 8000;

const NOISE_PHRASE_PATTERN =
  /\b(official\s*music\s*video|official\s*video|official\s*audio|official\s*lyric\s*video|lyric\s*video|music\s*video|full\s*ver\.?|tv\s*size|short\s*ver\.?|mv|pv|hd|4k)\b/gi;

const NOISE_BRACKET_PATTERN =
  /[(\[【（][^)\]】）]*(official|music\s*video|lyric|audio|mv|pv|full|ver\.?|cover|live|アニメ|主題歌|op|ed|公式)[^)\]】）]*[)\]】）]/gi;

function cleanChannelName(rawAuthor: string): string {
  return rawAuthor
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/\s*(Official\s*YouTube\s*Channel|Official\s*Channel|Official|VEVO|公式チャンネル|公式)$/i, "")
    .trim();
}

function cleanTextSegment(input: string): string {
  return input
    .replace(NOISE_BRACKET_PATTERN, " ")
    .replace(NOISE_PHRASE_PATTERN, " ")
    .replace(/\s*[|/／]\s*$/g, "")
    .replace(/^\s*[|/／]\s*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * 解析日本 MV 常見標題格式，例如：
 * - YOASOBI「夜に駆ける」 Official Music Video
 * - 米津玄師 - KICK BACK / Kenshi Yonezu
 */
export function parseYouTubeMusicTitle(rawTitle: string, rawAuthor: string): YouTubeTrackMeta {
  const fallbackArtist = cleanChannelName(rawAuthor);
  // 先清除外層雜訊括號，避免誤將前綴宣傳標籤當作歌名
  const denoisedTitle = rawTitle.replace(NOISE_BRACKET_PATTERN, " ").replace(/\s{2,}/g, " ").trim();
  const cleanedFull = cleanTextSegment(denoisedTitle);

  // 1. 優先偵測日式書名號「...」或『...』
  const jpQuoteMatch = denoisedTitle.match(/^([^「『]*)[「『]([^」』]+)[」』]/);
  if (jpQuoteMatch) {
    const beforeQuote = cleanTextSegment(jpQuoteMatch[1]).replace(/[-–—:：]+$/, "").trim();
    const insideQuote = cleanTextSegment(jpQuoteMatch[2]);
    if (insideQuote) {
      return {
        rawTitle,
        title: insideQuote,
        artist: beforeQuote || fallbackArtist,
      };
    }
  }

  // 2. 偵測 "歌手 - 歌名" 格式
  const dashMatch = cleanedFull.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = dashMatch[2].split(/\s*[/／|]\s*/)[0].trim();
    if (left && right) {
      return {
        rawTitle,
        title: right,
        artist: left,
      };
    }
  }

  // 3. 其餘情況直接以清洗後標題為歌名，頻道名為歌手
  const primaryTitle = cleanedFull.split(/\s*[/／|]\s*/)[0].trim() || rawTitle.trim();
  return {
    rawTitle,
    title: primaryTitle,
    artist: fallbackArtist,
  };
}

/**
 * 透過公開 oEmbed API 取得 YouTube 影片標題與頻道名（免 API Key）
 */
export async function fetchYouTubeMetadata(
  videoId: string,
  signal?: AbortSignal
): Promise<YouTubeTrackMeta> {
  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const endpoints = [
    `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
    `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
  ];

  let lastError: Error | null = null;
  for (const endpoint of endpoints) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timeoutId = window.setTimeout(() => controller.abort(), OEMBED_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) {
        lastError = new Error(`HTTP ${response.status}`);
        continue;
      }
      const data = (await response.json()) as {
        title?: string;
        author_name?: string;
        error?: string;
      };
      if (data.error || !data.title) {
        lastError = new Error(data.error || "無法取得影片標題");
        continue;
      }
      return parseYouTubeMusicTitle(data.title, data.author_name ?? "");
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error instanceof Error ? error : new Error("網路連線失敗");
    } finally {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  throw new Error(
    `無法自動讀取 YouTube 影片資訊（${lastError?.message ?? "未知錯誤"}），請改為手動輸入歌名。`
  );
}

/**
 * 透過 YouTube IFrame API 在背景讀取影片總長度（秒），免 API Key；含完整逾時與取消保護
 */
export async function fetchYouTubeDurationSec(
  videoId: string,
  timeoutMs = 4500,
  signal?: AbortSignal
): Promise<number | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  if (signal?.aborted) return null;

  const deadline = Date.now() + timeoutMs;

  // 將 loadYouTubeIframeApi 納入逾時保護，避免網路阻擋時永久卡死匯入流程
  try {
    await Promise.race([
      loadYouTubeIframeApi(),
      new Promise<never>((_, reject) => {
        const onAbort = () => {
          window.clearTimeout(t);
          reject(new Error("aborted"));
        };
        const t = window.setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          reject(new Error("timeout"));
        }, timeoutMs);
        signal?.addEventListener("abort", onAbort, { once: true });
      }),
    ]);
  } catch {
    return null;
  }

  if (signal?.aborted) return null;
  const ytApi = window.YT;
  const remainingMs = Math.max(800, deadline - Date.now());
  if (!ytApi?.Player) return null;

  return new Promise<number | null>((resolve) => {
    const host = document.createElement("div");
    host.style.position = "fixed";
    host.style.left = "-9999px";
    host.style.top = "-9999px";
    host.style.width = "1px";
    host.style.height = "1px";
    host.style.opacity = "0";
    host.style.pointerEvents = "none";
    document.body.appendChild(host);

    const mountNode = document.createElement("div");
    host.appendChild(mountNode);

    let settled = false;
    let player: { getDuration?: () => number; destroy?: () => void } | null = null;

    const cleanup = (result: number | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      try {
        player?.destroy?.();
      } catch {
        // 忽略清理階段錯誤
      }
      host.remove();
      resolve(result);
    };

    const onAbort = () => cleanup(null);
    signal?.addEventListener("abort", onAbort, { once: true });

    const timer = window.setTimeout(() => cleanup(null), remainingMs);

    try {
      player = new ytApi.Player(mountNode, {
        videoId,
        playerVars: {
          autoplay: 0,
          controls: 0,
          playsinline: 1,
        },
        events: {
          onReady: () => {
            const rawDuration = player?.getDuration?.();
            if (typeof rawDuration === "number" && Number.isFinite(rawDuration) && rawDuration > 0) {
              cleanup(Math.round(rawDuration));
            } else {
              cleanup(null);
            }
          },
          onError: () => cleanup(null),
        },
      });
    } catch {
      cleanup(null);
    }
  });
}

/**
 * 依 YouTube 影片長度排序 LRCLIB 候選曲目（優先含同步時間軸且時長誤差最小者）
 */
export function rankTracksByDuration(
  tracks: LrcLibTrack[],
  videoDurationSec: number | null
): LrcLibTrack[] {
  if (videoDurationSec === null) return tracks;

  return [...tracks].sort((a, b) => {
    const diffA = typeof a.duration === "number" ? Math.abs(a.duration - videoDurationSec) : Number.POSITIVE_INFINITY;
    const diffB = typeof b.duration === "number" ? Math.abs(b.duration - videoDurationSec) : Number.POSITIVE_INFINITY;

    const matchA = diffA <= DURATION_MATCH_TOLERANCE_SEC ? 1 : 0;
    const matchB = diffB <= DURATION_MATCH_TOLERANCE_SEC ? 1 : 0;
    if (matchA !== matchB) return matchB - matchA;

    const syncedA = a.syncedLyrics ? 1 : 0;
    const syncedB = b.syncedLyrics ? 1 : 0;
    if (matchA === 1 && syncedA !== syncedB) return syncedB - syncedA;

    if (diffA !== diffB) return diffA - diffB;
    return syncedB - syncedA;
  });
}

export function isTrackDurationMatched(
  track: LrcLibTrack,
  videoDurationSec: number | null
): boolean {
  if (videoDurationSec === null || typeof track.duration !== "number") return false;
  return Math.abs(track.duration - videoDurationSec) <= DURATION_MATCH_TOLERANCE_SEC;
}

export function formatDurationSec(seconds?: number | null): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return "--:--";
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}
