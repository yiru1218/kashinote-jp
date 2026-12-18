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

/**
 * 透過 LRCLIB 公開 API 搜尋歌詞（免 API Key，優先排序有時間軸的同步歌詞）
 */
export async function searchLrcLib(
  query: string,
  options?: { artist?: string }
): Promise<LrcLibTrack[]> {
  const trimmedQuery = query.trim();
  const trimmedArtist = options?.artist?.trim() ?? "";

  if (!trimmedQuery && !trimmedArtist) {
    throw new Error("請輸入歌名或歌手關鍵字。");
  }

  const combinedQuery = [trimmedQuery, trimmedArtist].filter(Boolean).join(" ");
  const url = `${LRCLIB_SEARCH_ENDPOINT}?q=${encodeURIComponent(combinedQuery)}`;

  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`LRCLIB 搜尋失敗（HTTP ${response.status}），請稍後再試。`);
  }

  const data = (await response.json()) as LrcLibTrack[];
  if (!Array.isArray(data)) return [];

  // 過濾掉沒有任何歌詞內容或純演奏曲，並將有 syncedLyrics 的結果排在前面
  return data
    .filter((item) => !item.instrumental && (item.syncedLyrics || item.plainLyrics))
    .sort((a, b) => {
      const aSynced = a.syncedLyrics ? 1 : 0;
      const bSynced = b.syncedLyrics ? 1 : 0;
      return bSynced - aSynced;
    })
    .slice(0, 12);
}
