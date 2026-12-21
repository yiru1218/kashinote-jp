//* =========================================================================
//* 🎯 Component: AnnotatedSentence
//* 📄 Description: 句內單字（上方浮卡＋一鍵收藏）與文法（波浪線正下方常駐句型標籤＋hover 詳細補充）
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useMemo, useRef, useState } from "react";
// #endregion

// #region 📦 Third-party
import { Bookmark, BookmarkCheck, CornerDownRight, X } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import type { GrammarPoint, LyricToken, RubySegment } from "../../types/song";
import {
  buildAnnotatedSentence,
  type AnnotatedSpan,
  type InlineRubyPiece,
} from "../../utils/annotateSentence";
// #endregion

interface AnnotatedSentenceProps {
  originalText: string;
  translationZh?: string;
  rubySegments?: RubySegment[];
  tokens: LyricToken[];
  grammarPoints: GrammarPoint[];
  showRuby: boolean;
  isTokenSaved: (token: LyricToken) => boolean;
  onToggleVocab: (token: LyricToken) => void;
  onInspectingChange?: (isInspecting: boolean) => void;
}

type AnnotationMode = "all" | "token" | "grammar";

type RenderSegment =
  | { type: "span"; span: AnnotatedSpan }
  | { type: "grammar-run"; spans: AnnotatedSpan[]; grammarIndices: number[]; key: string };

const AnnotatedSentence = ({
  originalText,
  translationZh,
  rubySegments,
  tokens,
  grammarPoints,
  showRuby,
  isTokenSaved,
  onToggleVocab,
  onInspectingChange,
}: AnnotatedSentenceProps) => {
  // #region 💾 Local State
  const [viewMode, setViewMode] = useState<AnnotationMode>("all");
  const [hoveredSpanKey, setHoveredSpanKey] = useState<string | null>(null);
  const [hoveredTokenIndex, setHoveredTokenIndex] = useState<number | null>(null);
  const [hoveredGrammarIndex, setHoveredGrammarIndex] = useState<number | null>(null);
  const [isPinnedTooltip, setIsPinnedTooltip] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastPointerTypeRef = useRef<string>("mouse");
  // #endregion

  // #region 🎣 Hooks
  useEffect(() => {
    setHoveredSpanKey(null);
    setHoveredTokenIndex(null);
    setHoveredGrammarIndex(null);
    setIsPinnedTooltip(false);
  }, [originalText]);

  useEffect(() => {
    const isInspecting = hoveredSpanKey !== null || hoveredGrammarIndex !== null;
    onInspectingChange?.(isInspecting);
  }, [hoveredSpanKey, hoveredGrammarIndex, onInspectingChange]);

  useEffect(() => {
    return () => {
      onInspectingChange?.(false);
    };
  }, [onInspectingChange]);

  useEffect(() => {
    if (hoveredSpanKey === null && hoveredGrammarIndex === null) return;

    const handlePointerDownOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      // 點擊浮卡本體或觸發按鈕本身時交由各自的 click handler 處理
      if (
        target.closest(".hover-tooltip") ||
        target.closest(".grammar-tooltip") ||
        target.closest(".inline-mark--token") ||
        target.closest(".grammar-under-tag") ||
        target.closest(".grammar-mobile-chip")
      ) {
        return;
      }
      setHoveredSpanKey(null);
      setHoveredTokenIndex(null);
      setHoveredGrammarIndex(null);
      setIsPinnedTooltip(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHoveredSpanKey(null);
        setHoveredTokenIndex(null);
        setHoveredGrammarIndex(null);
        setIsPinnedTooltip(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDownOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [hoveredSpanKey, hoveredGrammarIndex]);

  const spans = useMemo(
    () => buildAnnotatedSentence(originalText, rubySegments, tokens, grammarPoints),
    [originalText, rubySegments, tokens, grammarPoints]
  );

  // 當同一單字因文法邊界被切分為相鄰片段時，標記左右相接狀態以維持底線與 hover 連貫
  const tokenContinuityMap = useMemo(() => {
    const map = new Map<string, { continueLeft: boolean; continueRight: boolean }>();
    for (let i = 0; i < spans.length; i += 1) {
      const current = spans[i];
      if (current.tokenIndex === undefined) continue;
      const prev = spans[i - 1];
      const next = spans[i + 1];
      map.set(current.key, {
        continueLeft: prev?.tokenIndex === current.tokenIndex,
        continueRight: next?.tokenIndex === current.tokenIndex,
      });
    }
    return map;
  }, [spans]);

  // 將連續帶有任一文法的 spans 聚合成連貫波浪線群組，並彙整覆蓋到的所有文法編號
  const segments = useMemo<RenderSegment[]>(() => {
    const result: RenderSegment[] = [];
    for (const span of spans) {
      const showGrammarHere = viewMode !== "token" && span.grammarIndices.length > 0;
      if (!showGrammarHere) {
        result.push({ type: "span", span });
        continue;
      }

      const last = result[result.length - 1];
      if (last && last.type === "grammar-run") {
        last.spans.push(span);
        for (const gIdx of span.grammarIndices) {
          if (!last.grammarIndices.includes(gIdx)) {
            last.grammarIndices.push(gIdx);
          }
        }
      } else {
        result.push({
          type: "grammar-run",
          spans: [span],
          grammarIndices: [...span.grammarIndices],
          key: `gr-${span.key}`,
        });
      }
    }
    return result;
  }, [spans, viewMode]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const renderPieces = (pieces: InlineRubyPiece[]) =>
    pieces.map((piece, idx) =>
      showRuby && piece.reading ? (
        <ruby key={`${piece.text}-${idx}`}>
          {piece.text}
          <rp>(</rp>
          <rt>{piece.reading}</rt>
          <rp>)</rp>
        </ruby>
      ) : (
        <span key={`${piece.text}-${idx}`}>{piece.text}</span>
      )
    );

  const isTouchInteraction = (): boolean => {
    if (lastPointerTypeRef.current && lastPointerTypeRef.current !== "mouse") {
      return true;
    }
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(hover: none), (pointer: coarse)").matches;
    }
    return false;
  };

  const closeAllTooltips = () => {
    setHoveredSpanKey(null);
    setHoveredTokenIndex(null);
    setHoveredGrammarIndex(null);
    setIsPinnedTooltip(false);
  };

  const handleToggleTokenVocab = (tokenIndex?: number) => {
    const canShowToken = viewMode !== "grammar" && tokenIndex !== undefined;
    if (!canShowToken) return;
    const token = tokens[tokenIndex];
    if (!token) return;
    onToggleVocab(token);
  };

  const handleTokenButtonClick = (spanKey: string, tokenIndex?: number) => {
    const canShowToken = viewMode !== "grammar" && tokenIndex !== undefined;
    if (!canShowToken) return;

    // 觸控裝置：點單字改為展開／收合浮卡預覽，由浮卡內按鈕執行收藏以避免誤觸
    if (isTouchInteraction()) {
      if (hoveredSpanKey === spanKey && isPinnedTooltip) {
        closeAllTooltips();
      } else {
        setHoveredGrammarIndex(null);
        setHoveredSpanKey(spanKey);
        setHoveredTokenIndex(tokenIndex);
        setIsPinnedTooltip(true);
      }
      return;
    }

    handleToggleTokenVocab(tokenIndex);
  };

  const handleGrammarTagClick = (grammarIndex: number) => {
    if (hoveredGrammarIndex === grammarIndex && isPinnedTooltip) {
      closeAllTooltips();
      return;
    }
    setHoveredSpanKey(null);
    setHoveredTokenIndex(null);
    setHoveredGrammarIndex(grammarIndex);
    setIsPinnedTooltip(true);
  };

  const clearHover = () => {
    if (isPinnedTooltip) return;
    setHoveredSpanKey(null);
    setHoveredTokenIndex(null);
  };

  const formatShortGrammarLabel = (pattern: string): string => {
    const stripped = pattern
      .replace(/[（(][^）)]*[）)]\s*$/g, "")
      .trim();
    return stripped || pattern.trim();
  };

  const renderHighlightedExplanation = (text: string) => {
    const parts = text.split(/(「[^」]+」)/g);
    return parts.map((part, idx) =>
      part.startsWith("「") && part.endsWith("」") ? (
        <mark key={idx} className="note-quote-hl">
          {part}
        </mark>
      ) : (
        <span key={idx}>{part}</span>
      )
    );
  };

  const renderGrammarTooltip = (point: GrammarPoint) => (
    <span className="grammar-tooltip" role="tooltip">
      <span className="grammar-tooltip__head">
        <span className="grammar-tooltip__head-main">
          <span className="grammar-tooltip__pattern">{point.pattern}</span>
          {point.exampleInLine && (
            <span className="grammar-tooltip__match">
              <CornerDownRight size={12} aria-hidden="true" />
              <span>{point.exampleInLine}</span>
            </span>
          )}
        </span>
        <button
          type="button"
          className="tooltip-close-btn"
          onClick={(event) => {
            event.stopPropagation();
            closeAllTooltips();
          }}
          aria-label="關閉文法說明"
        >
          <X size={14} />
        </button>
      </span>
      <span className="grammar-tooltip__desc">
        {renderHighlightedExplanation(point.explanationZh)}
      </span>
    </span>
  );

  const renderSpanNode = (span: AnnotatedSpan, insideGrammarRun: boolean) => {
    const hasToken = viewMode !== "grammar" && span.tokenIndex !== undefined;

    if (!hasToken) {
      return (
        <span
          key={span.key}
          className={insideGrammarRun ? "inline-plain inline-plain--in-grammar" : "inline-plain"}
        >
          {renderPieces(span.rubyPieces)}
        </span>
      );
    }

    const tokenObj = span.tokenIndex !== undefined ? tokens[span.tokenIndex] : undefined;
    const isSaved = tokenObj ? isTokenSaved(tokenObj) : false;
    const isTokenHovered = span.tokenIndex !== undefined && hoveredTokenIndex === span.tokenIndex;
    const continuity = tokenContinuityMap.get(span.key);

    const classNames = ["inline-mark", "inline-mark--token"];
    if (insideGrammarRun) {
      classNames.push("inline-mark--in-grammar");
    }
    if (isSaved) {
      classNames.push("inline-mark--saved");
    }
    if (isTokenHovered) {
      classNames.push("inline-mark--hovered");
    }
    if (continuity?.continueLeft) {
      classNames.push("inline-mark--continue-left");
    }
    if (continuity?.continueRight) {
      classNames.push("inline-mark--continue-right");
    }

    const isCurrentSpanHovered = hoveredSpanKey === span.key;
    const hoveredToken =
      isCurrentSpanHovered && span.tokenIndex !== undefined && hoveredTokenIndex === span.tokenIndex
        ? tokenObj
        : undefined;

    return (
      <span
        key={span.key}
        className="inline-mark-wrap"
        onMouseEnter={() => {
          if (isTouchInteraction() || isPinnedTooltip) return;
          setHoveredSpanKey(span.key);
          setHoveredTokenIndex(span.tokenIndex ?? null);
        }}
        onMouseLeave={clearHover}
      >
        <button
          type="button"
          className={classNames.join(" ")}
          onPointerDown={(event) => {
            lastPointerTypeRef.current = event.pointerType;
          }}
          onClick={() => handleTokenButtonClick(span.key, span.tokenIndex)}
          onFocus={() => {
            if (isTouchInteraction()) return;
            setHoveredSpanKey(span.key);
            setHoveredTokenIndex(span.tokenIndex ?? null);
          }}
          aria-pressed={isSaved}
        >
          {renderPieces(span.rubyPieces)}
        </button>

        {hoveredToken && (
          <span className="hover-tooltip" role="tooltip">
            <span className="hover-tooltip__head">
              <span className="hover-tooltip__title-group">
                <span className="hover-tooltip__surface">{hoveredToken.surface}</span>
                {hoveredToken.reading && hoveredToken.reading !== hoveredToken.surface && (
                  <span className="hover-tooltip__reading">{hoveredToken.reading}</span>
                )}
              </span>
              <span className="hover-tooltip__badges">
                {hoveredToken.partOfSpeech && (
                  <span className="hover-tooltip__pos">{hoveredToken.partOfSpeech}</span>
                )}
                {hoveredToken.jlptLevel && (
                  <span className="tag tag--accent-soft">{hoveredToken.jlptLevel}</span>
                )}
                <button
                  type="button"
                  className="tooltip-close-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    closeAllTooltips();
                  }}
                  aria-label="關閉單字說明"
                >
                  <X size={14} />
                </button>
              </span>
            </span>

            <span className="hover-tooltip__meaning">{hoveredToken.meaningZh}</span>

            <span className="hover-tooltip__footer">
              <span className="hover-tooltip__meta">
                {hoveredToken.baseForm && hoveredToken.baseForm !== hoveredToken.surface ? (
                  <span>原形：{hoveredToken.baseForm}</span>
                ) : (
                  <span />
                )}
              </span>
              <button
                type="button"
                className={
                  isSaved
                    ? "hover-tooltip__hint hover-tooltip__hint--saved"
                    : "hover-tooltip__hint"
                }
                onClick={(event) => {
                  event.stopPropagation();
                  handleToggleTokenVocab(span.tokenIndex);
                }}
                aria-pressed={isSaved}
              >
                {isSaved ? <BookmarkCheck size={12} /> : <Bookmark size={12} />}
                <span>{isSaved ? "已收藏" : "點擊收藏"}</span>
              </button>
            </span>
          </span>
        )}
      </span>
    );
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="annotated-sentence-root" ref={rootRef} className="annotated-block">
      {(tokens.length > 0 || grammarPoints.length > 0) && (
        <div className="inline-controls-row inline-controls-row--top">
          <div className="inline-mode-group" role="group" aria-label="句子標註顯示模式">
            {(
              [
                { id: "all", label: "全部" },
                { id: "grammar", label: "只看文法" },
                { id: "token", label: "只看單字" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={viewMode === mode.id ? "inline-mode-btn inline-mode-btn--active" : "inline-mode-btn"}
                aria-pressed={viewMode === mode.id}
                onClick={() => setViewMode(mode.id)}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="inline-legend">
            {viewMode !== "grammar" && tokens.length > 0 && (
              <span className="inline-legend__item">
                <span className="inline-legend__swatch inline-legend__swatch--token" aria-hidden="true" />
                <span>單字</span>
              </span>
            )}
            {viewMode !== "token" && grammarPoints.length > 0 && (
              <span className="inline-legend__item">
                <span className="inline-legend__swatch inline-legend__swatch--grammar" aria-hidden="true" />
                <span>文法</span>
              </span>
            )}
          </div>
        </div>
      )}

      <div className="analysis-hero__jp annotated-sentence">
        {segments.map((segment) => {
          if (segment.type === "span") {
            return renderSpanNode(segment.span, false);
          }

          return (
            <span key={segment.key} className="grammar-run">
              {segment.spans.map((span) => {
                const isGrammarHighlighted =
                  hoveredGrammarIndex !== null &&
                  span.grammarIndices.includes(hoveredGrammarIndex);

                return (
                  <span
                    key={`anchor-${span.key}`}
                    className={
                      isGrammarHighlighted
                        ? "grammar-span-anchor grammar-span-anchor--active"
                        : "grammar-span-anchor"
                    }
                  >
                    {renderSpanNode(span, true)}
                    {span.startingGrammarIndices.length > 0 && (() => {
                      const isSingleSpanGrammar =
                        span.startingGrammarIndices.length === 1 &&
                        span.endingGrammarIndices.includes(span.startingGrammarIndices[0]);

                      return (
                        <span
                          className={
                            isSingleSpanGrammar
                              ? "grammar-under-tags grammar-under-tags--anchored grammar-under-tags--center"
                              : "grammar-under-tags grammar-under-tags--anchored"
                          }
                        >
                          {span.startingGrammarIndices.map((gIdx) => {
                            const point = grammarPoints[gIdx];
                            if (!point) return null;
                            const isHovered = hoveredGrammarIndex === gIdx;

                            return (
                              <span
                                key={`gtag-${gIdx}`}
                                className="grammar-under-tag-wrap"
                                onMouseEnter={() => {
                                  if (isTouchInteraction() || isPinnedTooltip) return;
                                  setHoveredGrammarIndex(gIdx);
                                }}
                                onMouseLeave={() => {
                                  if (isPinnedTooltip) return;
                                  setHoveredGrammarIndex((prev) => (prev === gIdx ? null : prev));
                                }}
                              >
                                <button
                                  type="button"
                                  className={
                                    isHovered
                                      ? "grammar-under-tag grammar-under-tag--active"
                                      : "grammar-under-tag"
                                  }
                                  onPointerDown={(event) => {
                                    lastPointerTypeRef.current = event.pointerType;
                                  }}
                                  onClick={() => handleGrammarTagClick(gIdx)}
                                  onFocus={() => {
                                    if (isTouchInteraction()) return;
                                    setHoveredGrammarIndex(gIdx);
                                  }}
                                  aria-expanded={isHovered}
                                >
                                  {formatShortGrammarLabel(point.pattern)}
                                </button>

                                {isHovered && point.explanationZh && renderGrammarTooltip(point)}
                              </span>
                            );
                          })}
                        </span>
                      );
                    })()}
                  </span>
                );
              })}
            </span>
          );
        })}
      </div>

      {viewMode !== "token" && grammarPoints.length > 0 && (
        <div className="grammar-mobile-bar" aria-label="本句文法重點">
          {grammarPoints.map((point, gIdx) => {
            const isActive = hoveredGrammarIndex === gIdx;
            return (
              <span key={`mobile-gtag-${gIdx}`} className="grammar-mobile-chip-wrap">
                <button
                  type="button"
                  className={
                    isActive
                      ? "grammar-mobile-chip grammar-mobile-chip--active"
                      : "grammar-mobile-chip"
                  }
                  onPointerDown={(event) => {
                    lastPointerTypeRef.current = event.pointerType;
                  }}
                  onClick={() => handleGrammarTagClick(gIdx)}
                  aria-expanded={isActive}
                >
                  {formatShortGrammarLabel(point.pattern)}
                </button>
                {isActive && point.explanationZh && renderGrammarTooltip(point)}
              </span>
            );
          })}
        </div>
      )}

      {translationZh ? (
        <p className="analysis-hero__zh">{translationZh}</p>
      ) : (
        <p className="field__hint">尚未產生中文翻譯。</p>
      )}
    </div>
  );
  // #endregion
};

export default AnnotatedSentence;
