export interface LrcLibTrack {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const LRCLIB_SEARCH_ENDPOINT = "https://lrclib.net/api/search";
const LRCLIB_TIMEOUT_MS = 12000;

/**
 * 透過 LRCLIB 公開 API 搜尋歌詞（免 API Key，優先排序有時間軸的同步歌詞）
 */
export async function searchLrcLib(
  query: string,
  options?: { artist?: string; signal?: AbortSignal }
): Promise<LrcLibTrack[]> {
  const trimmedQuery = query.trim();
  const trimmedArtist = options?.artist?.trim() ?? "";

  if (!trimmedQuery && !trimmedArtist) {
    throw new Error("請輸入歌名或歌手關鍵字。");
  }

  const combinedQuery = [trimmedQuery, trimmedArtist].filter(Boolean).join(" ");
  const url = `${LRCLIB_SEARCH_ENDPOINT}?q=${encodeURIComponent(combinedQuery)}`;

  const controller = new AbortController();
  const externalSignal = options?.signal;
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timeoutId = window.setTimeout(() => controller.abort(), LRCLIB_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`LRCLIB 搜尋失敗（HTTP ${response.status}），請稍後再試。`);
    }

    const data: unknown = await response.json();
    if (!Array.isArray(data)) return [];

    // 過濾掉非合法結構、純演奏曲或無歌詞結果，並將有 syncedLyrics 的結果排在前面
    return data
      .filter((item): item is LrcLibTrack => {
        if (!item || typeof item !== "object") return false;
        const candidate = item as Partial<LrcLibTrack>;
        if (typeof candidate.id !== "number" || typeof candidate.trackName !== "string") {
          return false;
        }
        return !candidate.instrumental && Boolean(candidate.syncedLyrics || candidate.plainLyrics);
      })
      .sort((a, b) => {
        const aSynced = a.syncedLyrics ? 1 : 0;
        const bSynced = b.syncedLyrics ? 1 : 0;
        return bSynced - aSynced;
      })
      .slice(0, 25);
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
