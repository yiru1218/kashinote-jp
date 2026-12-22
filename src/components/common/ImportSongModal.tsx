//* =========================================================================
//* 🎯 Component: ImportSongModal
//* 📄 Description: 新增歌曲 Modal（貼上 YouTube 連結自動抓歌名、片長與比對逐字/LRCLIB 歌詞）
//* =========================================================================

// #region ⚛️ React Core
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
// #endregion

// #region 📦 Third-party
import { Loader2, Search, Sparkles, Upload, X } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { hasConfiguredApiKey } from "../../services/llmAnalysisService";
import { searchLrcLib, type LrcLibTrack } from "../../services/lrclibService";
import {
  fetchLyricsPlusLyrics,
  mergeWordTimingsIntoLines,
} from "../../services/lyricsPlusService";
import {
  DURATION_MATCH_TOLERANCE_SEC,
  fetchYouTubeDurationSec,
  fetchYouTubeMetadata,
  formatDurationSec,
  isTrackDurationMatched,
  rankTracksByDuration,
} from "../../services/youtubeMetaService";
import { useLearningStore } from "../../store/useLearningStore";
import type { LyricLine, Song } from "../../types/song";
import { parseLyricsInput } from "../../utils/lrcParser";
import { extractYouTubeVideoId } from "../../utils/youtube";
import LrcLibSearchPanel from "./LrcLibSearchPanel";
// #endregion

interface ImportSongModalProps {
  onClose: () => void;
  onCreate: (song: Song, autoAnalyze: boolean) => void;
}

const ImportSongModal = ({ onClose, onCreate }: ImportSongModalProps) => {
  // #region 💾 Local State
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [rawLyrics, setRawLyrics] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [showLrcSearch, setShowLrcSearch] = useState(false);

  const [isAutoFetching, setIsAutoFetching] = useState(false);
  const [autoFetchNotice, setAutoFetchNotice] = useState("");
  const [videoDurationSec, setVideoDurationSec] = useState<number | null>(null);
  const [autoFetchCandidates, setAutoFetchCandidates] = useState<LrcLibTrack[]>([]);
  const [showCandidates, setShowCandidates] = useState(false);
  const [wordSyncLines, setWordSyncLines] = useState<LyricLine[] | null>(null);
  const [autoAnalyzeAfterCreate, setAutoAnalyzeAfterCreate] = useState(false);
  // #endregion

  // #region 🎣 Hooks
  const llmSettings = useLearningStore((state) => state.llmSettings);
  const hasApiKey = hasConfiguredApiKey(llmSettings);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const lastFetchedVideoIdRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const firstInput = modalRef.current?.querySelector<HTMLElement>("input, button");
    firstInput?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      // 關閉 Modal 時作廢並中止進行中的非同步自動抓取
      fetchSeqRef.current += 1;
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, []);
  // #endregion

  // #region 🌐 API Services
  const runAutoFetchFromYouTube = useCallback(
    async (videoId: string) => {
      const seq = fetchSeqRef.current + 1;
      fetchSeqRef.current = seq;
      lastFetchedVideoIdRef.current = videoId;

      fetchAbortRef.current?.abort();
      const controller = new AbortController();
      fetchAbortRef.current = controller;

      setIsAutoFetching(true);
      setErrorMessage("");
      setAutoFetchNotice("正在讀取 YouTube 曲目、片長並比對逐字卡拉 OK 與 LRCLIB 歌詞...");
      setVideoDurationSec(null);
      setAutoFetchCandidates([]);
      setShowCandidates(false);
      setWordSyncLines(null);
      setAutoAnalyzeAfterCreate(false);

      try {
        const [meta, durationSec] = await Promise.all([
          fetchYouTubeMetadata(videoId, controller.signal),
          fetchYouTubeDurationSec(videoId, 4500, controller.signal),
        ]);
        if (fetchSeqRef.current !== seq || controller.signal.aborted) return;

        setTitle(meta.title);
        if (meta.artist) {
          setArtist(meta.artist);
        }
        setVideoDurationSec(durationSec);

        // 並行向 LyricsPlus（逐字卡拉 OK）與 LRCLIB 查詢
        const [lyricsPlusRes, initialLrcTracks] = await Promise.all([
          fetchLyricsPlusLyrics({
            title: meta.title,
            artist: meta.artist,
            durationSec,
            signal: controller.signal,
          }).catch(() => null),
          searchLrcLib(meta.title, { artist: meta.artist, signal: controller.signal }).catch(
            () => []
          ),
        ]);
        if (fetchSeqRef.current !== seq || controller.signal.aborted) return;

        let rawTracks = initialLrcTracks;
        if (rawTracks.length === 0 && meta.artist) {
          rawTracks = await searchLrcLib(meta.title, { signal: controller.signal }).catch(() => []);
          if (fetchSeqRef.current !== seq || controller.signal.aborted) return;
        }

        const rankedTracks = rankTracksByDuration(rawTracks, durationSec);
        setAutoFetchCandidates(rankedTracks);

        // 若 LyricsPlus 查到逐字卡拉 OK 歌詞，優先帶入
        if (lyricsPlusRes && lyricsPlusRes.type === "Word") {
          setWordSyncLines(lyricsPlusRes.lines);
          setRawLyrics(lyricsPlusRes.lrcText);
          setAutoAnalyzeAfterCreate(hasApiKey);
          setAutoFetchNotice(
            `已帶入《${lyricsPlusRes.title || meta.title}》逐字卡拉 OK 歌詞（來源：${lyricsPlusRes.source}，共 ${lyricsPlusRes.lines.length} 句${hasApiKey ? "，已自動勾選建立後分析" : ""}）。`
          );
          return;
        }

        if (rankedTracks.length > 0) {
          const best = rankedTracks[0];
          const lyricsContent = best.syncedLyrics ?? best.plainLyrics ?? "";
          const typeLabel = best.syncedLyrics ? "同步時間軸歌詞" : "純文字歌詞";
          const matched = isTrackDurationMatched(best, durationSec);
          const diffSec =
            durationSec !== null && typeof best.duration === "number"
              ? Math.round(Math.abs(best.duration - durationSec))
              : null;

          if (matched) {
            setRawLyrics(lyricsContent);
            setAutoAnalyzeAfterCreate(hasApiKey);
            setAutoFetchNotice(
              `已帶入《${best.trackName}》${typeLabel}（影片 ${formatDurationSec(durationSec)} / 歌詞 ${formatDurationSec(best.duration)}，時長相符${hasApiKey ? "，已自動勾選建立後分析" : ""}）。`
            );
          } else if (diffSec !== null && diffSec > DURATION_MATCH_TOLERANCE_SEC) {
            setRawLyrics("");
            setAutoAnalyzeAfterCreate(false);
            setShowCandidates(true);
            setAutoFetchNotice(
              `偵測到影片長度為 ${formatDurationSec(durationSec)}，但 LRCLIB 最接近版本為 ${formatDurationSec(best.duration)}（相差 ${diffSec} 秒，超過 ${DURATION_MATCH_TOLERANCE_SEC} 秒門檻），因此未自動帶入；請從下方確認版本或手動貼上歌詞。`
            );
          } else {
            setRawLyrics(lyricsContent);
            setAutoAnalyzeAfterCreate(false);
            setAutoFetchNotice(
              `已帶入《${best.trackName}》（${best.artistName}）${typeLabel}，共找到 ${rankedTracks.length} 個版本。`
            );
          }
        } else if (lyricsPlusRes && lyricsPlusRes.lines.length > 0) {
          setRawLyrics(lyricsPlusRes.lrcText);
          setAutoAnalyzeAfterCreate(hasApiKey);
          setAutoFetchNotice(
            `已從 LyricsPlus（${lyricsPlusRes.source}）帶入《${lyricsPlusRes.title || meta.title}》同步歌詞。`
          );
        } else {
          setAutoAnalyzeAfterCreate(false);
          setAutoFetchNotice(
            `已自動填入歌名與歌手${durationSec ? `（片長 ${formatDurationSec(durationSec)}）` : ""}，但查無現成歌詞；可手動搜尋或直接貼上歌詞。`
          );
        }
      } catch (error) {
        if (fetchSeqRef.current !== seq || controller.signal.aborted) return;
        setAutoFetchNotice(
          error instanceof Error
            ? error.message
            : "無法自動讀取 YouTube 資訊，請手動輸入歌名與歌詞。"
        );
      } finally {
        if (fetchSeqRef.current === seq) {
          setIsAutoFetching(false);
        }
      }
    },
    [hasApiKey]
  );

  useEffect(() => {
    const trimmed = youtubeUrl.trim();
    if (!trimmed) {
      fetchAbortRef.current?.abort();
      lastFetchedVideoIdRef.current = null;
      setAutoFetchNotice("");
      setVideoDurationSec(null);
      setAutoFetchCandidates([]);
      setShowCandidates(false);
      setWordSyncLines(null);
      setAutoAnalyzeAfterCreate(false);
      return;
    }

    const videoId = extractYouTubeVideoId(trimmed);
    if (!videoId || videoId === lastFetchedVideoIdRef.current) return;

    const timer = window.setTimeout(() => {
      void runAutoFetchFromYouTube(videoId);
    }, 300);

    return () => window.clearTimeout(timer);
  }, [youtubeUrl, runAutoFetchFromYouTube]);
  // #endregion

  // #region ⚙️ Logic / Handlers
  const handleManualAutoFetch = () => {
    const videoId = extractYouTubeVideoId(youtubeUrl.trim());
    if (!videoId) {
      setErrorMessage("請先貼上有效的 YouTube 網址或 11 碼影片 ID。");
      return;
    }
    void runAutoFetchFromYouTube(videoId);
  };

  const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const inputEl = event.target;
    const file = inputEl.files?.[0];
    // 重置 input value，允許重複選取同名檔案
    inputEl.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setWordSyncLines(null);
      setRawLyrics(content);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(lrc|srt|txt)$/i, ""));
      }
      setErrorMessage("");
    };
    reader.onerror = () => {
      setErrorMessage("讀取檔案失敗，請確認檔案未受損且為 UTF-8 文字格式。");
    };
    reader.readAsText(file, "utf-8");
  };

  const handleApplyLrcTrack = (track: LrcLibTrack) => {
    const content = track.syncedLyrics ?? track.plainLyrics ?? "";
    setWordSyncLines(null);
    setRawLyrics(content);
    if (!title.trim() && track.trackName) {
      setTitle(track.trackName);
    }
    if (!artist.trim() && track.artistName) {
      setArtist(track.artistName);
    }
    const matched = isTrackDurationMatched(track, videoDurationSec);
    if (matched && hasApiKey) {
      setAutoAnalyzeAfterCreate(true);
    }
    setShowLrcSearch(false);
    setShowCandidates(false);
    setAutoFetchNotice(
      `已套用《${track.trackName}》（${track.artistName}）${track.syncedLyrics ? "同步歌詞" : "純文字歌詞"}${matched ? "（時長相符）" : ""}。`
    );
    setErrorMessage("");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage("請輸入歌名。");
      return;
    }

    const trimmedUrl = youtubeUrl.trim();
    const videoId = trimmedUrl ? extractYouTubeVideoId(trimmedUrl) : undefined;
    if (trimmedUrl && !videoId) {
      setErrorMessage("無法辨識這組 YouTube 網址，請確認格式（例如 https://youtu.be/... 或 watch?v=...）。");
      return;
    }

    const parsedLines = parseLyricsInput(rawLyrics);
    if (!videoId && parsedLines.length === 0) {
      setErrorMessage("請至少提供 YouTube 網址或貼上歌詞內容。");
      return;
    }

    const finalLines = wordSyncLines
      ? mergeWordTimingsIntoLines(parsedLines, wordSyncLines).lines
      : parsedLines;

    const now = new Date().toISOString();
    const newSong: Song = {
      id: `song-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: trimmedTitle,
      artist: artist.trim() || "未填寫歌手",
      youtubeUrl: trimmedUrl || undefined,
      youtubeVideoId: videoId,
      sourceType: "custom",
      createdAt: now,
      updatedAt: now,
      lines: finalLines,
    };

    const shouldAutoAnalyze = autoAnalyzeAfterCreate && hasApiKey && parsedLines.length > 0;
    onCreate(newSong, shouldAutoAnalyze);
    onClose();
  };

  const hasLyricsInput = rawLyrics.trim().length > 0;
  // #endregion

  // #region 🎨 Render UI
  return (
    <div
      id="import-song-backdrop"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-song-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div ref={modalRef} className="modal">
        <div className="modal__header">
          <h2 id="import-song-title" className="modal__title">
            新增歌曲
          </h2>
          <button type="button" className="btn btn--ghost btn--icon" onClick={onClose} aria-label="關閉">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div className="field">
            <label htmlFor="song-youtube-input" className="field__label">
              YouTube 網址或影片 ID（貼上後自動抓取歌名、片長與歌詞）
            </label>
            <div className="input-action-row">
              <input
                id="song-youtube-input"
                type="text"
                className="input"
                placeholder="https://www.youtube.com/watch?v=..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                onClick={handleManualAutoFetch}
                disabled={isAutoFetching || !youtubeUrl.trim()}
              >
                {isAutoFetching ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
                <span>{isAutoFetching ? "抓取中" : "自動抓取"}</span>
              </button>
            </div>
            {autoFetchNotice && (
              <div className="alert" role="status" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                <span>{autoFetchNotice}</span>
                {autoFetchCandidates.length > 1 && (
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => setShowCandidates((prev) => !prev)}
                  >
                    {showCandidates ? "收合版本" : `切換版本 (${autoFetchCandidates.length})`}
                  </button>
                )}
              </div>
            )}
          </div>

          {showCandidates && autoFetchCandidates.length > 0 && (
            <div className="well" style={{ padding: "12px 16px" }}>
              <div className="lrclib-results">
                {autoFetchCandidates.map((track) => {
                  const matched = isTrackDurationMatched(track, videoDurationSec);
                  const diffSec =
                    videoDurationSec !== null && typeof track.duration === "number"
                      ? Math.round(Math.abs(track.duration - videoDurationSec))
                      : null;

                  return (
                    <div key={track.id} className="lrclib-row">
                      <div className="lrclib-row__info">
                        <span className="lrclib-row__title">{track.trackName}</span>
                        <div className="lrclib-row__meta">
                          <span className="field__hint">{track.artistName}</span>
                          {typeof track.duration === "number" && (
                            <span className="tag tag--out num">
                              {formatDurationSec(track.duration)}
                            </span>
                          )}
                          {matched ? (
                            <span className="tag tag--accent-soft">時長相符</span>
                          ) : diffSec !== null && diffSec > DURATION_MATCH_TOLERANCE_SEC ? (
                            <span className="tag tag--out num">差 {diffSec}s</span>
                          ) : null}
                          <span className={track.syncedLyrics ? "tag tag--in" : "tag tag--out"}>
                            {track.syncedLyrics ? "含時間軸" : "純文字"}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn--sm"
                        onClick={() => handleApplyLrcTrack(track)}
                      >
                        套用
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="import-grid">
            <div className="field">
              <label htmlFor="song-title-input" className="field__label">
                歌名
              </label>
              <input
                id="song-title-input"
                type="text"
                className="input"
                placeholder="例如：夜に駆ける"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="song-artist-input" className="field__label">
                歌手（選填）
              </label>
              <input
                id="song-artist-input"
                type="text"
                className="input"
                placeholder="例如：YOASOBI"
                maxLength={80}
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
              />
            </div>
          </div>

          {showLrcSearch && (
            <LrcLibSearchPanel
              defaultTitle={title}
              defaultArtist={artist}
              targetDurationSec={videoDurationSec}
              onSelectTrack={handleApplyLrcTrack}
              onClose={() => setShowLrcSearch(false)}
            />
          )}

          <div className="field">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
              <label htmlFor="song-lyrics-input" className="field__label">
                歌詞內容（純文字、LRC 或 SRT，可先留空）
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => setShowLrcSearch((prev) => !prev)}
                >
                  <Search size={14} />
                  <span>{showLrcSearch ? "收合搜尋" : "手動搜尋 LRCLIB"}</span>
                </button>
                <label className="btn btn--sm" style={{ cursor: "pointer" }}>
                  <Upload size={14} />
                  <span>匯入檔案</span>
                  <input
                    type="file"
                    accept=".lrc,.srt,.txt"
                    onChange={handleFileUpload}
                    className="visually-hidden"
                  />
                </label>
              </div>
            </div>
            <textarea
              id="song-lyrics-input"
              className="textarea"
              placeholder={"可直接貼上日文歌詞，或 LRC 時間軸格式：\n[00:12.50] 朝の光が窓を叩いている\n[00:18.20] 言いそびれた言葉をポケットにしまった"}
              value={rawLyrics}
              onChange={(e) => {
                setWordSyncLines(null);
                setRawLyrics(e.target.value);
              }}
            />
            <span className="field__hint">
              若找不到現成歌詞或時間軸，也可先建立歌曲，之後再補貼歌詞並用「手動打軸」同步播放。
            </span>
          </div>

          {errorMessage && (
            <div className="alert alert--error" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="modal__footer modal__footer--split">
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={autoAnalyzeAfterCreate && hasApiKey && hasLyricsInput}
                disabled={!hasApiKey || !hasLyricsInput || isAutoFetching}
                onChange={(e) => setAutoAnalyzeAfterCreate(e.target.checked)}
              />
              <span>
                建立後自動 LLM 分析
                {!hasApiKey ? "（請先設定 API Key）" : ""}
              </span>
            </label>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button type="button" className="btn" onClick={onClose}>
                取消
              </button>
              <button type="submit" className="btn btn--primary" disabled={isAutoFetching}>
                建立歌曲
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
  // #endregion
};

export default ImportSongModal;
