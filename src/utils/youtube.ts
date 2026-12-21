const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const YOUTUBE_DOMAIN_WITHOUT_PROTOCOL =
  /^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\//i;

/**
 * 從 YouTube 網址或影片 ID 擷取 11 碼 Video ID
 */
export function extractYouTubeVideoId(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  if (VIDEO_ID_PATTERN.test(trimmed)) {
    return trimmed;
  }

  const candidateUrl = YOUTUBE_DOMAIN_WITHOUT_PROTOCOL.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;

  try {
    const url = new URL(candidateUrl);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      return id && VIDEO_ID_PATTERN.test(id) ? id : undefined;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const vParam = url.searchParams.get("v");
      if (vParam && VIDEO_ID_PATTERN.test(vParam)) return vParam;

      const parts = url.pathname.split("/").filter(Boolean);
      const pathIndex = parts.findIndex(
        (p) => p === "embed" || p === "shorts" || p === "live" || p === "v"
      );
      if (pathIndex >= 0 && parts[pathIndex + 1]) {
        const id = parts[pathIndex + 1];
        return VIDEO_ID_PATTERN.test(id) ? id : undefined;
      }
    }
  } catch {
    return undefined;
  }

  return undefined;
}

/**
 * 將毫秒格式化為 mm:ss
 */
export function formatTimeMs(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return "--:--";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
