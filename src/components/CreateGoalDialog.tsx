import { useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { supabase } from "@/integrations/supabase/client";
import { useClerkSupabase } from "@/hooks/useClerkSupabase";
import { useToast } from "@/hooks/use-toast";
import { goalSchema, type GoalFormData } from "@/lib/validations";
import { extractYouTubeVideoId, lookupYouTubeMetadataClient } from "@/lib/videoStudy";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon, Loader2, Sparkles, Video } from "lucide-react";
import { format } from "date-fns";

interface CreateGoalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

const goalTypes = [
  { value: "academic", label: "Academic" },
  { value: "career", label: "Career" },
  { value: "personal", label: "Personal Development" },
  { value: "fitness", label: "Fitness & Health" },
  { value: "skill", label: "Skill Building" },
  { value: "financial", label: "Financial" },
];

const priorities = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

const units = [
  { value: "hours", label: "Hours" },
  { value: "days", label: "Days" },
  { value: "count", label: "Count" },
  { value: "percentage", label: "Percentage" },
  { value: "pages", label: "Pages" },
  { value: "chapters", label: "Chapters" },
];

const CreateGoalDialog = ({ open, onOpenChange, onSuccess }: CreateGoalDialogProps) => {
  const { user } = useUser();
  const { invokeFunction } = useClerkSupabase();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [detectingVideoTitle, setDetectingVideoTitle] = useState(false);
  const [detectedVideoHint, setDetectedVideoHint] = useState<string | null>(null);
  const lastLookedUpVideoIdRef = useRef<string | null>(null);

  const form = useForm<GoalFormData>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(goalSchema) as any,
    defaultValues: {
      title: "",
      description: "",
      youtube_url: "",
      goal_type: "academic",
      category: "",
      target_value: 100,
      unit: "percentage",
      priority: "medium",
      is_public: false,
      tags: [],
    },
  });

  const youtubeUrlValue = form.watch("youtube_url") ?? "";

  useEffect(() => {
    if (!youtubeUrlValue.trim()) {
      lastLookedUpVideoIdRef.current = null;
      setDetectedVideoHint(null);
      return;
    }
    const parsed = extractYouTubeVideoId(youtubeUrlValue);
    if ("error" in parsed) {
      return;
    }
    if (lastLookedUpVideoIdRef.current === parsed.videoId) return;

    const timer = window.setTimeout(async () => {
      setDetectingVideoTitle(true);
      try {
        const meta = await lookupYouTubeMetadataClient(parsed.canonicalUrl, invokeFunction);
        if (meta.ok && meta.title) {
          lastLookedUpVideoIdRef.current = parsed.videoId;
          const currentTitle = form.getValues("title").trim();
          if (!currentTitle) {
            form.setValue("title", meta.title.slice(0, 120), { shouldValidate: true });
          }
          setDetectedVideoHint(meta.title);
        }
      } finally {
        setDetectingVideoTitle(false);
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [youtubeUrlValue, invokeFunction, form]);

  const onSubmit = async (data: GoalFormData) => {
    if (!user) return;

    setLoading(true);
    try {
      const cleanYt = data.youtube_url?.trim();
      const descParts = [
        data.description?.trim() || "",
        cleanYt ? `YouTube Resource: ${cleanYt}` : "",
      ].filter(Boolean);

      const goalData = {
        user_id: user.id,
        title: data.title,
        description: descParts.length > 0 ? descParts.join("\n\n") : null,
        goal_type: data.goal_type || "academic",
        category: data.category || null,
        target_value: data.target_value || 100,
        current_value: 0,
        unit: data.unit || "percentage",
        target_date: data.target_date || null,
        status: "active",
        priority: data.priority || "medium",
        is_public: data.is_public,
        tags: cleanYt
          ? Array.from(new Set([...(data.tags ?? []), "youtube-study"]))
          : data.tags,
      };

      const { error } = await supabase.from("goals").insert(goalData);

      if (error) throw error;

      toast({
        title: "Goal created successfully!",
        description: "Start working towards your goal",
      });

      form.reset();
      onSuccess();
    } catch {
      console.error("Error creating goal");
      toast({
        title: "Error",
        description: "Failed to create goal",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl">Create New Goal</DialogTitle>
          <DialogDescription>
            Set a goal and track your progress towards achieving it
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField
              control={form.control}
              name="youtube_url"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5 text-primary" />
                    YouTube Video Link (optional)
                  </FormLabel>
                  <FormControl>
                    <Input
                      type="url"
                      placeholder="Paste a YouTube link to auto-detect the Goal Title..."
                      {...field}
                    />
                  </FormControl>
                  <FormDescription className="flex items-center gap-1.5 text-xs">
                    {detectingVideoTitle ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Detecting video title...
                      </>
                    ) : detectedVideoHint ? (
                      <>
                        <Sparkles className="w-3 h-3 text-primary" />
                        Detected: &ldquo;{detectedVideoHint}&rdquo;
                        {form.getValues("title").trim() !== detectedVideoHint && (
                          <button
                            type="button"
                            className="text-primary underline ml-1"
                            onClick={() =>
                              form.setValue("title", detectedVideoHint.slice(0, 120), {
                                shouldValidate: true,
                              })
                            }
                          >
                            Use as title
                          </button>
                        )}
                      </>
                    ) : (
                      "Optional: paste a YouTube lecture URL and we'll detect the goal title for you."
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Goal Title *</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., Complete Data Structures Course" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description (optional)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Describe your goal in detail..."
                      className="min-h-[100px]"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <p className="text-xs text-muted-foreground">
              The settings below are optional and pre-filled with smart defaults.
            </p>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="goal_type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Goal Type</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {goalTypes.map((type) => (
                          <SelectItem key={type.value} value={type.value}>
                            {type.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="priority"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Priority</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select priority" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {priorities.map((priority) => (
                          <SelectItem key={priority.value} value={priority.value}>
                            {priority.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="target_value"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Target Value</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        placeholder="100"
                        {...field}
                        onChange={(e) => field.onChange(Number(e.target.value) || 100)}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="unit"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Unit</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select unit" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {units.map((unit) => (
                          <SelectItem key={unit.value} value={unit.value}>
                            {unit.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="target_date"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Target Date</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className="w-full pl-3 text-left font-normal"
                        >
                          {field.value ? (
                            format(new Date(field.value), "PPP")
                          ) : (
                            <span>Pick a date</span>
                          )}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value ? new Date(field.value) : undefined}
                        onSelect={(date) => field.onChange(date?.toISOString())}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <FormDescription>
                    When do you want to achieve this goal?
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="is_public"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Public Goal</FormLabel>
                    <FormDescription>
                      Make this goal visible to others for accountability
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            <div className="flex gap-3 justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? "Creating..." : "Create Goal"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default CreateGoalDialog;
