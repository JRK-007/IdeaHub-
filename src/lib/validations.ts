import { z } from "zod";

export const communitySchema = z.object({
  name: z.string()
    .trim()
    .min(1, "Community name is required")
    .max(100, "Community name must be less than 100 characters"),
  description: z.string()
    .trim()
    .min(1, "Description is required")
    .max(500, "Description must be less than 500 characters"),
  category: z.string().min(1, "Category is required"),
  purpose: z.string()
    .trim()
    .min(10, "Purpose must be at least 10 characters")
    .max(500, "Purpose must be less than 500 characters"),
  join_cost_coins: z.number()
    .min(25, "Minimum cost is 25 coins")
    .max(1000, "Maximum cost is 1000 coins"),
});

export const profileUpdateSchema = z.object({
  display_name: z.string().trim().max(100).optional(),
  background: z.string().trim().max(1000).optional(),
  expertise: z.array(z.string()).optional(),
});

export const postSchema = z.object({
  content: z.string()
    .trim()
    .min(1, "Post content is required")
    .max(2000, "Post content must be less than 2000 characters"),
});

export const chatMessageSchema = z.object({
  message: z.string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(1000, "Message must be less than 1000 characters"),
});

export const guestRegistrationSchema = z.object({
  name: z.string()
    .trim()
    .min(1, "Name is required")
    .max(50, "Name must be less than 50 characters"),
  email: z.string()
    .trim()
    .email("Invalid email address")
    .max(255, "Email must be less than 255 characters"),
  age: z.string()
    .refine((val) => !isNaN(Number(val)) && Number(val) >= 1 && Number(val) <= 120, {
      message: "Age must be a number between 1 and 120",
    }),
  interests: z.string()
    .trim()
    .max(200, "Interests must be less than 200 characters"),
});

export type CommunityFormData = z.infer<typeof communitySchema>;
export type PostFormData = z.infer<typeof postSchema>;
export type ChatMessageFormData = z.infer<typeof chatMessageSchema>;
export type GuestRegistrationFormData = z.infer<typeof guestRegistrationSchema>;

// Goal schema
export const goalSchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters").max(120),
  description: z.string().max(500).optional(),
  youtube_url: z.string().max(500).optional(),
  goal_type: z
    .enum(["academic", "career", "personal", "fitness", "skill", "financial"])
    .default("academic"),
  category: z.string().max(50).optional(),
  target_value: z.number().positive("Target value must be positive").default(100),
  unit: z.string().min(1).default("percentage"),
  target_date: z.string().optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  is_public: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
});

export type GoalFormData = z.infer<typeof goalSchema>;
export type ProfileUpdateData = z.infer<typeof profileUpdateSchema>;
