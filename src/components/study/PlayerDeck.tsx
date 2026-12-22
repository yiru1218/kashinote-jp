//* =========================================================================
//* 🎯 Component: PlayerDeck
//* 📄 Description: YouTube 播放器面板（隔離高頻進度條狀態、倍速、純音訊收合、換句微調與快速綁定）
//* =========================================================================

// #region ⚛️ React Core
import {
  memo,
  useEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
// #endregion

// #region 📦 Third-party
import { Crosshair, Disc3, Minus, Pause, Play, Plus, Video, VideoOff, Volume2, VolumeX } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { formatTimeMs } from "../../utils/youtube";
// #endregion

interface PlayerDeckProps {
  youtubeVideoId?: string;
  containerRef: RefObject<HTMLDivElement | null>;
  isReady: boolean;
  isPlaying: boolean;
  durationMs: number;
  playbackRate: number;
  isMuted: boolean;
  playerError: string | null;
  isVideoCollapsed: boolean;
  isSyncMode: boolean;
  syncedCount: number;
  syncOffsetMs: number;
  quickYoutubeUrl: string;
  youtubeError: string;
  subscribeTime: (listener: (timeMs: number) => void) => () => void;
  getSnapshotTimeMs: () => number;
  onSeekTo: (ms: number) => void;
  onTogglePlay: () => void;
  onCyclePlaybackRate: () => void;
  onToggleVideoCollapsed: () => void;
  onToggleMute: () => void;
  onClearTimestamps: () => void;
  onSetSyncOffset: (offsetMs: number) => void;
  onResetSyncOffset: () => void;
  onAlignFirstLine?: () => void;
  firstSyncedLineText?: string;
  onQuickYoutubeUrlChange: (value: string) => void;
  onAttachYouTube: () => void;
}

const formatSyncOffsetInput = (offsetMs: number): string => {
  if (offsetMs === 0) return "0.0";
  const sign = offsetMs > 0 ? "+" : "-";
  return `${sign}${(Math.abs(offsetMs) / 1000).toFixed(1)}`;
};

const PlayerDeck = memo(({
  youtubeVideoId,
  containerRef,
  isReady,
  isPlaying,
  durationMs,
  playbackRate,
  isMuted,
  playerError,
  isVideoCollapsed,
  isSyncMode,
  syncedCount,
  syncOffsetMs,
  quickYoutubeUrl,
  youtubeError,
  subscribeTime,
  getSnapshotTimeMs,
  onSeekTo,
  onTogglePlay,
  onCyclePlaybackRate,
  onToggleVideoCollapsed,
  onToggleMute,
  onClearTimestamps,
  onSetSyncOffset,
  onResetSyncOffset,
  onAlignFirstLine,
  firstSyncedLineText,
  onQuickYoutubeUrlChange,
  onAttachYouTube,
}: PlayerDeckProps) => {
  // #region 💾 Local State
  const [offsetDraft, setOffsetDraft] = useState(() => formatSyncOffsetInput(syncOffsetMs));
  // #endregion

  // #region 🎣 Hooks
  // 僅在此子元件訂閱高頻播放時間，避免牽動整頁 StudyWorkbench 與歌詞清單重渲染
  const currentTimeMs = useSyncExternalStore(
    subscribeTime,
    getSnapshotTimeMs,
    getSnapshotTimeMs
  );

  useEffect(() => {
    setOffsetDraft(formatSyncOffsetInput(syncOffsetMs));
  }, [syncOffsetMs]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const progressPct =
    durationMs > 0 ? Math.min(100, Math.max(0, (currentTimeMs / durationMs) * 100)) : 0;

  const handleAttachSubmit = (event: FormEvent) => {
    event.preventDefault();
    onAttachYouTube();
  };

  const commitOffsetDraft = () => {
    const cleaned = offsetDraft.trim().replace(/s$/i, "");
    const parsedSec = Number.parseFloat(cleaned);
    if (!Number.isFinite(parsedSec)) {
      setOffsetDraft(formatSyncOffsetInput(syncOffsetMs));
      return;
    }
    const clampedMs = Math.max(-60000, Math.min(60000, Math.round(parsedSec * 1000)));
    onSetSyncOffset(clampedMs);
    setOffsetDraft(formatSyncOffsetInput(clampedMs));
  };

  const stepSyncOffset = (deltaMs: number) => {
    const nextMs = Math.max(-60000, Math.min(60000, syncOffsetMs + deltaMs));
    onSetSyncOffset(nextMs);
  };

  const handleOffsetKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitOffsetDraft();
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOffsetDraft(formatSyncOffsetInput(syncOffsetMs));
      event.currentTarget.blur();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      stepSyncOffset(100);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      stepSyncOffset(-100);
    }
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <section id="player-deck-root" className="stage-player" aria-label="YouTube 播放器">
      <div className={isVideoCollapsed ? "player-deck player-deck--collapsed" : "player-deck"}>
        {youtubeVideoId ? (
          <>
            <div className={isVideoCollapsed ? "player-frame player-frame--collapsed" : "player-frame"}>
              <div ref={containerRef} />
            </div>

            {playerError && (
              <div className="alert alert--error" role="alert" style={{ margin: "10px 12px 0" }}>
                {playerError}
              </div>
            )}

            <div className="player-controls-panel">
              <div className="player-scrubber-row">
                <span className="player-time num">{formatTimeMs(currentTimeMs)}</span>
                <input
                  type="range"
                  className="player-scrubber"
                  min={0}
                  max={durationMs > 0 ? durationMs : 100}
                  step={250}
                  value={durationMs > 0 ? Math.min(currentTimeMs, durationMs) : 0}
                  disabled={!isReady || durationMs <= 0}
                  aria-label="播放進度"
                  style={{ "--seek-pct": `${progressPct}%` } as CSSProperties}
                  onChange={(e) => onSeekTo(Number(e.target.value))}
                />
                <span className="player-time num">
                  {durationMs > 0 ? formatTimeMs(durationMs) : isReady ? "--:--" : "載入中"}
                </span>
              </div>

              <div className="player-transport">
                <div className="player-transport__side">
                  <button
                    type="button"
                    className={
                      playbackRate !== 1
                        ? "btn btn--sm btn--accent num"
                        : "btn btn--sm btn--ghost num"
                    }
                    onClick={onCyclePlaybackRate}
                    disabled={!isReady}
                    title="切換播放倍速（1.0x / 0.85x / 0.75x）"
                  >
                    {playbackRate.toFixed(playbackRate === 1 ? 1 : 2)}x
                  </button>
                </div>

                <div className="player-transport__center">
                  <button
                    type="button"
                    className="player-play-btn"
                    onClick={onTogglePlay}
                    disabled={!isReady}
                    aria-label={isPlaying ? "暫停" : "播放"}
                    title={isPlaying ? "暫停" : "播放"}
                  >
                    {isPlaying ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: "2px" }} />}
                  </button>
                </div>

                <div className="player-transport__side player-transport__side--right">
                  {syncedCount > 0 && isSyncMode && (
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={onClearTimestamps}
                      title="清除整首歌的時間軸"
                    >
                      清除軸
                    </button>
                  )}
                  <button
                    type="button"
                    className={
                      isVideoCollapsed
                        ? "btn btn--sm btn--accent btn--icon"
                        : "btn btn--sm btn--ghost btn--icon"
                    }
                    onClick={onToggleVideoCollapsed}
                    aria-pressed={isVideoCollapsed}
                    aria-label={isVideoCollapsed ? "展開 MV 畫面" : "收合 MV 畫面"}
                    title={isVideoCollapsed ? "展開 MV 畫面" : "收合 MV 畫面"}
                  >
                    {isVideoCollapsed ? <VideoOff size={16} /> : <Video size={16} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--ghost btn--icon"
                    onClick={onToggleMute}
                    disabled={!isReady}
                    aria-label={isMuted ? "取消靜音" : "靜音"}
                    title={isMuted ? "取消靜音" : "靜音"}
                  >
                    {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                </div>
              </div>

              {syncedCount > 0 && !isSyncMode && (
                <div className="player-sync-bar" aria-label="時間軸對齊">
                  <div className="player-sync-bar__meta">
                    <label htmlFor="player-sync-offset-input" className="player-sync-bar__label">
                      時間軸偏移
                    </label>
                    <div
                      className={
                        syncOffsetMs !== 0
                          ? "player-sync-bar__input-wrap player-sync-bar__input-wrap--active"
                          : "player-sync-bar__input-wrap"
                      }
                    >
                      <button
                        type="button"
                        className="player-sync-bar__step-btn"
                        onClick={() => stepSyncOffset(-100)}
                        disabled={syncOffsetMs <= -60000}
                        aria-label="提前 0.1 秒"
                        title="提前 0.1 秒（-0.1s）"
                      >
                        <Minus size={11} aria-hidden="true" />
                      </button>
                      <div className="player-sync-bar__input-field">
                        <input
                          id="player-sync-offset-input"
                          type="text"
                          inputMode="decimal"
                          className="player-sync-bar__input num"
                          value={offsetDraft}
                          onChange={(e) => setOffsetDraft(e.target.value)}
                          onFocus={(e) => e.currentTarget.select()}
                          onBlur={commitOffsetDraft}
                          onKeyDown={handleOffsetKeyDown}
                          aria-label="時間軸偏移秒數（正數延後、負數提前，範圍 -60 到 +60 秒）"
                          title="輸入偏移秒數後按 Enter，或用上下鍵微調 ±0.1s"
                        />
                        <span className="player-sync-bar__unit" aria-hidden="true">
                          s
                        </span>
                      </div>
                      <button
                        type="button"
                        className="player-sync-bar__step-btn"
                        onClick={() => stepSyncOffset(100)}
                        disabled={syncOffsetMs >= 60000}
                        aria-label="延後 0.1 秒"
                        title="延後 0.1 秒（+0.1s）"
                      >
                        <Plus size={11} aria-hidden="true" />
                      </button>
                    </div>
                    {syncOffsetMs !== 0 && (
                      <button
                        type="button"
                        className="player-sync-bar__btn"
                        onClick={onResetSyncOffset}
                        title="歸零（恢復預設對齊 0.0s）"
                      >
                        歸零
                      </button>
                    )}
                  </div>
                  <div className="player-sync-bar__steps">
                    {onAlignFirstLine && (
                      <button
                        type="button"
                        className="player-sync-bar__btn player-sync-bar__btn--align"
                        onClick={onAlignFirstLine}
                        disabled={!isReady}
                        title={
                          firstSyncedLineText
                            ? `聽到首句「${firstSyncedLineText.slice(0, 14)}」開唱瞬間按下，整首時間軸自動平移對齊`
                            : "聽到第一句歌詞開唱瞬間按下，整首時間軸自動平移對齊"
                        }
                      >
                        <Crosshair size={12} aria-hidden="true" />
                        <span>對齊首句</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="player-empty">
            <Disc3 size={28} aria-hidden="true" />
            <p>此歌曲尚未綁定 YouTube 影片，目前為純歌詞閱讀模式。</p>
            <form className="player-empty__form" onSubmit={handleAttachSubmit}>
              <input
                type="text"
                className="input"
                placeholder="貼上 YouTube 網址以開啟同步播放"
                aria-label="YouTube 網址或影片 ID"
                value={quickYoutubeUrl}
                onChange={(e) => onQuickYoutubeUrlChange(e.target.value)}
              />
              <button type="submit" className="btn">
                綁定
              </button>
            </form>
            {youtubeError && (
              <span className="field__hint" role="alert" style={{ color: "var(--color-error)" }}>
                {youtubeError}
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
  // #endregion
});

export default PlayerDeck;
