import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Row = { id: string; name: string };

export type LocationValue = {
  country_id: string | null;
  state_id: string | null;
  district_id: string | null;
  city_id: string | null;
};

export function CascadingLocation({
  value,
  onChange,
}: {
  value: LocationValue;
  onChange: (v: LocationValue) => void;
}) {
  const [countries, setCountries] = useState<Row[]>([]);
  const [states, setStates] = useState<Row[]>([]);
  const [districts, setDistricts] = useState<Row[]>([]);
  const [cities, setCities] = useState<Row[]>([]);

  useEffect(() => {
    supabase
      .from("countries")
      .select("id, name")
      .order("name")
      .then(({ data }) => setCountries(data ?? []));
  }, []);

  useEffect(() => {
    if (!value.country_id) return setStates([]);
    supabase
      .from("states")
      .select("id, name")
      .eq("country_id", value.country_id)
      .order("name")
      .then(({ data }) => setStates(data ?? []));
  }, [value.country_id]);

  useEffect(() => {
    if (!value.state_id) return setDistricts([]);
    supabase
      .from("districts")
      .select("id, name")
      .eq("state_id", value.state_id)
      .order("name")
      .then(({ data }) => setDistricts(data ?? []));
  }, [value.state_id]);

  useEffect(() => {
    if (!value.district_id) return setCities([]);
    supabase
      .from("cities")
      .select("id, name")
      .eq("district_id", value.district_id)
      .order("name")
      .then(({ data }) => setCities(data ?? []));
  }, [value.district_id]);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field label="Country">
        <Select
          value={value.country_id ?? undefined}
          onValueChange={(v) =>
            onChange({ country_id: v, state_id: null, district_id: null, city_id: null })
          }
        >
          <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
          <SelectContent>
            {countries.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="State">
        <Select
          value={value.state_id ?? undefined}
          disabled={!value.country_id}
          onValueChange={(v) =>
            onChange({ ...value, state_id: v, district_id: null, city_id: null })
          }
        >
          <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
          <SelectContent>
            {states.map((s) => (
              <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="District">
        <Select
          value={value.district_id ?? undefined}
          disabled={!value.state_id}
          onValueChange={(v) => onChange({ ...value, district_id: v, city_id: null })}
        >
          <SelectTrigger><SelectValue placeholder="Select district" /></SelectTrigger>
          <SelectContent>
            {districts.map((d) => (
              <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="City">
        <Select
          value={value.city_id ?? undefined}
          disabled={!value.district_id}
          onValueChange={(v) => onChange({ ...value, city_id: v })}
        >
          <SelectTrigger><SelectValue placeholder="Select city" /></SelectTrigger>
          <SelectContent>
            {cities.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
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
