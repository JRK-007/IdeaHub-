import {
  type DeckSlide,
  type DeckTheme,
  SLIDE_KIND_LABELS,
  THEME_PREVIEW_STYLES,
} from "@/lib/pptDeck";

interface SlidePreviewCanvasProps {
  slide: DeckSlide;
  slideIndex: number;
  totalSlides: number;
  deckTitle: string;
  theme: DeckTheme;
}

export function SlidePreviewCanvas({
  slide,
  slideIndex,
  totalSlides,
  deckTitle,
  theme,
}: SlidePreviewCanvasProps) {
  const s = THEME_PREVIEW_STYLES[theme.id];
  const shortDeckTitle =
    deckTitle.length > 44 ? `${deckTitle.slice(0, 41).trimEnd()}…` : deckTitle;

  if (slide.kind === "title") {
    return (
      <div
        className={`relative aspect-video w-full overflow-hidden rounded-lg border ${s.borderClass} ${s.titleSlideCanvasClass} flex flex-col justify-between shadow-sm`}
      >
        <div className={`h-2 w-full shrink-0 ${s.accentBarClass}`} />
        <div className="flex-1 flex flex-col justify-center px-5 sm:px-9 py-4 space-y-2.5 sm:space-y-3 overflow-hidden">
          <h3
            className={`${s.headingFontClass} ${s.titleSlideTextClass} text-lg sm:text-2xl lg:text-[26px] font-bold leading-tight break-words line-clamp-3`}
          >
            {slide.title || "Untitled Deck"}
          </h3>
          {slide.subtitle && (
            <p
              className={`${s.titleSlideSubClass} text-xs sm:text-sm lg:text-base leading-snug break-words line-clamp-3`}
            >
              {slide.subtitle}
            </p>
          )}
          {slide.bullets.length > 0 && (
            <div className="pt-1 sm:pt-2 space-y-1">
              {slide.bullets.slice(0, 3).map((b, idx) => (
                <p
                  key={idx}
                  className={`${s.titleSlideSubClass} text-[11px] sm:text-xs break-words line-clamp-1`}
                >
                  {b}
                </p>
              ))}
            </div>
          )}
        </div>
        <div
          className={`px-5 sm:px-9 pb-2.5 flex items-center justify-between text-[10px] sm:text-[11px] ${s.titleSlideSubClass}`}
        >
          <span>{SLIDE_KIND_LABELS[slide.kind]}</span>
          <span className="tabular-nums">
            {shortDeckTitle} · {slideIndex + 1} / {totalSlides}
          </span>
        </div>
      </div>
    );
  }

  const isAgenda = slide.kind === "agenda";

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-lg border ${s.borderClass} ${s.canvasClass} flex flex-col justify-between shadow-sm`}
    >
      <div className={`h-1.5 w-full shrink-0 ${s.accentBarClass}`} />

      <div className="flex-1 flex flex-col px-5 sm:px-8 pt-3.5 sm:pt-5 pb-2 min-h-0 overflow-hidden">
        <div className="shrink-0 space-y-1 pb-2 border-b border-current/10">
          <h3
            className={`${s.headingFontClass} ${s.textClass} text-base sm:text-xl font-bold leading-snug break-words line-clamp-2`}
          >
            {slide.title || "Untitled Slide"}
          </h3>
          {slide.subtitle && (
            <p className={`${s.mutedClass} text-[11px] sm:text-xs break-words line-clamp-2`}>
              {slide.subtitle}
            </p>
          )}
        </div>

        <div className="flex-1 pt-2.5 sm:pt-3.5 min-h-0 overflow-y-auto pr-1">
          {slide.kind === "table" && slide.table && slide.table.headers.length >= 2 ? (
            <div className="space-y-2">
              {slide.bullets[0] && (
                <p className={`${s.mutedClass} text-[11px] sm:text-xs break-words`}>
                  {slide.bullets[0]}
                </p>
              )}
              <div className={`overflow-x-auto rounded border ${s.borderClass}`}>
                <table className="w-full text-left border-collapse text-[10px] sm:text-xs tabular-nums">
                  <thead>
                    <tr className={s.tableHeaderClass}>
                      {slide.table.headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          className="px-2 py-1.5 font-semibold border-r last:border-r-0 border-white/15 break-words"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {slide.table.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={`${rIdx % 2 === 1 ? s.tableAltRowClass : s.canvasClass} border-t ${s.borderClass}`}
                      >
                        {slide.table!.headers.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-2 py-1.5 ${s.textClass} border-r last:border-r-0 ${s.borderClass} break-words align-top`}
                          >
                            {row[cIdx] ?? "Not specified"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : slide.bullets.length > 0 ? (
            <ul className="space-y-1.5 sm:space-y-2">
              {slide.bullets.map((b, bIdx) => (
                <li
                  key={bIdx}
                  className={`flex items-start gap-2 text-xs sm:text-[13.5px] leading-snug ${s.textClass}`}
                >
                  {isAgenda ? (
                    <span
                      className={`font-semibold tabular-nums shrink-0 ${s.accentTextClass}`}
                    >
                      {String(bIdx + 1).padStart(2, "0")}.
                    </span>
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${s.accentBarClass}`}
                    />
                  )}
                  <span className="break-words">{b}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={`${s.mutedClass} text-xs italic`}>
              No body content on this slide yet.
            </p>
          )}
        </div>
      </div>

      <div
        className={`px-5 sm:px-8 pb-2 pt-1 flex items-center justify-between text-[10px] sm:text-[11px] shrink-0 ${s.mutedClass}`}
      >
        <span>{SLIDE_KIND_LABELS[slide.kind]}</span>
        <span className="tabular-nums">
          {shortDeckTitle} · {slideIndex + 1} / {totalSlides}
        </span>
      </div>
    </div>
  );
}
