import { useState, useEffect, useCallback } from "react";
import { useUser } from "@clerk/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Play, Pause, RotateCcw, Clock, Coffee, Trophy, Video } from "lucide-react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { StudyFromVideoWorkspace } from "@/components/pomodoro/StudyFromVideoWorkspace";

const FOCUS_PRESETS = [15, 25, 45, 60, 90] as const;

interface PomodoroTimerProps {
  onGoalsChanged?: () => void;
}

const PomodoroTimer = ({ onGoalsChanged }: PomodoroTimerProps) => {
  const { user } = useUser();
  const [studyMode, setStudyMode] = useState<"classic" | "video">("classic");
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [minutes, setMinutes] = useState(25);
  const [seconds, setSeconds] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const [mode, setMode] = useState<"focus" | "break">("focus");
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [coinsEarned, setCoinsEarned] = useState(0);

  const handleTimerComplete = useCallback(async () => {
    setIsActive(false);

    if (mode === "focus") {
      const coinsToAward = 10;
      setCoinsEarned((prev) => prev + coinsToAward);
      setSessionsCompleted((prev) => prev + 1);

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

        toast.success(`Focus session complete! +${coinsToAward} coins earned!`, {
          description: `Take a ${breakMinutes}-minute break to recharge.`,
        });
      } catch {
        console.error("Error updating coins");
      }

      setMode("break");
      setMinutes(breakMinutes);
      setSeconds(0);
    } else {
      toast.success("Break complete! Ready for another focus session?");
      setMode("focus");
      setMinutes(focusMinutes);
      setSeconds(0);
    }
  }, [breakMinutes, focusMinutes, mode, user?.id]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    if (isActive) {
      interval = setInterval(() => {
        if (seconds === 0) {
          if (minutes === 0) {
            void handleTimerComplete();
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
  }, [handleTimerComplete, isActive, minutes, seconds]);

  const applyFocusDuration = (nextMins: number) => {
    const clamped = Math.max(5, Math.min(180, Math.round(nextMins || 25)));
    setFocusMinutes(clamped);
    if (!isActive && mode === "focus") {
      setMinutes(clamped);
      setSeconds(0);
    }
  };

  const applyBreakDuration = (nextMins: number) => {
    const clamped = Math.max(1, Math.min(60, Math.round(nextMins || 5)));
    setBreakMinutes(clamped);
    if (!isActive && mode === "break") {
      setMinutes(clamped);
      setSeconds(0);
    }
  };

  const toggleTimer = () => {
    setIsActive(!isActive);
  };

  const resetTimer = () => {
    setIsActive(false);
    setMinutes(mode === "focus" ? focusMinutes : breakMinutes);
    setSeconds(0);
  };

  const switchMode = () => {
    setIsActive(false);
    if (mode === "focus") {
      setMode("break");
      setMinutes(breakMinutes);
    } else {
      setMode("focus");
      setMinutes(focusMinutes);
    }
    setSeconds(0);
  };

  const totalSeconds = (mode === "focus" ? focusMinutes : breakMinutes) * 60;
  const currentSeconds = minutes * 60 + seconds;
  const progressPercentage =
    totalSeconds > 0 ? Math.min(100, Math.max(0, ((totalSeconds - currentSeconds) / totalSeconds) * 100)) : 0;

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
              Adjust your focus timer ({focusMinutes}m) &amp; break ({breakMinutes}m), or study from YouTube chapters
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
          <StudyFromVideoWorkspace
            defaultFocusMinutes={focusMinutes}
            defaultBreakMinutes={breakMinutes}
            onGoalsChanged={onGoalsChanged}
          />
        ) : (
          <>
            {/* Adjustable Timer Presets & Custom Duration */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground mr-1">Focus presets:</span>
                {FOCUS_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={focusMinutes === preset ? "secondary" : "outline"}
                    disabled={isActive}
                    onClick={() => applyFocusDuration(preset)}
                    className="h-7 px-2.5 text-xs tabular-nums"
                  >
                    {preset}m
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <Label htmlFor="pomodoro-focus-mins" className="text-xs text-muted-foreground">
                    Focus (min)
                  </Label>
                  <Input
                    id="pomodoro-focus-mins"
                    type="number"
                    min={5}
                    max={180}
                    value={focusMinutes}
                    disabled={isActive}
                    onChange={(e) => applyFocusDuration(Number(e.target.value))}
                    className="h-7 w-16 text-xs tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <Label htmlFor="pomodoro-break-mins" className="text-xs text-muted-foreground">
                    Break (min)
                  </Label>
                  <Input
                    id="pomodoro-break-mins"
                    type="number"
                    min={1}
                    max={60}
                    value={breakMinutes}
                    disabled={isActive}
                    onChange={(e) => applyBreakDuration(Number(e.target.value))}
                    className="h-7 w-16 text-xs tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Timer Display */}
            <motion.div
              className="text-center"
              animate={isActive ? { scale: [1, 1.02, 1] } : {}}
              transition={{ duration: 1, repeat: isActive ? Infinity : 0 }}
            >
              <div className="text-7xl font-bold bg-gradient-primary bg-clip-text text-transparent mb-4 tabular-nums">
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
