import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import FullscreenPomodoroTimer from "@/components/FullscreenPomodoroTimer";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import {
  Target,
  Calendar,
  TrendingUp,
  CheckCircle2,
  Clock,
  AlertCircle,
  Play,
  Pause,
  Trash2,
} from "lucide-react";
import { format } from "date-fns";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";

interface Goal {
  id: string;
  title: string;
  description: string;
  goal_type: string;
  target_value: number;
  current_value: number;
  unit: string;
  target_date: string;
  status: string;
  priority: string;
}

interface GoalCardProps {
  goal: Goal;
  onUpdate: () => void;
}

const GoalCard = ({ goal, onUpdate }: GoalCardProps) => {
  const { toast } = useToast();
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [updateValue, setUpdateValue] = useState(goal.current_value);
  const [updating, setUpdating] = useState(false);
  const [showFullscreenTimer, setShowFullscreenTimer] = useState(false);

  const progress = (goal.current_value / goal.target_value) * 100;

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "critical": return "bg-destructive text-destructive-foreground";
      case "high": return "bg-orange-500 text-white";
      case "medium": return "bg-secondary text-secondary-foreground";
      case "low": return "bg-muted text-muted-foreground";
      default: return "bg-secondary";
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed": return <CheckCircle2 className="w-4 h-4" />;
      case "active": return <Play className="w-4 h-4" />;
      case "paused": return <Pause className="w-4 h-4" />;
      default: return <Clock className="w-4 h-4" />;
    }
  };

  const handleUpdateProgress = async () => {
    setUpdating(true);
    try {
      const newStatus = updateValue >= goal.target_value ? "completed" : goal.status;
      
      const { error } = await supabase
        .from("goals")
        .update({ 
          current_value: updateValue,
          status: newStatus
        })
        .eq("id", goal.id);

      if (error) throw error;

      // Log progress
      await supabase.from("goal_progress").insert({
        goal_id: goal.id,
        value: updateValue,
      });

      toast({
        title: "Progress updated!",
        description: newStatus === "completed" ? "🎉 Goal completed!" : "Keep going!",
      });

      onUpdate();
    } catch {
      console.error("Error updating progress");
      toast({
        title: "Error",
        description: "Failed to update progress",
        variant: "destructive",
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleDelete = async () => {
    try {
      const { error } = await supabase
        .from("goals")
        .delete()
        .eq("id", goal.id);

      if (error) throw error;

      toast({
        title: "Goal deleted",
        description: "Your goal has been removed",
      });

      onUpdate();
    } catch {
      console.error("Error deleting goal");
      toast({
        title: "Error",
        description: "Failed to delete goal",
        variant: "destructive",
      });
    }
  };

  return (
    <>
      {showFullscreenTimer && (
        <FullscreenPomodoroTimer
          goalId={goal.id}
          goalTitle={goal.title}
          onClose={() => setShowFullscreenTimer(false)}
          onGoalComplete={onUpdate}
        />
      )}
      
      <Card 
        className="hover:shadow-lg transition-shadow cursor-pointer"
        onClick={() => setShowFullscreenTimer(true)}
      >
        <CardHeader>
          <div className="flex justify-between items-start mb-2">
            <Badge className={getPriorityColor(goal.priority)}>
              {goal.priority}
            </Badge>
            <div className="flex gap-2">
              {getStatusIcon(goal.status)}
              <span className="text-sm capitalize">{goal.status}</span>
            </div>
          </div>
          <CardTitle className="text-xl">{goal.title}</CardTitle>
          <CardDescription className="line-clamp-2">
            {goal.description}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div>
            <div className="flex justify-between text-sm mb-2">
              <span>Progress</span>
              <span className="font-semibold">
                {goal.current_value} / {goal.target_value} {goal.unit}
              </span>
            </div>
            <Progress value={progress} className="h-2" />
            <p className="text-xs text-muted-foreground mt-1">
              {progress.toFixed(1)}% complete
            </p>
          </div>

          {goal.target_date && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calendar className="w-4 h-4" />
              Target: {format(new Date(goal.target_date), "MMM dd, yyyy")}
            </div>
          )}

          <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
            <Input
              type="number"
              value={updateValue}
              onChange={(e) => setUpdateValue(Number(e.target.value))}
              max={goal.target_value}
              min={0}
              className="flex-1"
            />
            <Button
              onClick={(e) => {
                e.stopPropagation();
                handleUpdateProgress();
              }}
              disabled={updating || updateValue === goal.current_value}
              size="sm"
            >
              {updating ? "Updating..." : "Update"}
            </Button>
          </div>

          <div className="flex gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setShowFullscreenTimer(true);
              }}
              className="flex-1"
            >
              <Play className="w-4 h-4 mr-2" />
              Start Timer
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteDialogOpen(true);
              }}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this goal and all its progress data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default GoalCard;
