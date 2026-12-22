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
import type { RubySegment } from "../../types/song";
import { normalizeRubySegments } from "../../utils/annotateSentence";
// #endregion

interface RubyTextProps {
  text: string;
  segments?: RubySegment[];
  showRuby: boolean;
}

const RubyText = memo(({ text, segments, showRuby }: RubyTextProps) => {
  // #region 💾 Local State
  // #endregion

  // #region 🎣 Hooks
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const normalizedSegments = normalizeRubySegments(segments);
  const hasSegments = normalizedSegments.length > 0;
  // #endregion

  // #region 🎨 Render UI
  if (!showRuby || !hasSegments) {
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
