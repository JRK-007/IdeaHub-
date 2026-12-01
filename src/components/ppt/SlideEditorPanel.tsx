import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DECK_BOUNDS,
  type DeckSlide,
  SLIDE_KIND_LABELS,
  type SlideKind,
  type SlideTable,
  estimateSlideLineLoad,
} from "@/lib/pptDeck";
import { AlertTriangle, Plus, Scissors, Trash2 } from "lucide-react";

interface SlideEditorPanelProps {
  slide: DeckSlide;
  slideIndex: number;
  onChange: (updated: DeckSlide) => void;
  onSplitCurrentSlide: () => void;
}

const EDITABLE_KINDS: SlideKind[] = [
  "title",
  "agenda",
  "content",
  "table",
  "conclusion",
];

function ensureTable(existing?: SlideTable | null): SlideTable {
  if (existing && existing.headers.length >= 2) {
    return existing;
  }
  return {
    headers: ["Metric", "Value"],
    rows: [["Item 1", "Not specified"]],
  };
}

export function SlideEditorPanel({
  slide,
  slideIndex,
  onChange,
  onSplitCurrentSlide,
}: SlideEditorPanelProps) {
  const load = estimateSlideLineLoad(slide);

  const handleKindChange = (nextKind: SlideKind) => {
    if (nextKind === "table") {
      onChange({
        ...slide,
        kind: "table",
        table: ensureTable(slide.table),
      });
    } else {
      onChange({
        ...slide,
        kind: nextKind,
        table: null,
      });
    }
  };

  const updateBullet = (idx: number, val: string) => {
    const next = [...slide.bullets];
    next[idx] = val;
    onChange({ ...slide, bullets: next });
  };

  const addBullet = () => {
    onChange({
      ...slide,
      bullets: [...slide.bullets, "New point"],
    });
  };

  const removeBullet = (idx: number) => {
    onChange({
      ...slide,
      bullets: slide.bullets.filter((_, i) => i !== idx),
    });
  };

  const updateHeader = (colIdx: number, val: string) => {
    const tbl = ensureTable(slide.table);
    const nextHeaders = [...tbl.headers];
    nextHeaders[colIdx] = val;
    onChange({ ...slide, table: { ...tbl, headers: nextHeaders } });
  };

  const updateCell = (rowIdx: number, colIdx: number, val: string) => {
    const tbl = ensureTable(slide.table);
    const nextRows = tbl.rows.map((r, i) => {
      if (i !== rowIdx) return r;
      const copy = [...r];
      copy[colIdx] = val;
      return copy;
    });
    onChange({ ...slide, table: { ...tbl, rows: nextRows } });
  };

  const addTableRow = () => {
    const tbl = ensureTable(slide.table);
    onChange({
      ...slide,
      table: {
        ...tbl,
        rows: [...tbl.rows, tbl.headers.map(() => "")],
      },
    });
  };

  const removeTableRow = (rowIdx: number) => {
    const tbl = ensureTable(slide.table);
    if (tbl.rows.length <= 1) return;
    onChange({
      ...slide,
      table: {
        ...tbl,
        rows: tbl.rows.filter((_, i) => i !== rowIdx),
      },
    });
  };

  const addTableColumn = () => {
    const tbl = ensureTable(slide.table);
    if (tbl.headers.length >= DECK_BOUNDS.MAX_TABLE_COLS) return;
    onChange({
      ...slide,
      table: {
        headers: [...tbl.headers, `Column ${tbl.headers.length + 1}`],
        rows: tbl.rows.map((r) => [...r, ""]),
      },
    });
  };

  const removeTableColumn = () => {
    const tbl = ensureTable(slide.table);
    if (tbl.headers.length <= 2) return;
    onChange({
      ...slide,
      table: {
        headers: tbl.headers.slice(0, -1),
        rows: tbl.rows.map((r) => r.slice(0, -1)),
      },
    });
  };

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            Edit Slide {slideIndex + 1}
          </h4>
          <p className="text-xs text-muted-foreground tabular-nums">
            {slide.kind === "table"
              ? `${load.tableRows} of ${DECK_BOUNDS.MAX_TABLE_ROWS_PER_SLIDE} rows recommended`
              : `${load.bulletCount}/${DECK_BOUNDS.MAX_BULLETS_PER_SLIDE} bullets · ${load.wrappedLines}/${DECK_BOUNDS.MAX_WRAPPED_LINES_PER_SLIDE} lines`}
          </p>
        </div>

        {load.exceedsCapacity && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSplitCurrentSlide}
            className="gap-1.5 text-xs whitespace-nowrap shrink-0"
          >
            <Scissors className="h-3.5 w-3.5" />
            Split long slide
          </Button>
        )}
      </div>

      {load.exceedsCapacity && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            This slide exceeds single-slide limits and will automatically split into continuation slides when exported to PPTX or PDF so nothing overflows.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="slide-kind-select">Slide layout</Label>
          <Select
            value={slide.kind}
            onValueChange={(v) => handleKindChange(v as SlideKind)}
          >
            <SelectTrigger id="slide-kind-select">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EDITABLE_KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {SLIDE_KIND_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="slide-title-input">Slide title</Label>
          <Input
            id="slide-title-input"
            value={slide.title}
            maxLength={120}
            onChange={(e) => onChange({ ...slide, title: e.target.value })}
            placeholder="Slide title"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="slide-subtitle-input">Subtitle (optional)</Label>
        <Input
          id="slide-subtitle-input"
          value={slide.subtitle ?? ""}
          maxLength={160}
          onChange={(e) =>
            onChange({ ...slide, subtitle: e.target.value || undefined })
          }
          placeholder="Short framing line or context"
        />
      </div>

      {slide.kind === "table" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label>Table data (max {DECK_BOUNDS.MAX_TABLE_COLS} columns)</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addTableColumn}
                disabled={
                  (slide.table?.headers.length ?? 2) >= DECK_BOUNDS.MAX_TABLE_COLS
                }
                className="h-8 text-xs whitespace-nowrap"
              >
                + Column
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={removeTableColumn}
                disabled={(slide.table?.headers.length ?? 2) <= 2}
                className="h-8 text-xs whitespace-nowrap"
              >
                - Column
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addTableRow}
                className="h-8 text-xs whitespace-nowrap"
              >
                + Row
              </Button>
            </div>
          </div>

          {slide.table && (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/50 border-b border-border">
                    {slide.table.headers.map((h, cIdx) => (
                      <th key={cIdx} className="p-1.5 min-w-[110px]">
                        <Input
                          value={h}
                          maxLength={60}
                          onChange={(e) => updateHeader(cIdx, e.target.value)}
                          aria-label={`Column ${cIdx + 1} header`}
                          className="h-8 text-xs font-semibold"
                        />
                      </th>
                    ))}
                    <th className="w-9 p-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {slide.table.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-t border-border">
                      {slide.table!.headers.map((_, cIdx) => (
                        <td key={cIdx} className="p-1.5 min-w-[110px]">
                          <Input
                            value={row[cIdx] ?? ""}
                            maxLength={120}
                            onChange={(e) =>
                              updateCell(rIdx, cIdx, e.target.value)
                            }
                            aria-label={`Row ${rIdx + 1} column ${cIdx + 1}`}
                            className="h-8 text-xs"
                          />
                        </td>
                      ))}
                      <td className="p-1.5 text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => removeTableRow(rIdx)}
                          disabled={slide.table!.rows.length <= 1}
                          aria-label={`Delete row ${rIdx + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label>
            {slide.kind === "table"
              ? "Table caption / note (optional)"
              : slide.kind === "title"
                ? "Title metadata lines"
                : "Bullet points"}
          </Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addBullet}
            className="h-8 gap-1 text-xs whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add line
          </Button>
        </div>

        {slide.bullets.length === 0 ? (
          <p className="text-xs text-muted-foreground py-1">
            No bullet lines on this slide. Click "Add line" if needed.
          </p>
        ) : (
          <div className="space-y-2">
            {slide.bullets.map((bullet, bIdx) => (
              <div key={bIdx} className="flex items-start gap-2">
                <Textarea
                  value={bullet}
                  onChange={(e) => updateBullet(bIdx, e.target.value)}
                  rows={2}
                  maxLength={300}
                  aria-label={`Bullet ${bIdx + 1}`}
                  className="text-sm min-h-[54px] flex-1"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeBullet(bIdx)}
                  aria-label={`Remove bullet ${bIdx + 1}`}
                  className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="slide-notes-input">Speaker notes</Label>
        <Textarea
          id="slide-notes-input"
          value={slide.notes}
          maxLength={600}
          rows={2}
          onChange={(e) => onChange({ ...slide, notes: e.target.value })}
          placeholder="1–3 sentences of speaker notes grounded in the source document"
          className="text-sm"
        />
      </div>
    </div>
  );
}
