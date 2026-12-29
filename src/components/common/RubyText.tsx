//* =========================================================================
//* 🎯 Component: RubyText
//* 📄 Description: 顯示日文振假名（<ruby>）或純文字
//* =========================================================================

// #region ⚛️ React Core
import { memo } from "react";
// #endregion

// #region 📦 Third-party
// #endregion

// #region 🏠 Local Assets & Components
import type { LyricToken, RubySegment } from "../../types/song";
import { enrichRubySegmentsWithTokens, normalizeRubySegments } from "../../utils/annotateSentence";
// #endregion

interface RubyTextProps {
  text: string;
  segments?: RubySegment[];
  tokens?: LyricToken[];
  showRuby: boolean;
}

const RubyText = memo(({ text, segments, tokens, showRuby }: RubyTextProps) => {
  // #region 💾 Local State
  // #endregion

  // #region 🎣 Hooks
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  // 關閉振假名時提前略過計算，避免清單大量列數做無謂的 token 補位
  if (!showRuby) {
    return <span>{text}</span>;
  }

  const normalizedSegments =
    tokens && tokens.length > 0
      ? enrichRubySegmentsWithTokens(text, segments, tokens)
      : normalizeRubySegments(segments);
  const hasSegments = normalizedSegments.length > 0;
  // #endregion

  // #region 🎨 Render UI
  if (!hasSegments) {
    return <span>{text}</span>;
  }

  return (
    <span>
      {normalizedSegments.map((segment, index) =>
        segment.reading ? (
          <ruby key={`${segment.text}-${index}`}>
            {segment.text}
            <rp>(</rp>
            <rt>{segment.reading}</rt>
            <rp>)</rp>
          </ruby>
        ) : (
          <span key={`${segment.text}-${index}`}>{segment.text}</span>
        )
      )}
    </span>
  );
  // #endregion
});

export default RubyText;
