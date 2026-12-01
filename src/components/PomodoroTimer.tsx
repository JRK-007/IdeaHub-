import { useState, useEffect } from "react";
import { useUser } from "@clerk/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Play, Pause, RotateCcw, Clock, Coffee, Trophy, Video } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { StudyFromVideoWorkspace } from "@/components/pomodoro/StudyFromVideoWorkspace";

const PomodoroTimer = () => {
  const { user } = useUser();
  const [studyMode, setStudyMode] = useState<"classic" | "video">("classic");
  const [minutes, setMinutes] = useState(25);
  const [seconds, setSeconds] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<"focus" | "break">("focus");
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [coinsEarned, setCoinsEarned] = useState(0);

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
    } else if (interval) {
      clearInterval(interval);
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isActive, minutes, seconds]);

  const handleTimerComplete = async () => {
    setIsActive(false);
    
    if (mode === "focus") {
      // Award coins for completing a focus session
      const coinsToAward = 10;
      setCoinsEarned((prev) => prev + coinsToAward);
      setSessionsCompleted((prev) => prev + 1);

      // Update user coins in database
      try {
        const { data: currentCoins } = await supabase
          .from("user_coins")
          .select("total_coins")
          .eq("user_id", user?.id)
          .single();

        if (currentCoins) {
          await supabase
            .from("user_coins")
            .update({ total_coins: currentCoins.total_coins + coinsToAward })
            .eq("user_id", user?.id);
        }

        toast.success(`🎉 Focus session complete! +${coinsToAward} coins earned!`, {
          description: "Take a short break to recharge.",
        });
      } catch {
        console.error("Error updating coins");
      }

      // Switch to break mode
      setMode("break");
      setMinutes(5);
      setSeconds(0);
    } else {
      toast.success("☕ Break complete! Ready for another focus session?");
      setMode("focus");
      setMinutes(25);
      setSeconds(0);
    }
  };

  const toggleTimer = () => {
    setIsActive(!isActive);
  };

  const resetTimer = () => {
    setIsActive(false);
    if (mode === "focus") {
      setMinutes(25);
    } else {
      setMinutes(5);
    }
    setSeconds(0);
  };

  const switchMode = () => {
    setIsActive(false);
    if (mode === "focus") {
      setMode("break");
      setMinutes(5);
    } else {
      setMode("focus");
      setMinutes(25);
    }
    setSeconds(0);
  };

  const totalSeconds = mode === "focus" ? 25 * 60 : 5 * 60;
  const currentSeconds = minutes * 60 + seconds;
  const progressPercentage = ((totalSeconds - currentSeconds) / totalSeconds) * 100;

  return (
    <Card className="hover-lift">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-primary" />
              Pomodoro Timer
            </CardTitle>
            <CardDescription>
              Stay focused, study from YouTube chapters, and track progress
            </CardDescription>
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
                Timer
              </button>
              <button
                type="button"
                onClick={() => setStudyMode("video")}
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
              <Badge variant={mode === "focus" ? "default" : "secondary"} className="gap-1">
                {mode === "focus" ? <Clock className="w-3 h-3" /> : <Coffee className="w-3 h-3" />}
                {mode === "focus" ? "Focus Mode" : "Break Time"}
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {studyMode === "video" ? (
          <StudyFromVideoWorkspace />
        ) : (
          <>
        {/* Timer Display */}
        <motion.div
          className="text-center"
          animate={isActive ? { scale: [1, 1.02, 1] } : {}}
          transition={{ duration: 1, repeat: isActive ? Infinity : 0 }}
        >
          <div className="text-7xl font-bold bg-gradient-primary bg-clip-text text-transparent mb-4">
            {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
          </div>
          <Progress value={progressPercentage} className="h-3 mb-4" />
        </motion.div>

        {/* Controls */}
        <div className="flex gap-3 justify-center">
          <Button
            onClick={toggleTimer}
            size="lg"
            className="gap-2 flex-1 max-w-[150px]"
          >
            {isActive ? (
              <>
                <Pause className="w-5 h-5" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-5 h-5" />
                Start
              </>
            )}
          </Button>
          <Button onClick={resetTimer} variant="outline" size="lg">
            <RotateCcw className="w-5 h-5" />
          </Button>
          <Button onClick={switchMode} variant="secondary" size="lg" className="gap-2">
            {mode === "focus" ? <Coffee className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
            {mode === "focus" ? "Break" : "Focus"}
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 pt-4 border-t">
          <div className="text-center">
            <div className="text-3xl font-bold text-primary">{sessionsCompleted}</div>
            <div className="text-sm text-muted-foreground">Sessions Today</div>
          </div>
          <div className="text-center">
            <div className="text-3xl font-bold text-success flex items-center justify-center gap-1">
              <Trophy className="w-6 h-6" />
              {coinsEarned}
            </div>
            <div className="text-sm text-muted-foreground">Coins Earned</div>
          </div>
        </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default PomodoroTimer;
