//* =========================================================================
//* 🎯 Component: LyricRow
//* 📄 Description: 歌詞清單單列元件（使用合法 phrasing 結構與 memo 避免整表無謂重渲染）
//* =========================================================================

// #region ⚛️ React Core
import { memo } from "react";
// #endregion

// #region 📦 Third-party
// #endregion

// #region 🏠 Local Assets & Components
import type { LyricLine } from "../../types/song";
import { formatTimeMs } from "../../utils/youtube";
import RubyText from "../common/RubyText";
// #endregion

interface LyricRowProps {
  line: LyricLine;
  isSelected: boolean;
  isActivePlaying: boolean;
  syncOffsetMs: number;
  showRuby: boolean;
  showTranslation: boolean;
  onSelect: (line: LyricLine) => void;
}

const LyricRow = memo(({
  line,
  isSelected,
  isActivePlaying,
  syncOffsetMs,
  showRuby,
  showTranslation,
  onSelect,
}: LyricRowProps) => {
  // #region 💾 Local State
  // #endregion

  // #region 🎣 Hooks
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const rowClass = isActivePlaying
    ? "lyric-row lyric-row--playing"
    : isSelected
      ? "lyric-row lyric-row--selected"
      : "lyric-row";

  const adjustedTimeMs =
    line.startTimeMs !== undefined ? Math.max(0, line.startTimeMs + syncOffsetMs) : undefined;
  // #endregion

  // #region 🎨 Render UI
  return (
    <button
      type="button"
      className={rowClass}
      aria-current={isActivePlaying ? "true" : undefined}
      onClick={() => onSelect(line)}
    >
      <span className="lyric-row__time-wrap">
        {isActivePlaying && <span className="live-dot live-dot--playing" aria-hidden="true" />}
        <span className="lyric-row__time num">{formatTimeMs(adjustedTimeMs)}</span>
      </span>
      <span className="lyric-row__body">
        <span className="lyric-row__jp">
          <RubyText
            text={line.originalText}
            segments={line.rubySegments}
            tokens={line.tokens}
            showRuby={showRuby}
          />
        </span>
        {showTranslation && line.translationZh && (
          <span className="lyric-row__zh">{line.translationZh}</span>
        )}
      </span>
      <span className="lyric-row__action">
        <span className={line.analyzed ? "tag tag--in" : "tag tag--out"}>
          {line.analyzed ? "已分析" : "待分析"}
        </span>
      </span>
    </button>
  );
  // #endregion
});

export default LyricRow;
