import { useState, useEffect, useCallback } from "react";
import { useUser } from "@clerk/react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Target, AlertCircle, RefreshCw } from "lucide-react";
import { format } from "date-fns";
import { motion } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import Background3D from "@/components/Background3D";
import CreateGoalDialog from "@/components/CreateGoalDialog";
import GoalCard from "@/components/GoalCard";
import GoalStats from "@/components/GoalStats";
import PomodoroTimer from "@/components/PomodoroTimer";
import CompletedGoalsFilter from "@/components/CompletedGoalsFilter";

interface Goal {
  id: string;
  title: string;
  description: string;
  goal_type: string;
  category: string;
  target_value: number;
  current_value: number;
  unit: string;
  start_date: string;
  target_date: string;
  status: string;
  priority: string;
  is_public: boolean;
  tags: string[];
  created_at: string;
  updated_at: string;
}

interface CompletedGoalRow {
  id: string;
  completed_at: string;
  completed_with_timer: boolean | null;
  coins_earned: number;
  goals: {
    title?: string | null;
    description?: string | null;
    category?: string | null;
    target_value?: number | null;
    unit?: string | null;
  } | null;
}

const Goals = () => {
  const { user } = useUser();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { t } = useTranslation();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("active");
  const [completedGoals, setCompletedGoals] = useState<CompletedGoalRow[]>([]);
  const [filterStartDate, setFilterStartDate] = useState<Date | null>(null);
  const [filterEndDate, setFilterEndDate] = useState<Date | null>(null);

  const fetchGoals = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setFetchError(null);
    try {
      const { data, error } = await supabase
        .from("goals")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setGoals(data || []);
    } catch {
      console.error("Error fetching goals");
      setFetchError("Could not load your goals. Check your connection and try again.");
      toast({
        title: "Error",
        description: "Failed to load goals",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [user?.id, toast]);

  const fetchCompletedGoals = useCallback(async () => {
    if (!user?.id) return;
    try {
      let query = supabase
        .from("goal_completions")
        .select(`
          *,
          goals (
            title,
            description,
            category,
            target_value,
            unit
          )
        `)
        .eq("user_id", user.id)
        .order("completed_at", { ascending: false });

      if (filterStartDate) {
        query = query.gte("completed_at", filterStartDate.toISOString());
      }
      if (filterEndDate) {
        query = query.lte("completed_at", filterEndDate.toISOString());
      }

      const { data, error } = await query;

      if (error) throw error;
      setCompletedGoals((data ?? []) as unknown as CompletedGoalRow[]);
    } catch {
      console.error("Error fetching completed goals");
    }
  }, [user?.id, filterStartDate, filterEndDate]);

  useEffect(() => {
    if (!user) {
      navigate("/sign-in");
      return;
    }
    void fetchGoals();
  }, [user, navigate, fetchGoals]);

  useEffect(() => {
    if (user) {
      void fetchCompletedGoals();
    }
  }, [user, fetchCompletedGoals]);

  const filteredGoals = goals.filter((goal) => {
    if (activeTab === "all") return true;
    return goal.status === activeTab;
  });

  const handleGoalCreated = () => {
    fetchGoals();
    setCreateDialogOpen(false);
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-background">
      <Background3D />
      <Header />
      
      <main className="relative z-10 container mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          {/* Header Section */}
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
            <div className="min-w-0">
              <h1 className="text-3xl sm:text-4xl font-bold bg-gradient-primary bg-clip-text text-transparent mb-2">
                {t('goals.myGoals')}
              </h1>
              <p className="text-muted-foreground">
                {t('goals.trackProgress')}
              </p>
            </div>
            <Button
              onClick={() => setCreateDialogOpen(true)}
              className="gap-2 w-full sm:w-auto shrink-0"
              size="lg"
            >
              <Plus className="w-5 h-5" />
              {t('goals.createGoal')}
            </Button>
          </div>

          {/* Stats Section */}
          <GoalStats goals={goals} />

          {/* Pomodoro Timer */}
          <div className="mt-8">
            <PomodoroTimer
              onGoalsChanged={() => {
                void fetchGoals();
                void fetchCompletedGoals();
              }}
            />
          </div>

          {/* Goals List */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-8">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto gap-1 p-1">
              <TabsTrigger value="all" className="py-2">{t('goals.allGoals')}</TabsTrigger>
              <TabsTrigger value="active" className="py-2">{t('goals.active')}</TabsTrigger>
              <TabsTrigger value="completed" className="py-2">{t('goals.completed')}</TabsTrigger>
              <TabsTrigger value="paused" className="py-2">{t('goals.paused')}</TabsTrigger>
            </TabsList>

            <TabsContent value={activeTab} className="mt-6">
              {activeTab === "completed" && (
                <CompletedGoalsFilter
                  userId={user?.id || ""}
                  onFilterChange={(start, end) => {
                    setFilterStartDate(start);
                    setFilterEndDate(end);
                  }}
                />
              )}
              
              {loading ? (
                <div className="text-center py-12">
                  <div className="animate-spin w-12 h-12 border-4 border-primary border-t-transparent rounded-full mx-auto"></div>
                  <p className="mt-4 text-muted-foreground">{t('goals.loading')}</p>
                </div>
              ) : fetchError ? (
                <Card className="text-center py-12 px-4">
                  <CardHeader>
                    <AlertCircle className="w-12 h-12 mx-auto text-destructive mb-3" />
                    <CardTitle>Failed to load goals</CardTitle>
                    <CardDescription>{fetchError}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button onClick={() => void fetchGoals()} variant="outline" className="gap-2">
                      <RefreshCw className="w-4 h-4" />
                      Try Again
                    </Button>
                  </CardContent>
                </Card>
              ) : activeTab === "completed" ? (
                completedGoals.length === 0 ? (
                  <Card className="text-center py-12">
                    <CardHeader>
                      <Target className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
                      <CardTitle>No Completed Goals</CardTitle>
                      <CardDescription>
                        Complete goals using the Pomodoro timer to see them here.
                      </CardDescription>
                    </CardHeader>
                  </Card>
                ) : (
                  <div className="space-y-4">
                    {completedGoals.map((completion) => (
                      <Card key={completion.id} className="p-6">
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <h3 className="text-xl font-semibold mb-2">
                              {completion.goals?.title || 'Untitled Goal'}
                            </h3>
                            <p className="text-muted-foreground mb-3">
                              {completion.goals?.description || 'No description'}
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Badge variant="outline">{completion.goals?.category}</Badge>
                              {completion.completed_with_timer && (
                                <Badge variant="secondary">✓ Timer Used</Badge>
                              )}
                              <Badge className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20">
                                +{completion.coins_earned} coins
                              </Badge>
                            </div>
                          </div>
                          <div className="text-right text-sm text-muted-foreground">
                            <p>{format(new Date(completion.completed_at), "PPP")}</p>
                            <p>{format(new Date(completion.completed_at), "p")}</p>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )
              ) : filteredGoals.length === 0 ? (
                <Card className="text-center py-12">
                  <CardHeader>
                    <Target className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
                    <CardTitle>{t('goals.noGoals')}</CardTitle>
                    <CardDescription>
                      {t('goals.createFirst')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button onClick={() => setCreateDialogOpen(true)} className="gap-2">
                      <Plus className="w-4 h-4" />
                      {t('goals.createYourFirst')}
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredGoals.map((goal) => (
                    <GoalCard
                      key={goal.id}
                      goal={goal}
                      onUpdate={fetchGoals}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>

          {/* Create Goal Dialog */}
          <CreateGoalDialog
            open={createDialogOpen}
            onOpenChange={setCreateDialogOpen}
            onSuccess={handleGoalCreated}
          />
        </motion.div>
      </main>
      <Footer />
    </div>
  );
};

export default Goals;
