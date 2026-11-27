import { useEffect, useState } from "react";
import { useUser } from "@clerk/clerk-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Building2, Briefcase, Check, X, ShieldAlert } from "lucide-react";
import { Navigate } from "react-router-dom";

type Request = {
  id: string;
  requested_by: string;
  status: string;
  payload: Record<string, unknown>;
  created_at: string;
};

export default function ModerationPage() {
  const { user, isLoaded } = useUser();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [instRows, setInstRows] = useState<Request[]>([]);
  const [compRows, setCompRows] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) return;
    supabase.rpc("has_role", { _user_id: user.id, _role: "admin" as any })
      .then(({ data }) => setIsAdmin(!!data));
  }, [user?.id]);

  const load = async () => {
    setLoading(true);
    const [{ data: i }, { data: c }] = await Promise.all([
      supabase.from("institution_requests").select("*").eq("status", "pending").order("created_at"),
      supabase.from("company_requests").select("*").eq("status", "pending").order("created_at"),
    ]);
    setInstRows((i as Request[]) ?? []);
    setCompRows((c as Request[]) ?? []);
    setLoading(false);
  };

  useEffect(() => { if (isAdmin) load(); }, [isAdmin]);

  const decide = async (table: "institution_requests" | "company_requests", row: Request, approve: boolean) => {
    try {
      if (approve) {
        const target = table === "institution_requests" ? "institutions" : "companies";
        const p = row.payload as Record<string, string>;
        const insertBody: Record<string, unknown> = { name: p.name, status: "active" };
        if (target === "companies") { insertBody.industry = p.industry; insertBody.website = p.website; }
        const { error } = await (supabase.from(target) as any).insert(insertBody);
        if (error) throw error;
      }
      const { error } = await (supabase.from(table) as any)
        .update({ status: approve ? "approved" : "rejected", reviewer_id: user?.id, reviewed_at: new Date().toISOString() })
        .eq("id", row.id);
      if (error) throw error;
      toast.success(approve ? "Approved and added to catalog" : "Rejected");
      load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    }
  };

  if (!isLoaded || isAdmin === null) return <div className="p-8 text-muted-foreground">Loading…</div>;
  if (!isAdmin) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-[#0B1220] p-6">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10"><ShieldAlert className="h-5 w-5 text-primary" /></div>
          <div>
            <h1 className="text-2xl font-semibold">Moderation queue</h1>
            <p className="text-sm text-muted-foreground">Review new institution and company requests.</p>
          </div>
        </div>
        <Tabs defaultValue="inst">
          <TabsList>
            <TabsTrigger value="inst"><Building2 className="mr-2 h-4 w-4" />Institutions ({instRows.length})</TabsTrigger>
            <TabsTrigger value="comp"><Briefcase className="mr-2 h-4 w-4" />Companies ({compRows.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="inst" className="mt-4 space-y-3">
            {loading && <p className="text-muted-foreground">Loading…</p>}
            {!loading && instRows.length === 0 && <p className="text-muted-foreground">Nothing pending.</p>}
            {instRows.map((r) => <RequestCard key={r.id} r={r} onApprove={() => decide("institution_requests", r, true)} onReject={() => decide("institution_requests", r, false)} />)}
          </TabsContent>
          <TabsContent value="comp" className="mt-4 space-y-3">
            {compRows.map((r) => <RequestCard key={r.id} r={r} onApprove={() => decide("company_requests", r, true)} onReject={() => decide("company_requests", r, false)} />)}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function RequestCard({ r, onApprove, onReject }: { r: Request; onApprove: () => void; onReject: () => void }) {
  const p = r.payload || {};
  return (
    <Card className="border-white/10 bg-[#1B2535]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{String((p as any).name ?? "Untitled")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <pre className="whitespace-pre-wrap rounded bg-black/30 p-3 text-xs">{JSON.stringify(p, null, 2)}</pre>
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="outline" onClick={onReject}><X className="mr-1 h-4 w-4" />Reject</Button>
          <Button size="sm" onClick={onApprove}><Check className="mr-1 h-4 w-4" />Approve</Button>
        </div>
      </CardContent>
    </Card>
  );
}
