import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Building2, Check, Loader2, MapPin, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useUser } from "@clerk/react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  INSTITUTIONS_CATALOG,
  canonicalCountryName,
  isRealUuid,
  makeCatalogId,
  searchCatalogInstitutions,
} from "@/lib/locationCatalog";

type Result = {
  id: string;
  name: string;
  short_name: string | null;
  aliases: string[];
  logo_url: string | null;
  country_name?: string | null;
  city_name: string | null;
  state_name: string | null;
  type_key: string | null;
};

type InstitutionTableRow = {
  id: string;
  name: string;
  short_name: string | null;
  aliases: string[] | null;
  logo_url: string | null;
  countries?: { name?: string | null } | null;
  states?: { name?: string | null } | null;
  cities?: { name?: string | null } | null;
  institution_types?: { key?: string | null } | null;
};

const RECENT_KEY = "onb.recent.institutions";

function inferCatalogCountry(instName: string): string | null {
  const lower = instName.trim().toLowerCase();
  const match = INSTITUTIONS_CATALOG.find(
    (c) => c.name.toLowerCase() === lower || (c.short_name && c.short_name.toLowerCase() === lower),
  );
  return match?.country ?? null;
}

export function InstitutionCombobox({
  value,
  onChange,
  typeKey,
  countryId,
  countryName,
  stateId,
  stateName,
  cityId,
  cityName,
  placeholder = "Search institution…",
}: {
  value: { id: string; name: string } | null;
  onChange: (v: { id: string; name: string } | null) => void;
  typeKey?: string;
  countryId?: string | null;
  countryName?: string | null;
  stateId?: string | null;
  stateName?: string | null;
  cityId?: string | null;
  cityName?: string | null;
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

  const targetCountry = useMemo(() => canonicalCountryName(countryName), [countryName]);

  const recent = useMemo<Result[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as Result[];
      return parsed.filter((r) => {
        if (typeKey === "school" && r.type_key && r.type_key !== "school") return false;
        if (typeKey === "higher_education" && r.type_key === "school") return false;
        if (targetCountry) {
          const rowCountry = canonicalCountryName(r.country_name || inferCatalogCountry(r.name));
          if (rowCountry && rowCountry.toLowerCase() !== targetCountry.toLowerCase()) return false;
        }
        return true;
      });
    } catch {
      return [];
    }
  }, [open, targetCountry, typeKey]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      const safeQ = q.trim();
      const targetCountryLower = targetCountry.toLowerCase();
      const targetStateLower = (stateName ?? "").trim().toLowerCase();
      const targetCityLower = (cityName ?? "").trim().toLowerCase();

      // 1. Authoritative curated catalog scoped strictly to selected country/state/city & school/college type
      const catalogMatches: Result[] = searchCatalogInstitutions({
        query: safeQ,
        countryName: targetCountry || null,
        stateName: stateName ?? null,
        cityName: cityName ?? null,
        typeKey: typeKey ?? null,
        limit: 25,
      });

      // 2. Query Supabase institutions with relational location metadata so we never leak other countries
      let dbMatches: Result[] = [];
      try {
        let req = supabase
          .from("institutions")
          .select(
            "id, name, short_name, aliases, logo_url, countries(name), states(name), cities(name), institution_types(key)",
          )
          .eq("status", "active")
          .order("popularity", { ascending: false })
          .limit(40);

        if (safeQ) {
          const cleanFilter = safeQ.replace(/[%_,()]/g, " ");
          req = req.or(`name.ilike.%${cleanFilter}%,short_name.ilike.%${cleanFilter}%`);
        }

        const { data: tableData, error: tableErr } = await req;
        if (!tableErr && Array.isArray(tableData)) {
          dbMatches = (tableData as unknown as InstitutionTableRow[])
            .map((row) => {
              const rowCountry =
                canonicalCountryName(row.countries?.name) || inferCatalogCountry(row.name) || null;
              return {
                id: row.id,
                name: row.name,
                short_name: row.short_name,
                aliases: row.aliases ?? [],
                logo_url: row.logo_url,
                country_name: rowCountry,
                city_name: row.cities?.name ?? null,
                state_name: row.states?.name ?? null,
                type_key: row.institution_types?.key ?? null,
              };
            })
            .filter((r) => {
              if (typeKey === "school" && r.type_key && r.type_key !== "school") return false;
              if (typeKey && typeKey !== "school" && r.type_key === "school") return false;
              if (targetCountryLower) {
                const rowCountryLower = (r.country_name ?? "").toLowerCase();
                if (!rowCountryLower || rowCountryLower !== targetCountryLower) return false;
              }
              return true;
            });
        } else {
          // Fallback to existing RPC if relational query fails
          const { data: rpcData } = await supabase.rpc("search_institutions", {
            q: safeQ,
            p_state_id: isRealUuid(stateId) ? stateId : null,
            p_type_key: typeKey === "school" ? "school" : null,
            p_limit: 20,
          });
          dbMatches = ((rpcData as Result[]) ?? []).filter((r) => {
            if (typeKey && typeKey !== "school" && r.type_key === "school") return false;
            if (targetCountryLower) {
              const inferred = canonicalCountryName(r.country_name || inferCatalogCountry(r.name));
              if (!inferred || inferred.toLowerCase() !== targetCountryLower) return false;
            }
            return true;
          });
        }
      } catch (err) {
        console.error(err);
      }

      if (cancelled) return;

      // Merge DB results first (real Postgres UUIDs take precedence over synthetic catalog IDs)
      const byName = new Map<string, Result>();
      for (const r of dbMatches) {
        byName.set(r.name.trim().toLowerCase(), r);
      }
      for (const c of catalogMatches) {
        const key = c.name.trim().toLowerCase();
        if (!byName.has(key)) {
          byName.set(key, c);
        } else {
          // Enrich missing city/state/country labels from catalog if DB lacked them
          const existing = byName.get(key)!;
          byName.set(key, {
            ...existing,
            city_name: existing.city_name || c.city_name,
            state_name: existing.state_name || c.state_name,
            country_name: existing.country_name || c.country_name,
          });
        }
      }

      const rank = (item: Result): number => {
        let s = 0;
        if (targetCityLower && (item.city_name ?? "").toLowerCase() === targetCityLower) s += 100;
        if (targetStateLower && (item.state_name ?? "").toLowerCase() === targetStateLower) s += 40;
        if (safeQ) {
          const ql = safeQ.toLowerCase();
          const nl = item.name.toLowerCase();
          const sl = (item.short_name ?? "").toLowerCase();
          if (nl === ql || sl === ql) s += 50;
          else if (nl.startsWith(ql) || sl.startsWith(ql)) s += 30;
          else if (nl.includes(ql) || sl.includes(ql)) s += 15;
        }
        if (isRealUuid(item.id)) s += 5;
        return s;
      };

      const merged = Array.from(byName.values())
        .sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name))
        .slice(0, 25);

      setResults(merged);
      setHighlight(0);
      setLoading(false);
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, open, countryId, targetCountry, stateId, stateName, cityId, cityName, typeKey]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const list = q.trim() ? results : results.length ? results : recent;
  const trimmedQ = q.trim();
  const hasExactMatch =
    trimmedQ.length > 0 &&
    list.some((r) => r.name.trim().toLowerCase() === trimmedQ.toLowerCase());

  const pick = (r: Result) => {
    onChange({ id: r.id, name: r.name });
    setQ(r.name);
    setOpen(false);
    const next = [r, ...recent.filter((x) => x.id !== r.id)].slice(0, 5);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  };

  const pickCustom = () => {
    if (trimmedQ.length < 2) return;
    const customResult: Result = {
      id: makeCatalogId("inst", targetCountry || "custom", cityName || stateName || "local", trimmedQ),
      name: trimmedQ,
      short_name: null,
      aliases: [],
      logo_url: null,
      country_name: targetCountry || null,
      city_name: cityName || null,
      state_name: stateName || null,
      type_key: typeKey ?? null,
    };
    pick(customResult);
  };

  const locationContextLabel = [cityName, stateName, targetCountry].filter(Boolean).join(", ");

  return (
    <div ref={containerRef} className="relative">
      {locationContextLabel && (
        <p className="mb-1.5 text-xs text-muted-foreground flex items-center gap-1">
          <MapPin className="h-3 w-3 text-primary" />
          Showing {typeKey === "school" ? "schools" : "colleges & universities"} in{" "}
          <span className="font-medium text-foreground">{locationContextLabel}</span>
        </p>
      )}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={value ? value.name : q}
          onChange={(e) => {
            setQ(e.target.value);
            if (value) onChange(null);
            setOpen(true);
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
            <div className="p-3 text-sm text-muted-foreground">
              No listed {typeKey === "school" ? "schools" : "institutions"} matched in{" "}
              {locationContextLabel || "this region"}.
            </div>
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
                    <MapPin className="h-3 w-3 shrink-0" />
                    {[r.city_name, r.state_name, r.country_name].filter(Boolean).join(", ") || "Location N/A"}
                  </div>
                  {r.aliases?.length ? (
                    <div className="mt-0.5 text-[10px] text-muted-foreground/70">
                      {r.aliases.slice(0, 3).join(" · ")}
                    </div>
                  ) : null}
                </div>
              </button>
            ))}

          {!loading && trimmedQ.length >= 2 && !hasExactMatch && (
            <button
              type="button"
              onClick={pickCustom}
              className="flex w-full items-center gap-2 border-b border-white/5 px-3 py-2 text-left text-sm text-emerald-400 hover:bg-white/5"
            >
              <Check className="h-4 w-4 shrink-0" />
              Use &ldquo;{trimmedQ}&rdquo;
            </button>
          )}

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
        defaultCity={cityName ?? ""}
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
  defaultCity,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  typeKey?: string;
  userId: string | null;
  prefill: string;
  defaultCity?: string;
}) {
  const [name, setName] = useState(prefill);
  const [city, setCity] = useState(defaultCity ?? "");
  const [website, setWebsite] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(prefill);
    setCity(defaultCity ?? "");
  }, [prefill, defaultCity, open]);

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
