//* =========================================================================
//* 🎯 Component: LrcLibSearchPanel
//* 📄 Description: LRCLIB 公開歌詞庫搜尋與一鍵套用面板
//* =========================================================================

// #region ⚛️ React Core
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
// #endregion

// #region 📦 Third-party
import { Search, X } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { searchLrcLib, type LrcLibTrack } from "../../services/lrclibService";
import {
  DURATION_MATCH_TOLERANCE_SEC,
  formatDurationSec,
  isTrackDurationMatched,
  rankTracksByDuration,
} from "../../services/youtubeMetaService";
// #endregion

interface LrcLibSearchPanelProps {
  title?: string;
  defaultTitle?: string;
  defaultArtist?: string;
  targetDurationSec?: number | null;
  autoSearch?: boolean;
  requireSynced?: boolean;
  onSelectTrack: (track: LrcLibTrack) => void;
  onClose?: () => void;
}

const LrcLibSearchPanel = ({
  title = "從 LRCLIB 搜尋歌詞",
  defaultTitle = "",
  defaultArtist = "",
  targetDurationSec = null,
  autoSearch = false,
  requireSynced = false,
  onSelectTrack,
  onClose,
}: LrcLibSearchPanelProps) => {
  // #region 💾 Local State
  const [query, setQuery] = useState(
    [defaultTitle.trim(), defaultArtist.trim()].filter(Boolean).join(" ")
  );
  const [results, setResults] = useState<LrcLibTrack[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  // #endregion

  // #region 🎣 Hooks
  const searchSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const rankedResults = useMemo(
    () => rankTracksByDuration(results, targetDurationSec).slice(0, 12),
    [results, targetDurationSec]
  );

  useEffect(() => {
    return () => {
      searchSeqRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);
  // #endregion

  // #region 🌐 API Services
  const runSearch = useCallback(async (overrideQuery?: string) => {
    const trimmed = (overrideQuery ?? query).trim();
    if (!trimmed) {
      setErrorMessage("請輸入歌名或歌手關鍵字。");
      return;
    }

    const seq = searchSeqRef.current + 1;
    searchSeqRef.current = seq;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage("");
    setIsLoading(true);
    setHasSearched(true);

    try {
      const tracks = await searchLrcLib(trimmed, { signal: controller.signal });
      if (searchSeqRef.current !== seq || controller.signal.aborted) return;
      setResults(tracks);
    } catch (error) {
      if (searchSeqRef.current !== seq || controller.signal.aborted) return;
      setErrorMessage(
        error instanceof Error ? error.message : "搜尋時發生未知錯誤。"
      );
      setResults([]);
    } finally {
      if (searchSeqRef.current === seq) {
        setIsLoading(false);
      }
    }
  }, [query]);

  const runSearchRef = useRef(runSearch);
  runSearchRef.current = runSearch;

  useEffect(() => {
    if (!autoSearch) return;
    const initialQuery = [defaultTitle.trim(), defaultArtist.trim()].filter(Boolean).join(" ");
    if (!initialQuery) return;
    void runSearchRef.current(initialQuery);
  }, [autoSearch, defaultTitle, defaultArtist]);
  // #endregion

  // #region ⚙️ Logic / Handlers
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void runSearch();
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="lrclib-search-panel" className="well lrclib-panel">
      <div className="lrclib-panel__header">
        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span className="section-heading__title">{title}</span>
          {targetDurationSec !== null && targetDurationSec > 0 && (
            <span className="tag tag--out num">
              依片長 {formatDurationSec(targetDurationSec)} 排序
            </span>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            className="btn btn--sm btn--ghost btn--icon"
            onClick={onClose}
            aria-label="關閉搜尋面板"
          >
            <X size={14} />
          </button>
        )}
      </div>

      <div className="lrclib-panel__form">
        <input
          type="search"
          className="input"
          aria-label="搜尋 LRCLIB 歌詞關鍵字"
          placeholder="輸入歌名或歌手（例如：Lemon 米津玄師）"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => void runSearch()}
          disabled={isLoading}
        >
          <Search size={14} />
          <span>{isLoading ? "搜尋中" : "搜尋"}</span>
        </button>
      </div>

      {errorMessage && (
        <div className="alert alert--error" role="alert">
          {errorMessage}
        </div>
      )}

      {isLoading ? (
        <div className="lrclib-panel__loading" aria-busy="true">
          <div className="skeleton-line skeleton-line--med" />
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-line--short" />
        </div>
      ) : hasSearched && results.length === 0 && !errorMessage ? (
        <p className="field__hint">
          找不到符合的歌詞。可以試著改用日文原名、羅馬字或只搜歌名，找不到再手動貼上。
        </p>
      ) : rankedResults.length > 0 ? (
        <div className="ruled lrclib-results">
          {rankedResults.map((track, idx) => {
            const matched = isTrackDurationMatched(track, targetDurationSec);
            const diffSec =
              targetDurationSec !== null && typeof track.duration === "number"
                ? Math.round(Math.abs(track.duration - targetDurationSec))
                : null;

            return (
              <div key={track.id} className="lrclib-row">
                <div className="lrclib-row__info">
                  <div className="lrclib-row__title">{track.trackName}</div>
                  <div className="field__hint">
                    {track.artistName}
                    {track.albumName ? ` / ${track.albumName}` : ""}
                  </div>
                </div>

                <div className="lrclib-row__meta">
                  {track.duration !== undefined && (
                    <span className="tag tag--out num">
                      {formatDurationSec(track.duration)}
                    </span>
                  )}
                  {targetDurationSec !== null &&
                    (idx === 0 && diffSec !== null ? (
                      <span className="tag tag--accent-soft">
                        {matched ? "最接近" : `最接近 · 差 ${diffSec}s`}
                      </span>
                    ) : matched ? (
                      <span className="tag tag--accent-soft">時長相符</span>
                    ) : diffSec !== null && diffSec > DURATION_MATCH_TOLERANCE_SEC ? (
                      <span className="tag tag--out num">差 {diffSec}s</span>
                    ) : null)}
                  <span className={track.syncedLyrics ? "tag tag--in" : "tag tag--out"}>
                    {track.syncedLyrics ? "同步 LRC" : "純文字"}
                  </span>
                  <button
                    type="button"
                    className="btn btn--sm"
                    disabled={requireSynced && !track.syncedLyrics}
                    title={
                      requireSynced && !track.syncedLyrics
                        ? "此版本為純文字，不含時間軸"
                        : undefined
                    }
                    onClick={() => onSelectTrack(track)}
                  >
                    套用
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
  // #endregion
};

export default LrcLibSearchPanel;
