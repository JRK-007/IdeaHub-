import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Briefcase, Loader2, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useUser } from "@clerk/clerk-react";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type Result = { id: string; name: string; aliases: string[]; logo_url: string | null; industry: string | null; website: string | null };
const RECENT_KEY = "onb.recent.companies";

export function CompanyCombobox({
  value,
  onChange,
  placeholder = "Search company…",
}: {
  value: { id: string; name: string } | null;
  onChange: (v: { id: string; name: string } | null) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [highlight, setHighlight] = useState(0);
  const [reqOpen, setReqOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { user } = useUser();

  const recent = useMemo<Result[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let c = false;
    const t = setTimeout(async () => {
      setLoading(true);
      const { data } = await supabase.rpc("search_companies", { q, p_limit: 15 });
      if (!c) { setResults((data as Result[]) ?? []); setHighlight(0); setLoading(false); }
    }, 180);
    return () => { c = true; clearTimeout(t); };
  }, [q, open]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const list = q.trim() ? results : (results.length ? results : recent);
  const pick = (r: Result) => {
    onChange({ id: r.id, name: r.name });
    setQ(r.name);
    setOpen(false);
    const next = [r, ...recent.filter((x) => x.id !== r.id)].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  };

  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={value ? value.name : q}
          onChange={(e) => { setQ(e.target.value); if (value) onChange(null); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setHighlight(h => Math.min(h+1, list.length-1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight(h => Math.max(h-1, 0)); }
            else if (e.key === "Enter" && list[highlight]) { e.preventDefault(); pick(list[highlight]); }
            else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          className="pl-9"
        />
      </div>
      {open && (
        <div className="absolute z-50 mt-2 max-h-80 w-full overflow-auto rounded-lg border border-white/10 bg-[#1B2535] shadow-xl">
          {loading && <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…</div>}
          {!loading && list.length === 0 && <div className="p-3 text-sm text-muted-foreground">No matches.</div>}
          {!loading && list.map((r, i) => (
            <button key={r.id} type="button" onMouseEnter={() => setHighlight(i)} onClick={() => pick(r)}
              className={cn("flex w-full items-center gap-3 border-b border-white/5 px-3 py-2 text-left", i === highlight ? "bg-white/5" : "hover:bg-white/5")}>
              <div className="flex h-8 w-8 items-center justify-center rounded bg-white/5">
                {r.logo_url ? <img src={r.logo_url} alt="" className="h-6 w-6" /> : <Briefcase className="h-4 w-4 text-muted-foreground" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{r.name}</div>
                <div className="text-xs text-muted-foreground">{r.industry || "—"}</div>
              </div>
            </button>
          ))}
          <button type="button" onClick={() => { setOpen(false); setReqOpen(true); }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-primary hover:bg-white/5">
            <Plus className="h-4 w-4" /> Request to add company
          </button>
        </div>
      )}
      <Dialog open={reqOpen} onOpenChange={setReqOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Request to add company</DialogTitle></DialogHeader>
          <RequestForm prefill={q} userId={user?.id ?? null} onDone={() => setReqOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RequestForm({ prefill, userId, onDone }: { prefill: string; userId: string | null; onDone: () => void }) {
  const [name, setName] = useState(prefill);
  const [industry, setIndustry] = useState("");
  const [website, setWebsite] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setName(prefill), [prefill]);
  const submit = async () => {
    if (!userId) return;
    if (!name.trim()) return toast.error("Enter a name");
    setSaving(true);
    const { error } = await supabase
      .from("company_requests" as never)
      .insert({ requested_by: userId, payload: { name, industry, website } } as never);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Submitted for review");
    onDone();
  };
  return (
    <div className="space-y-3">
      <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div><Label>Industry</Label><Input value={industry} onChange={(e) => setIndustry(e.target.value)} /></div>
      <div><Label>Website</Label><Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://" /></div>
      <DialogFooter><Button onClick={submit} disabled={saving}>{saving ? "Submitting…" : "Submit"}</Button></DialogFooter>
    </div>
  );
}
