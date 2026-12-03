import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LOCATION_STATES_CATALOG,
  getCatalogCities,
  getCatalogDistricts,
  getCatalogStates,
  isRealUuid,
  makeCatalogId,
} from "@/lib/locationCatalog";

type Row = { id: string; name: string };

export type LocationValue = {
  country_id: string | null;
  state_id: string | null;
  district_id: string | null;
  city_id: string | null;
  country_name?: string | null;
  state_name?: string | null;
  district_name?: string | null;
  city_name?: string | null;
};

function mergeNamedRows(dbRows: Row[], catalogNames: string[], kind: "state" | "district" | "city", prefix: string): Row[] {
  const seen = new Map<string, Row>();
  for (const r of dbRows) {
    const key = r.name.trim().toLowerCase();
    if (key && !seen.has(key)) seen.set(key, r);
  }
  for (const name of catalogNames) {
    const key = name.trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.set(key, { id: makeCatalogId(kind, prefix, name), name });
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function CascadingLocation({
  value,
  onChange,
  onStatesLoaded,
}: {
  value: LocationValue;
  onChange: (v: LocationValue) => void;
  /** Reports whether the chosen country has any states in our data (null while loading). */
  onStatesLoaded?: (hasStates: boolean | null) => void;
}) {
  const [countries, setCountries] = useState<Row[]>([]);
  const [states, setStates] = useState<Row[]>([]);
  const [districts, setDistricts] = useState<Row[]>([]);
  const [cities, setCities] = useState<Row[]>([]);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from("countries")
      .select("id, name")
      .order("name")
      .then(({ data }) => {
        if (cancelled) return;
        const dbCountries = (data ?? []) as Row[];
        if (dbCountries.length > 0) {
          const catalogExtra = Object.keys(LOCATION_STATES_CATALOG);
          const seen = new Map<string, Row>();
          for (const c of dbCountries) seen.set(c.name.trim().toLowerCase(), c);
          for (const name of catalogExtra) {
            if (!seen.has(name.toLowerCase())) {
              seen.set(name.toLowerCase(), { id: makeCatalogId("country", name), name });
            }
          }
          setCountries(Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name)));
        } else {
          setCountries(
            Object.keys(LOCATION_STATES_CATALOG)
              .sort((a, b) => a.localeCompare(b))
              .map((name) => ({ id: makeCatalogId("country", name), name })),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedCountryName = useMemo(
    () =>
      value.country_name ||
      countries.find((c) => c.id === value.country_id)?.name ||
      null,
    [value.country_name, value.country_id, countries],
  );

  const selectedStateName = useMemo(
    () =>
      value.state_name ||
      states.find((s) => s.id === value.state_id)?.name ||
      null,
    [value.state_name, value.state_id, states],
  );

  const selectedDistrictName = useMemo(
    () =>
      value.district_name ||
      districts.find((d) => d.id === value.district_id)?.name ||
      null,
    [value.district_name, value.district_id, districts],
  );

  useEffect(() => {
    if (!value.country_id) {
      setStates([]);
      onStatesLoaded?.(null);
      return;
    }
    onStatesLoaded?.(null);
    let cancelled = false;

    const loadStates = async () => {
      let dbRows: Row[] = [];
      if (isRealUuid(value.country_id)) {
        const { data } = await supabase
          .from("states")
          .select("id, name")
          .eq("country_id", value.country_id)
          .order("name");
        dbRows = (data ?? []) as Row[];
      }
      if (cancelled) return;
      const catalogNames = getCatalogStates(selectedCountryName).map((s) => s.name);
      const merged = mergeNamedRows(dbRows, catalogNames, "state", selectedCountryName || value.country_id || "");
      setStates(merged);
      onStatesLoaded?.(merged.length > 0);
    };

    void loadStates();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.country_id, selectedCountryName]);

  useEffect(() => {
    if (!value.state_id) {
      setDistricts([]);
      return;
    }
    let cancelled = false;

    const loadDistricts = async () => {
      let dbRows: Row[] = [];
      if (isRealUuid(value.state_id)) {
        const { data } = await supabase
          .from("districts")
          .select("id, name")
          .eq("state_id", value.state_id)
          .order("name");
        dbRows = (data ?? []) as Row[];
      }
      if (cancelled) return;
      const catalogNames = getCatalogDistricts(selectedCountryName, selectedStateName).map((d) => d.name);
      // If DB only seeded a 1:1 placeholder district matching the state name and catalog has real districts,
      // prefer the real catalog districts alongside any non-duplicate DB rows.
      const filteredDb =
        catalogNames.length > 0 && selectedStateName
          ? dbRows.filter((d) => d.name.trim().toLowerCase() !== selectedStateName.trim().toLowerCase())
          : dbRows;
      const merged = mergeNamedRows(
        filteredDb.length > 0 ? filteredDb : dbRows,
        catalogNames,
        "district",
        `${selectedCountryName || ""}:${selectedStateName || value.state_id}`,
      );
      setDistricts(merged);
    };

    void loadDistricts();
    return () => {
      cancelled = true;
    };
  }, [value.state_id, selectedCountryName, selectedStateName]);

  useEffect(() => {
    if (!value.district_id) {
      setCities([]);
      return;
    }
    let cancelled = false;

    const loadCities = async () => {
      let dbRows: Row[] = [];
      if (isRealUuid(value.district_id)) {
        const { data } = await supabase
          .from("cities")
          .select("id, name")
          .eq("district_id", value.district_id)
          .order("name");
        dbRows = (data ?? []) as Row[];
      }
      if (cancelled) return;
      const catalogNames = getCatalogCities(selectedCountryName, selectedStateName, selectedDistrictName);
      const filteredDb =
        catalogNames.length > 0 && selectedStateName
          ? dbRows.filter(
              (c) =>
                c.name.trim().toLowerCase() !== selectedStateName.trim().toLowerCase() ||
                catalogNames.some((cn) => cn.toLowerCase() === c.name.trim().toLowerCase()),
            )
          : dbRows;
      const merged = mergeNamedRows(
        filteredDb.length > 0 ? filteredDb : dbRows,
        catalogNames,
        "city",
        `${selectedCountryName || ""}:${selectedStateName || ""}:${selectedDistrictName || value.district_id}`,
      );
      setCities(merged);
    };

    void loadCities();
    return () => {
      cancelled = true;
    };
  }, [value.district_id, selectedCountryName, selectedStateName, selectedDistrictName]);

  const isUk = selectedCountryName?.toLowerCase() === "united kingdom";
  const stateLabel = isUk ? "Country / Region" : "State / Region";
  const districtLabel = isUk ? "County / Borough" : "District / County";
  const cityLabel = "City / Town";

  return (
    <div className="flex flex-col gap-4">
      <Field label="Country">
        <Select
          value={value.country_id ?? undefined}
          onValueChange={(v) => {
            const c = countries.find((x) => x.id === v);
            onChange({
              country_id: v,
              state_id: null,
              district_id: null,
              city_id: null,
              country_name: c?.name ?? null,
              state_name: null,
              district_name: null,
              city_name: null,
            });
          }}
        >
          <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
          <SelectContent>
            {countries.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {states.length > 0 && (
        <Field label={stateLabel}>
          <Select
            value={value.state_id ?? undefined}
            disabled={!value.country_id}
            onValueChange={(v) => {
              const s = states.find((x) => x.id === v);
              onChange({
                ...value,
                country_name: selectedCountryName,
                state_id: v,
                state_name: s?.name ?? null,
                district_id: null,
                district_name: null,
                city_id: null,
                city_name: null,
              });
            }}
          >
            <SelectTrigger><SelectValue placeholder={`Select ${stateLabel.toLowerCase()}`} /></SelectTrigger>
            <SelectContent>
              {states.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {districts.length > 0 && (
        <Field label={districtLabel}>
          <Select
            value={value.district_id ?? undefined}
            disabled={!value.state_id}
            onValueChange={(v) => {
              const d = districts.find((x) => x.id === v);
              onChange({
                ...value,
                country_name: selectedCountryName,
                state_name: selectedStateName,
                district_id: v,
                district_name: d?.name ?? null,
                city_id: null,
                city_name: null,
              });
            }}
          >
            <SelectTrigger><SelectValue placeholder={`Select ${districtLabel.toLowerCase()}`} /></SelectTrigger>
            <SelectContent>
              {districts.map((d) => (
                <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      {cities.length > 0 && (
        <Field label={cityLabel}>
          <Select
            value={value.city_id ?? undefined}
            disabled={!value.district_id}
            onValueChange={(v) => {
              const c = cities.find((x) => x.id === v);
              onChange({
                ...value,
                country_name: selectedCountryName,
                state_name: selectedStateName,
                district_name: selectedDistrictName,
                city_id: v,
                city_name: c?.name ?? null,
              });
            }}
          >
            <SelectTrigger><SelectValue placeholder={`Select ${cityLabel.toLowerCase()}`} /></SelectTrigger>
            <SelectContent>
              {cities.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs uppercase tracking-wide text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
