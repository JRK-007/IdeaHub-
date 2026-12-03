import { useState } from "react";
import { Button } from "@/components/ui/button";
import { splitExplanationAndSource } from "@/lib/quizzes";
import {
  BookmarkMinus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  RotateCcw,
  Sparkles,
} from "lucide-react";

export interface StudyCardItem {
  id: string;
  quizTitle: string;
  category: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  sourceLabel?: string;
}

interface FlashcardStudyModeProps {
  cards: StudyCardItem[];
  modeLabel: string;
  onMarkMastered?: (id: string) => void;
  onRemoveBookmark?: (id: string) => void;
  onGenerateFocusedQuiz?: (topic: string) => void;
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function FlashcardStudyMode({
  cards,
  modeLabel,
  onMarkMastered,
  onRemoveBookmark,
  onGenerateFocusedQuiz,
}: FlashcardStudyModeProps) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [pickedOpt, setPickedOpt] = useState<number | null>(null);

  if (cards.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-8 text-center space-y-2">
        <p className="text-sm font-medium text-foreground">No {modeLabel.toLowerCase()} cards ready</p>
        <p className="text-xs text-muted-foreground">
          Complete quizzes or bookmark questions during answer review to drill them here as interactive flashcards.
        </p>
      </div>
    );
  }

  const safeIndex = Math.min(index, cards.length - 1);
  const card = cards[safeIndex];
  const { explanationText, sourceLine } = splitExplanationAndSource(card.explanation);

  const go = (nextIdx: number) => {
    setIndex(nextIdx);
    setRevealed(false);
    setPickedOpt(null);
  };

  return (
    <div className="rounded-lg border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">
          {modeLabel} · Card {safeIndex + 1} of {cards.length}
        </span>
        <span>
          {card.category} · {card.quizTitle}
        </span>
      </div>

      <div className="rounded-lg border border-border bg-muted/20 p-5 space-y-4">
        <h3 className="text-base font-semibold leading-snug text-foreground">{card.prompt}</h3>

        {card.options.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {card.options.map((opt, optIdx) => {
              const isCorrect = optIdx === card.correctIndex;
              const isPicked = pickedOpt === optIdx;
              let cls = "border-border bg-background hover:bg-muted/40 text-foreground";
              if (revealed || pickedOpt !== null) {
                if (isCorrect) {
                  cls = "border-emerald-600/60 bg-emerald-500/10 text-foreground font-medium";
                } else if (isPicked) {
                  cls = "border-destructive/60 bg-destructive/10 text-foreground";
                } else {
                  cls = "border-border bg-background/60 text-muted-foreground";
                }
              }
              return (
                <button
                  key={optIdx}
                  type="button"
                  onClick={() => {
                    setPickedOpt(optIdx);
                    setRevealed(true);
                  }}
                  className={`rounded-md border px-3 py-2.5 text-left text-xs transition-colors flex items-start gap-2 ${cls}`}
                >
                  <span className="font-mono text-muted-foreground shrink-0">
                    {LETTERS[optIdx]}.
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        )}

        {revealed ? (
          <div className="rounded-md border border-border bg-background p-3.5 space-y-1.5 text-xs">
            <p className="font-semibold text-emerald-700 dark:text-emerald-400">
              Correct answer: {card.options[card.correctIndex] ?? "See explanation"}
            </p>
            {explanationText && <p className="text-muted-foreground leading-relaxed">{explanationText}</p>}
            {sourceLine && (
              <p className="text-muted-foreground italic">&ldquo;{sourceLine}&rdquo;</p>
            )}
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRevealed(true)}
            className="gap-1.5"
          >
            <Eye className="h-3.5 w-3.5" />
            Flip &amp; Reveal Answer
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safeIndex === 0}
            onClick={() => go(Math.max(0, safeIndex - 1))}
            className="gap-1"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safeIndex >= cards.length - 1}
            onClick={() => go(Math.min(cards.length - 1, safeIndex + 1))}
            className="gap-1"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setRevealed(false);
              setPickedOpt(null);
            }}
            className="gap-1 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Card
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onMarkMastered && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                onMarkMastered(card.id);
                setRevealed(false);
                setPickedOpt(null);
              }}
              className="gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Mark Mastered
            </Button>
          )}
          {onRemoveBookmark && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onRemoveBookmark(card.id)}
              className="gap-1.5 text-muted-foreground hover:text-destructive"
            >
              <BookmarkMinus className="h-3.5 w-3.5" />
              Remove Bookmark
            </Button>
          )}
          {onGenerateFocusedQuiz && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onGenerateFocusedQuiz(card.category)}
              className="gap-1.5"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Practice {card.category}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
