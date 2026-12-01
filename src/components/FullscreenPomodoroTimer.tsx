import { useState, useEffect } from "react";
import { useUser } from "@clerk/react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { X, Settings, Play, Pause, RotateCcw, Coffee, Brain, Sparkles, Video, Clock } from "lucide-react";
import { motion } from "framer-motion";
import { StudyFromVideoWorkspace } from "@/components/pomodoro/StudyFromVideoWorkspace";

interface FullscreenPomodoroTimerProps {
  goalId: string;
  goalTitle: string;
  onClose: () => void;
  onGoalComplete?: () => void;
}

const FullscreenPomodoroTimer = ({ goalId, goalTitle, onClose, onGoalComplete }: FullscreenPomodoroTimerProps) => {
  const { user } = useUser();
  const { toast } = useToast();
  const [studyMode, setStudyMode] = useState<"classic" | "video">("classic");
  
  // Timer settings (in minutes)
  const [focusDuration, setFocusDuration] = useState(25);
  const [shortBreakDuration, setShortBreakDuration] = useState(5);
  const [longBreakDuration, setLongBreakDuration] = useState(15);
  
  // Timer state
  const [minutes, setMinutes] = useState(focusDuration);
  const [seconds, setSeconds] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<"focus" | "shortBreak" | "longBreak">("focus");
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  
  // Theme color
  const [themeColor, setThemeColor] = useState("#3B82F6");

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    if (isActive) {
      interval = setInterval(() => {
        if (seconds === 0) {
          if (minutes === 0) {
            handleTimerComplete();
          } else {
            setMinutes(minutes - 1);
            setSeconds(59);
          }
        } else {
          setSeconds(seconds - 1);
        }
      }, 1000);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isActive, minutes, seconds]);

  const handleTimerComplete = async () => {
    setIsActive(false);
    
    if (mode === "focus") {
      const newSessionsCompleted = sessionsCompleted + 1;
      setSessionsCompleted(newSessionsCompleted);
      
      // Award 0.5 coins for completing focus session
      try {
        const { data: userData } = await supabase
          .from("user_coins")
          .select("total_coins")
          .eq("user_id", user?.id)
          .single();

        if (userData) {
          await supabase
            .from("user_coins")
            .update({ total_coins: userData.total_coins + 0.5 })
            .eq("user_id", user?.id);
        } else {
          await supabase
            .from("user_coins")
            .insert({ user_id: user?.id, total_coins: 0.5 });
        }

        toast({
          title: "🎉 Focus session complete!",
          description: `You earned 0.5 coins! Total sessions: ${newSessionsCompleted}`,
        });
      } catch {
        console.error("Error updating coins");
      }

      // Switch to break (long break after every 2 sessions)
      if (newSessionsCompleted % 2 === 0) {
        setMode("longBreak");
        setMinutes(longBreakDuration);
        toast({
          title: "☕ Long Break Time!",
          description: `Take a ${longBreakDuration} minute break to recharge.`,
        });
      } else {
        setMode("shortBreak");
        setMinutes(shortBreakDuration);
        toast({
          title: "☕ Short Break Time!",
          description: `Take a ${shortBreakDuration} minute break.`,
        });
      }
      setSeconds(0);
    } else {
      // Break finished, go back to focus
      setMode("focus");
      setMinutes(focusDuration);
      setSeconds(0);
      
      toast({
        title: "🎯 Break over!",
        description: "Ready for another focus session?",
      });
    }
  };

  const toggleTimer = () => {
    setIsActive(!isActive);
  };

  const resetTimer = () => {
    setIsActive(false);
    setSeconds(0);
    switch (mode) {
      case "focus":
        setMinutes(focusDuration);
        break;
      case "shortBreak":
        setMinutes(shortBreakDuration);
        break;
      case "longBreak":
        setMinutes(longBreakDuration);
        break;
    }
  };

  const totalSeconds = mode === "focus" 
    ? focusDuration * 60 
    : mode === "shortBreak" 
    ? shortBreakDuration * 60 
    : longBreakDuration * 60;
  
  const currentSeconds = minutes * 60 + seconds;
  const progressPercentage = ((totalSeconds - currentSeconds) / totalSeconds) * 100;

  const handleCompleteGoal = async () => {
    if (sessionsCompleted === 0) {
      toast({
        title: "Complete at least one session",
        description: "You need to complete at least one Pomodoro session to mark this goal as complete.",
        variant: "destructive",
      });
      return;
    }

    try {
      // Mark goal as completed
      await supabase
        .from("goals")
        .update({ status: "completed" })
        .eq("id", goalId);

      // Record completion
      await supabase
        .from("goal_completions")
        .insert({
          goal_id: goalId,
          user_id: user?.id,
          completed_with_timer: true,
          coins_earned: 0.5,
        });

      toast({
        title: "🎉 Goal completed!",
        description: "Great work on completing your goal with focused sessions!",
      });

      onGoalComplete?.();
      onClose();
    } catch {
      console.error("Error completing goal");
      toast({
        title: "Error",
        description: "Failed to complete goal",
        variant: "destructive",
      });
    }
  };

  const getModeIcon = () => {
    switch (mode) {
      case "focus":
        return <Brain className="w-8 h-8" />;
      case "shortBreak":
        return <Coffee className="w-8 h-8" />;
      case "longBreak":
        return <Sparkles className="w-8 h-8" />;
    }
  };

  const getModeText = () => {
    switch (mode) {
      case "focus":
        return "Focus Time";
      case "shortBreak":
        return "Short Break";
      case "longBreak":
        return "Long Break";
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: themeColor + "20" }}
    >
      <div className="absolute inset-0 backdrop-blur-sm bg-background/80" />
      
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="relative z-10 w-full max-w-4xl mx-4"
      >
        <Card className="p-6 sm:p-8 bg-card/95 backdrop-blur-xl border-2 max-h-[90vh] overflow-y-auto" style={{ borderColor: themeColor }}>
          {/* Header */}
          <div className="flex flex-wrap justify-between items-start gap-4 mb-6 sm:mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold mb-2" style={{ color: themeColor }}>
                {goalTitle}
              </h2>
              <div className="flex items-center gap-2 text-muted-foreground">
                {studyMode === "video" ? (
                  <>
                    <Video className="w-6 h-6" />
                    <span className="text-base sm:text-lg font-medium">Study from video</span>
                  </>
                ) : (
                  <>
                    {getModeIcon()}
                    <span className="text-base sm:text-lg font-medium">{getModeText()}</span>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setStudyMode("classic")}
                  className={`rounded-sm px-2.5 py-1.5 font-medium transition-colors flex items-center gap-1.5 ${
                    studyMode === "classic"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  Focus Timer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsActive(false);
                    setStudyMode("video");
                  }}
                  className={`rounded-sm px-2.5 py-1.5 font-medium transition-colors flex items-center gap-1.5 ${
                    studyMode === "video"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  Study from video
                </button>
              </div>

              {studyMode === "classic" && (
              <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline" size="icon">
                    <Settings className="w-5 h-5" />
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Timer Settings</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label>Focus Duration (minutes)</Label>
                      <Input
                        type="number"
                        value={focusDuration}
                        onChange={(e) => setFocusDuration(Number(e.target.value))}
                        min={1}
                        max={60}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Short Break (minutes)</Label>
                      <Input
                        type="number"
                        value={shortBreakDuration}
                        onChange={(e) => setShortBreakDuration(Number(e.target.value))}
                        min={1}
                        max={30}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Long Break (minutes)</Label>
                      <Input
                        type="number"
                        value={longBreakDuration}
                        onChange={(e) => setLongBreakDuration(Number(e.target.value))}
                        min={10}
                        max={60}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Theme Color</Label>
                      <Input
                        type="color"
                        value={themeColor}
                        onChange={(e) => setThemeColor(e.target.value)}
                      />
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
              )}
              <Button variant="ghost" size="icon" onClick={onClose}>
                <X className="w-5 h-5" />
              </Button>
            </div>
          </div>

          {studyMode === "video" ? (
            <StudyFromVideoWorkspace goalId={goalId} defaultTopic={goalTitle} />
          ) : (
            <>
          {/* Timer Display */}
          <div className="text-center mb-8">
            <motion.div
              key={`${minutes}-${seconds}`}
              initial={{ scale: 1.1 }}
              animate={{ scale: 1 }}
              className="text-8xl font-bold mb-4 font-mono"
              style={{ color: themeColor }}
            >
              {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
            </motion.div>
            
            <Progress value={progressPercentage} className="h-3 mb-6" />
            
            <div className="flex justify-center gap-4 mb-6">
              <Button
                onClick={toggleTimer}
                size="lg"
                className="px-8"
                style={{ backgroundColor: themeColor }}
              >
                {isActive ? (
                  <>
                    <Pause className="w-5 h-5 mr-2" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5 mr-2" />
                    Start
                  </>
                )}
              </Button>
              <Button onClick={resetTimer} variant="outline" size="lg">
                <RotateCcw className="w-5 h-5 mr-2" />
                Reset
              </Button>
            </div>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <Card className="p-4 text-center">
              <p className="text-sm text-muted-foreground mb-1">Sessions Completed</p>
              <p className="text-3xl font-bold" style={{ color: themeColor }}>
                {sessionsCompleted}
              </p>
            </Card>
            <Card className="p-4 text-center">
              <p className="text-sm text-muted-foreground mb-1">Coins Earned</p>
              <p className="text-3xl font-bold text-yellow-500">
                {(sessionsCompleted * 0.5).toFixed(1)}
              </p>
            </Card>
          </div>

          {/* Complete Goal Button */}
          <Button
            onClick={handleCompleteGoal}
            className="w-full"
            size="lg"
            variant="default"
            style={{ backgroundColor: themeColor }}
          >
            Complete Goal & Earn Coins
          </Button>
            </>
          )}
        </Card>
      </motion.div>
    </motion.div>
  );
};

export default FullscreenPomodoroTimer;
