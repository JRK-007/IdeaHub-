import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import debounce from "lodash.debounce";
import { useToast } from "@/components/ui/use-toast";
import type { SaveStatus } from "@/components/SectionSaveButton";

/**
 * Per-section save state machine with:
 *  - baseline diffing for dirty tracking
 *  - 2s debounced auto-save
 *  - manual save
 *  - saved/error toasts + auto-clearing "saved" state
 *
 * The `saver` receives the latest value and should throw on failure.
 */
export function useSectionSave<T>(
  initial: T,
  saver: (value: T) => Promise<void>,
  opts?: { label?: string; isEqual?: (a: T, b: T) => boolean },
) {
  const label = opts?.label ?? "Section";
  const customIsEqual = opts?.isEqual;
  const isEqual = useMemo(
    () => customIsEqual ?? ((a: T, b: T) => JSON.stringify(a) === JSON.stringify(b)),
    [customIsEqual],
  );

  const { toast } = useToast();
  const [value, setValueRaw] = useState<T>(initial);
  const [baseline, setBaseline] = useState<T>(initial);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const savedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRef = useRef<T>(initial);

  const isDirty = !isEqual(value, baseline);

  const save = useCallback(
    async (override?: T) => {
      const payload = override ?? latestRef.current;
      setStatus("saving");
      try {
        await saver(payload);
        setBaseline(payload);
        setStatus("saved");
        toast({ title: `✓ ${label} saved`, duration: 3000 });
        if (savedTimeoutRef.current) clearTimeout(savedTimeoutRef.current);
        savedTimeoutRef.current = setTimeout(() => {
          setStatus((prev) => (prev === "saved" ? "idle" : prev));
        }, 3000);
      } catch (err: unknown) {
        console.error(`${label} save failed`, err);
        setStatus("error");
        const errObj =
          typeof err === "object" && err !== null
            ? (err as { message?: string; error_description?: string; hint?: string; details?: string })
            : null;
        const description =
          errObj?.message ||
          errObj?.error_description ||
          errObj?.hint ||
          errObj?.details ||
          (err instanceof Error ? err.message : typeof err === "string" ? err : JSON.stringify(err));
        toast({
          title: `Failed to save ${label}`,
          description,
          variant: "destructive",
        });
      }
    },
    [saver, toast, label],
  );

  const autoSave = useMemo(
    () => debounce((v: T) => save(v), 2000),
    [save],
  );

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValueRaw((prev) => {
        const resolved =
          typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        latestRef.current = resolved;
        if (!isEqual(resolved, baseline)) {
          setStatus("dirty");
          autoSave(resolved);
        }
        return resolved;
      });
    },
    [autoSave, baseline, isEqual],
  );

  // Reset both value and baseline (e.g. when data reloads from the server).
  const reset = useCallback((next: T) => {
    latestRef.current = next;
    setValueRaw(next);
    setBaseline(next);
    setStatus("idle");
  }, []);

  // Warn on unload if dirty
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = "You have unsaved changes. Leave without saving?";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  const displayStatus: SaveStatus =
    status === "idle" && isDirty ? "dirty" : status;

  return {
    value,
    setValue,
    reset,
    save: () => save(),
    status: displayStatus,
    isDirty,
  };
}
