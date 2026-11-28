import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Building2, Loader2, MapPin, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useUser } from "@clerk/clerk-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Result = {
  id: string;
  name: string;
  short_name: string | null;
  aliases: string[];
  logo_url: string | null;
  city_name: string | null;
  state_name: string | null;
  type_key: string | null;
};

const RECENT_KEY = "onb.recent.institutions";

export function InstitutionCombobox({
  value,
  onChange,
  typeKey,
  stateId,
  placeholder = "Search institution…",
}: {
  value: { id: string; name: string } | null;
  onChange: (v: { id: string; name: string } | null) => void;
  typeKey?: string;
  stateId?: string | null;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [highlight, setHighlight] = useState(0);
  const [requestOpen, setRequestOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { user } = useUser();

  const recent = useMemo<Result[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    } catch {
      return [];
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      const { data, error } = await supabase.rpc("search_institutions", {
        q: q,
        p_state_id: stateId ?? null,
        p_type_key: typeKey ?? null,
        p_limit: 15,
      });
      if (!cancelled) {
        if (error) console.error(error);
        setResults((data as Result[]) ?? []);
        setHighlight(0);
        setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, open, stateId, typeKey]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const list = q.trim() ? results : results.length ? results : recent;

  const pick = (r: Result) => {
    onChange({ id: r.id, name: r.name });
    setQ(r.name);
    setOpen(false);
    const next = [r, ...recent.filter((x) => x.id !== r.id)].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={value ? value.name : q}
          onChange={(e) => {
            setQ(e.target.value);
            if (value) onChange(null);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlight((h) => Math.min(h + 1, list.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlight((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter" && list[highlight]) {
              e.preventDefault();
              pick(list[highlight]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className="pl-9"
        />
      </div>

      {open && (
        <div className="absolute z-50 mt-2 max-h-80 w-full overflow-auto rounded-lg border border-white/10 bg-[#1B2535] shadow-xl">
          {loading && (
            <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
            </div>
          )}
          {!loading && list.length === 0 && (
            <div className="p-3 text-sm text-muted-foreground">No matches.</div>
          )}
          {!loading &&
            list.map((r, i) => (
              <button
                key={r.id}
                type="button"
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(r)}
                className={cn(
                  "flex w-full items-start gap-3 border-b border-white/5 px-3 py-2 text-left transition-colors",
                  i === highlight ? "bg-white/5" : "hover:bg-white/5",
                )}
              >
                <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded bg-white/5">
                  {r.logo_url ? (
                    <img src={r.logo_url} alt="" className="h-6 w-6" />
                  ) : (
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{r.name}</div>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3" />
                    {[r.city_name, r.state_name].filter(Boolean).join(", ") || "Location N/A"}
                  </div>
                  {r.aliases?.length ? (
                    <div className="mt-0.5 text-[10px] text-muted-foreground/70">
                      also: {r.aliases.slice(0, 3).join(" · ")}
                    </div>
                  ) : null}
                </div>
              </button>
            ))}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setRequestOpen(true);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary hover:bg-white/5"
          >
            <Plus className="h-4 w-4" /> Can't find it? Request to add
          </button>
        </div>
      )}

      <RequestDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        typeKey={typeKey}
        userId={user?.id ?? null}
        prefill={q}
      />
    </div>
  );
}

function RequestDialog({
  open,
  onOpenChange,
  typeKey,
  userId,
  prefill,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  typeKey?: string;
  userId: string | null;
  prefill: string;
}) {
  const [name, setName] = useState(prefill);
  const [city, setCity] = useState("");
  const [website, setWebsite] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setName(prefill), [prefill, open]);

  const submit = async () => {
    if (!userId) return;
    if (!name.trim()) {
      toast.error("Please enter the institution name");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("institution_requests" as never).insert({
      requested_by: userId,
      payload: { name, city, website, type_key: typeKey, notes },
    } as never);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Submitted for moderator review");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Request to add institution</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>City</Label>
            <Input value={city} onChange={(e) => setCity(e.target.value)} />
          </div>
          <div>
            <Label>Website (optional)</Label>
            <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" />
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Submitting…" : "Submit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
