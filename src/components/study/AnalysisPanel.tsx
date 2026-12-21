//* =========================================================================
//* 🎯 Component: AnalysisPanel
//* 📄 Description: 逐句分析面板（句內直接互動檢視單字與文法，下方保留中文意譯）
//* =========================================================================

// #region ⚛️ React Core
import { memo, useCallback, useMemo } from "react";
// #endregion

// #region 📦 Third-party
import { ChevronLeft, ChevronRight, Pause, Play, Repeat1, Sparkles } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import type { DisplayOptions, LyricLine, LyricToken, SavedVocabItem } from "../../types/song";
import { formatTimeMs } from "../../utils/youtube";
import AnnotatedSentence from "./AnnotatedSentence";
// #endregion

interface AnalysisPanelProps {
  songId: string;
  songTitle: string;
  line: LyricLine | null;
  lineIndex?: number;
  totalLines?: number;
  displayOptions: DisplayOptions;
  savedVocab: SavedVocabItem[];
  isAnalyzing: boolean;
  analysisError: string;
  hasApiKey: boolean;
  isPlaying?: boolean;
  isLoopLine?: boolean;
  isInspecting?: boolean;
  isPausedByInspect?: boolean;
  playingLine?: LyricLine | null;
  settledTimeMs?: number;
  getLiveTimeMs?: () => number;
  syncOffsetMs?: number;
  onPrevLine?: () => void;
  onNextLine?: () => void;
  onToggleLoopLine?: () => void;
  onSelectPlayingLine?: () => void;
  onSeekTo?: (ms: number) => void;
  onInspectingChange?: (isInspecting: boolean) => void;
  onToggleVocab: (
    token: LyricToken,
    songTitle: string,
    lineText: string,
    songId?: string,
    lineId?: string
  ) => void;
  onAnalyzeAll: () => void;
  onOpenSettings: () => void;
}

const AnalysisPanel = memo(({
  songId,
  songTitle,
  line,
  lineIndex = -1,
  totalLines = 0,
  displayOptions,
  savedVocab,
  isAnalyzing,
  analysisError,
  hasApiKey,
  isPlaying = false,
  isLoopLine = false,
  isInspecting = false,
  isPausedByInspect = false,
  playingLine = null,
  settledTimeMs = 0,
  getLiveTimeMs,
  syncOffsetMs = 0,
  onPrevLine,
  onNextLine,
  onToggleLoopLine,
  onSelectPlayingLine,
  onSeekTo,
  onInspectingChange,
  onToggleVocab,
  onAnalyzeAll,
  onOpenSettings,
}: AnalysisPanelProps) => {
  // #region 💾 Local State
  // #endregion

  // #region 🎣 Hooks
  const savedVocabIdSet = useMemo(
    () => new Set(savedVocab.map((item) => item.id)),
    [savedVocab]
  );

  const isVocabSaved = useCallback(
    (token: LyricToken): boolean => {
      const key = `${token.baseForm || token.surface}::${token.reading}`;
      return savedVocabIdSet.has(key);
    },
    [savedVocabIdSet]
  );

  const isCurrentPlayingLine = Boolean(line && playingLine && line.id === playingLine.id);
  // 僅在目前演唱句（或因檢視該句而自動暫停時）套用卡拉 OK 著色，避免瀏覽其他句 hover 單字時整句閃紅
  const canRunKaraoke = Boolean(
    line?.syllables &&
      line.syllables.length > 0 &&
      (isCurrentPlayingLine || (isPausedByInspect && isInspecting))
  );

  const getLiveKaraokeTimeMs = useMemo(() => {
    if (!canRunKaraoke || !getLiveTimeMs) return undefined;
    return () => getLiveTimeMs() - syncOffsetMs + 300;
  }, [canRunKaraoke, getLiveTimeMs, syncOffsetMs]);

  const handleToggleTokenVocab = useCallback(
    (token: LyricToken) => {
      if (!line) return;
      onToggleVocab(token, songTitle, line.originalText, songId, line.id);
    },
    [onToggleVocab, songTitle, line, songId]
  );
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  // #endregion

  // #region 🎨 Render UI
  if (!line) {
    return (
      <div id="analysis-panel-empty" className="analysis-panel">
        <div className="empty-state">
          <div className="empty-state__title">尚未選取歌詞</div>
          <p className="empty-state__desc">
            從下方點選任一句歌詞，即可在句子上查看單字與文法說明。
          </p>
        </div>
      </div>
    );
  }

  const hasFooterBlock = Boolean(analysisError || isAnalyzing || !line.analyzed);

  return (
    <aside id="analysis-panel-root" className="analysis-panel" aria-label="逐句分析">
      <div className={hasFooterBlock ? "analysis-hero" : "analysis-hero analysis-hero--solo"}>
        <div className="analysis-hero__top">
          <div className="analysis-hero__badges">
            {totalLines > 1 && (
              <div className="btn-group" role="group" aria-label="切換上一句或下一句">
                <button
                  type="button"
                  className="btn btn--sm btn--icon"
                  onClick={onPrevLine}
                  disabled={!onPrevLine}
                  aria-label="上一句"
                  title="上一句"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  className="btn btn--sm btn--icon"
                  onClick={onNextLine}
                  disabled={!onNextLine}
                  aria-label="下一句"
                  title="下一句"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            )}
            {totalLines > 0 && lineIndex >= 0 && (
              <span className="analysis-hero__meta num">
                {lineIndex + 1} / {totalLines}
                {line.startTimeMs !== undefined
                  ? ` · ${formatTimeMs(Math.max(0, line.startTimeMs + syncOffsetMs))}`
                  : ""}
              </span>
            )}
            {!line.analyzed && <span className="tag tag--out">尚未分析</span>}
            {isCurrentPlayingLine && (
              isPausedByInspect && !isPlaying ? (
                <span className="tag tag--inspect-pause" role="status">
                  <Pause size={11} />
                  <span>檢視暫停・移開繼續</span>
                </span>
              ) : (
                <span className="tag tag--accent-soft">
                  <span
                    className={isPlaying ? "live-dot live-dot--playing" : "live-dot"}
                    aria-hidden="true"
                  />
                  <span>{isPlaying ? "演唱中" : "目前時間句"}</span>
                </span>
              )
            )}
          </div>

          <div className="analysis-hero__actions">
            {playingLine && !isCurrentPlayingLine && onSelectPlayingLine && (
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={onSelectPlayingLine}
              >
                <span
                  className={isPlaying ? "live-dot live-dot--playing" : "live-dot"}
                  aria-hidden="true"
                />
                <span>切至目前句</span>
              </button>
            )}

            {onToggleLoopLine && (
              <button
                type="button"
                className={isLoopLine ? "btn btn--sm btn--accent" : "btn btn--sm"}
                aria-pressed={isLoopLine}
                onClick={onToggleLoopLine}
                title={isLoopLine ? "關閉單句循環" : "重複播放目前這一句"}
              >
                <Repeat1 size={14} />
                <span>{isLoopLine ? "循環中" : "單句循環"}</span>
              </button>
            )}

            {line.startTimeMs !== undefined && onSeekTo && (
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => onSeekTo(line.startTimeMs ?? 0)}
              >
                <Play size={13} />
                <span>跳到此句</span>
              </button>
            )}
          </div>
        </div>

        <AnnotatedSentence
          originalText={line.originalText}
          translationZh={line.translationZh}
          rubySegments={line.rubySegments}
          tokens={line.tokens}
          grammarPoints={line.grammarPoints}
          syllables={line.syllables}
          isPlaying={isPlaying}
          karaokeTimeMs={canRunKaraoke ? settledTimeMs - syncOffsetMs + 300 : undefined}
          getLiveKaraokeTimeMs={getLiveKaraokeTimeMs}
          showRuby={displayOptions.showRuby}
          isTokenSaved={isVocabSaved}
          onInspectingChange={onInspectingChange}
          onToggleVocab={handleToggleTokenVocab}
        />
      </div>

      {analysisError && (
        <div className="alert alert--error" role="alert">
          {analysisError}
        </div>
      )}

      {isAnalyzing ? (
        <div className="analysis-loading" aria-busy="true">
          <div className="skeleton-line skeleton-line--med" />
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-line--short" />
        </div>
      ) : !line.analyzed ? (
        <div className="analysis-cta">
          <div className="section-heading__title">這句還沒進行 LLM 分析</div>
          <p className="field__hint">
            {hasApiKey
              ? "點擊下方按鈕，產生振假名、中文意譯、單字標註與文法重點。"
              : "請先在「設定」填入你的 API Key，即可自動分析整首歌詞。"}
          </p>
          <div>
            {hasApiKey ? (
              <button type="button" className="btn btn--primary" onClick={onAnalyzeAll}>
                <Sparkles size={15} />
                <span>分析整首歌詞</span>
              </button>
            ) : (
              <button type="button" className="btn btn--primary" onClick={onOpenSettings}>
                前往設定 API Key
              </button>
            )}
          </div>
        </div>
      ) : null}
    </aside>
  );
  // #endregion
});

export default AnalysisPanel;
