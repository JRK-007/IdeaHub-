import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Target, TrendingUp, CheckCircle2, Clock } from "lucide-react";

interface Goal {
  status: string;
  current_value: number;
  target_value: number;
}

interface GoalStatsProps {
  goals: Goal[];
}

const GoalStats = ({ goals }: GoalStatsProps) => {
  const totalGoals = goals.length;
  const activeGoals = goals.filter((g) => g.status === "active").length;
  const completedGoals = goals.filter((g) => g.status === "completed").length;
  const averageProgress =
    goals.length > 0
      ? goals.reduce((acc, g) => acc + (g.current_value / g.target_value) * 100, 0) / goals.length
      : 0;

  const stats = [
    {
      title: "Total Goals",
      value: totalGoals,
      icon: Target,
      color: "text-primary",
    },
    {
      title: "Active Goals",
      value: activeGoals,
      icon: Clock,
      color: "text-secondary",
    },
    {
      title: "Completed",
      value: completedGoals,
      icon: CheckCircle2,
      color: "text-accent",
    },
    {
      title: "Average Progress",
      value: `${averageProgress.toFixed(1)}%`,
      icon: TrendingUp,
      color: "text-secondary",
    },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat, index) => (
        <Card key={index}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
            <stat.icon className={`w-4 h-4 ${stat.color}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stat.value}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};

export default GoalStats;
