export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      ai_daily_usage: {
        Row: {
          created_at: string
          feature: string
          id: string
          request_count: number
          updated_at: string
          usage_date: string
          user_id: string
        }
        Insert: {
          created_at?: string
          feature: string
          id?: string
          request_count?: number
          updated_at?: string
          usage_date?: string
          user_id: string
        }
        Update: {
          created_at?: string
          feature?: string
          id?: string
          request_count?: number
          updated_at?: string
          usage_date?: string
          user_id?: string
        }
        Relationships: []
      }
      badge_definitions: {
        Row: {
          action_metric: string
          active: boolean
          bonus_coins: number
          category: string
          created_at: string
          description: string
          how_to_earn: string | null
          key: string
          recognises: string | null
          skill_shown: string | null
          sort_order: number
          threshold: number
          title: string
          why_it_matters: string | null
        }
        Insert: {
          action_metric: string
          active?: boolean
          bonus_coins?: number
          category: string
          created_at?: string
          description: string
          how_to_earn?: string | null
          key: string
          recognises?: string | null
          skill_shown?: string | null
          sort_order?: number
          threshold: number
          title: string
          why_it_matters?: string | null
        }
        Update: {
          action_metric?: string
          active?: boolean
          bonus_coins?: number
          category?: string
          created_at?: string
          description?: string
          how_to_earn?: string | null
          key?: string
          recognises?: string | null
          skill_shown?: string | null
          sort_order?: number
          threshold?: number
          title?: string
          why_it_matters?: string | null
        }
        Relationships: []
      }
      badge_verifications: {
        Row: {
          badge_key: string
          code: string
          created_at: string
          id: string
          revoked_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          badge_key: string
          code?: string
          created_at?: string
          id?: string
          revoked_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          badge_key?: string
          code?: string
          created_at?: string
          id?: string
          revoked_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "badge_verifications_user_badge_fkey"
            columns: ["user_id", "badge_key"]
            isOneToOne: false
            referencedRelation: "user_badges"
            referencedColumns: ["user_id", "badge_key"]
          },
        ]
      }
      boards: {
        Row: {
          created_at: string
          id: string
          is_state: boolean
          key: string
          label: string
          state_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          is_state?: boolean
          key: string
          label: string
          state_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_state?: boolean
          key?: string
          label?: string
          state_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "boards_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      career_roadmap_progress: {
        Row: {
          completed_at: string
          roadmap_id: string
          step_id: string
          user_id: string
        }
        Insert: {
          completed_at?: string
          roadmap_id: string
          step_id: string
          user_id: string
        }
        Update: {
          completed_at?: string
          roadmap_id?: string
          step_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "career_roadmap_progress_roadmap_id_fkey"
            columns: ["roadmap_id"]
            isOneToOne: false
            referencedRelation: "career_roadmaps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "career_roadmap_progress_step_id_fkey"
            columns: ["step_id"]
            isOneToOne: false
            referencedRelation: "career_roadmap_steps"
            referencedColumns: ["id"]
          },
        ]
      }
      career_roadmap_steps: {
        Row: {
          created_at: string
          description: string
          estimated_hours: number | null
          id: string
          position: number
          resource_label: string | null
          resource_url: string | null
          roadmap_id: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description: string
          estimated_hours?: number | null
          id?: string
          position: number
          resource_label?: string | null
          resource_url?: string | null
          roadmap_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          estimated_hours?: number | null
          id?: string
          position?: number
          resource_label?: string | null
          resource_url?: string | null
          roadmap_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "career_roadmap_steps_roadmap_id_fkey"
            columns: ["roadmap_id"]
            isOneToOne: false
            referencedRelation: "career_roadmaps"
            referencedColumns: ["id"]
          },
        ]
      }
      career_roadmaps: {
        Row: {
          created_at: string
          created_by: string | null
          estimated_weeks: number | null
          id: string
          is_published: boolean
          level: string
          summary: string
          title: string
          track: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          estimated_weeks?: number | null
          id?: string
          is_published?: boolean
          level: string
          summary: string
          title: string
          track: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          estimated_weeks?: number | null
          id?: string
          is_published?: boolean
          level?: string
          summary?: string
          title?: string
          track?: string
          updated_at?: string
        }
        Relationships: []
      }
      career_trusted_sources: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          notes: string | null
          published_date: string
          publisher: string
          roles: string[]
          title: string
          updated_at: string
          url: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          published_date: string
          publisher: string
          roles?: string[]
          title: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          published_date?: string
          publisher?: string
          roles?: string[]
          title?: string
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      personalized_roadmaps: {
        Row: {
          completed_step_ids: string[]
          created_at: string
          estimated_total_hours: number
          estimated_weeks: number
          id: string
          known_skills: Json
          profile_snapshot: Json
          skill_gaps: Json
          skill_ratings: Json
          starting_level: string
          steps: Json
          summary: string
          target_role: string
          updated_at: string
          user_id: string
          weekly_hours: number
        }
        Insert: {
          completed_step_ids?: string[]
          created_at?: string
          estimated_total_hours?: number
          estimated_weeks?: number
          id?: string
          known_skills?: Json
          profile_snapshot?: Json
          skill_gaps?: Json
          skill_ratings?: Json
          starting_level: string
          steps?: Json
          summary: string
          target_role: string
          updated_at?: string
          user_id: string
          weekly_hours: number
        }
        Update: {
          completed_step_ids?: string[]
          created_at?: string
          estimated_total_hours?: number
          estimated_weeks?: number
          id?: string
          known_skills?: Json
          profile_snapshot?: Json
          skill_gaps?: Json
          skill_ratings?: Json
          starting_level?: string
          steps?: Json
          summary?: string
          target_role?: string
          updated_at?: string
          user_id?: string
          weekly_hours?: number
        }
        Relationships: []
      }
      personalized_interview_sets: {
        Row: {
          created_at: string
          id: string
          level: string
          questions: Json
          resume_projects: string[]
          skills: string[]
          target_role: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          level: string
          questions?: Json
          resume_projects?: string[]
          skills?: string[]
          target_role: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          level?: string
          questions?: Json
          resume_projects?: string[]
          skills?: string[]
          target_role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      interview_answer_feedback: {
        Row: {
          admin_question_id: string | null
          answer_text: string
          created_at: string
          gaps: string[]
          id: string
          personalized_set_id: string | null
          question_key: string
          question_prompt: string
          question_source: string
          strengths: string[]
          summary: string
          updated_at: string
          user_id: string
        }
        Insert: {
          admin_question_id?: string | null
          answer_text: string
          created_at?: string
          gaps?: string[]
          id?: string
          personalized_set_id?: string | null
          question_key: string
          question_prompt: string
          question_source: string
          strengths?: string[]
          summary: string
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_question_id?: string | null
          answer_text?: string
          created_at?: string
          gaps?: string[]
          id?: string
          personalized_set_id?: string | null
          question_key?: string
          question_prompt?: string
          question_source?: string
          strengths?: string[]
          summary?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "interview_answer_feedback_admin_question_id_fkey"
            columns: ["admin_question_id"]
            isOneToOne: false
            referencedRelation: "interview_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interview_answer_feedback_personalized_set_id_fkey"
            columns: ["personalized_set_id"]
            isOneToOne: false
            referencedRelation: "personalized_interview_sets"
            referencedColumns: ["id"]
          },
        ]
      }
      cities: {
        Row: {
          created_at: string
          district_id: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          district_id: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          district_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "cities_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_transactions: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          id: string
          metadata: Json
          notes: string | null
          reference_id: string | null
          reference_type: string | null
          reward_key: string | null
          type: string
          user_id: string
        }
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          id?: string
          metadata?: Json
          notes?: string | null
          reference_id?: string | null
          reference_type?: string | null
          reward_key?: string | null
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          id?: string
          metadata?: Json
          notes?: string | null
          reference_id?: string | null
          reference_type?: string | null
          reward_key?: string | null
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_transactions_reward_key_fkey"
            columns: ["reward_key"]
            isOneToOne: false
            referencedRelation: "reward_rules"
            referencedColumns: ["key"]
          },
        ]
      }
      communities: {
        Row: {
          admin_user_id: string
          banner_url: string | null
          contributor_settings: Json
          created_at: string
          description: string | null
          guidelines: string | null
          id: string
          interest_category_id: string | null
          is_hidden: boolean
          join_cost_coins: number
          member_count: number
          moderator_settings: Json
          name: string
          purpose: string | null
          theme_color: string | null
          updated_at: string
        }
        Insert: {
          admin_user_id: string
          banner_url?: string | null
          contributor_settings?: Json
          created_at?: string
          description?: string | null
          guidelines?: string | null
          id?: string
          interest_category_id?: string | null
          is_hidden?: boolean
          join_cost_coins?: number
          member_count?: number
          moderator_settings?: Json
          name: string
          purpose?: string | null
          theme_color?: string | null
          updated_at?: string
        }
        Update: {
          admin_user_id?: string
          banner_url?: string | null
          contributor_settings?: Json
          created_at?: string
          description?: string | null
          guidelines?: string | null
          id?: string
          interest_category_id?: string | null
          is_hidden?: boolean
          join_cost_coins?: number
          member_count?: number
          moderator_settings?: Json
          name?: string
          purpose?: string | null
          theme_color?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "communities_interest_category_id_fkey"
            columns: ["interest_category_id"]
            isOneToOne: false
            referencedRelation: "interest_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      community_members: {
        Row: {
          community_id: string
          id: string
          joined_at: string
          role: string
          user_id: string
        }
        Insert: {
          community_id: string
          id?: string
          joined_at?: string
          role?: string
          user_id: string
        }
        Update: {
          community_id?: string
          id?: string
          joined_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "community_members_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      community_posts: {
        Row: {
          comments_count: number
          community_id: string
          content: string
          created_at: string
          id: string
          is_hidden: boolean
          likes_count: number
          media: Json
          post_type: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          comments_count?: number
          community_id: string
          content: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          likes_count?: number
          media?: Json
          post_type?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          comments_count?: number
          community_id?: string
          content?: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          likes_count?: number
          media?: Json
          post_type?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_posts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "community_posts_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_posts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      companies: {
        Row: {
          aliases: string[]
          created_at: string
          email_domains: string[]
          hq_city_id: string | null
          hq_country_id: string | null
          id: string
          industry: string | null
          linkedin_url: string | null
          logo_url: string | null
          name: string
          popularity: number
          search_text: string | null
          size: string | null
          status: string
          updated_at: string
          verified: boolean
          website: string | null
        }
        Insert: {
          aliases?: string[]
          created_at?: string
          email_domains?: string[]
          hq_city_id?: string | null
          hq_country_id?: string | null
          id?: string
          industry?: string | null
          linkedin_url?: string | null
          logo_url?: string | null
          name: string
          popularity?: number
          search_text?: string | null
          size?: string | null
          status?: string
          updated_at?: string
          verified?: boolean
          website?: string | null
        }
        Update: {
          aliases?: string[]
          created_at?: string
          email_domains?: string[]
          hq_city_id?: string | null
          hq_country_id?: string | null
          id?: string
          industry?: string | null
          linkedin_url?: string | null
          logo_url?: string | null
          name?: string
          popularity?: number
          search_text?: string | null
          size?: string | null
          status?: string
          updated_at?: string
          verified?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_hq_city_id_fkey"
            columns: ["hq_city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_hq_country_id_fkey"
            columns: ["hq_country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
        ]
      }
      company_requests: {
        Row: {
          created_at: string
          id: string
          payload: Json
          requested_by: string
          review_notes: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
        }
        Insert: {
          created_at?: string
          id?: string
          payload: Json
          requested_by: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          payload?: Json
          requested_by?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
        }
        Relationships: []
      }
      content_reports: {
        Row: {
          community_id: string | null
          created_at: string
          details: string | null
          id: string
          reason: string
          reporter_user_id: string
          resolution_action: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          target_id: string
          target_type: string
          target_user_id: string | null
          updated_at: string
        }
        Insert: {
          community_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          reason: string
          reporter_user_id: string
          resolution_action?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id: string
          target_type: string
          target_user_id?: string | null
          updated_at?: string
        }
        Update: {
          community_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          reason?: string
          reporter_user_id?: string
          resolution_action?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          target_id?: string
          target_type?: string
          target_user_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_reports_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      countries: {
        Row: {
          created_at: string
          id: string
          iso2: string | null
          name: string
          phone_code: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          iso2?: string | null
          name: string
          phone_code?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          iso2?: string | null
          name?: string
          phone_code?: string | null
        }
        Relationships: []
      }
      daily_rewards: {
        Row: {
          claimed_date: string
          coins_earned: number
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          claimed_date: string
          coins_earned: number
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          claimed_date?: string
          coins_earned?: number
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      districts: {
        Row: {
          created_at: string
          id: string
          name: string
          state_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          state_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          state_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "districts_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      external_resources: {
        Row: {
          active: boolean
          audience: string
          created_at: string
          created_by: string | null
          description: string
          id: string
          kind: string
          title: string
          topic_keywords: string[]
          updated_at: string
          url: string
        }
        Insert: {
          active?: boolean
          audience?: string
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          kind: string
          title: string
          topic_keywords?: string[]
          updated_at?: string
          url: string
        }
        Update: {
          active?: boolean
          audience?: string
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          kind?: string
          title?: string
          topic_keywords?: string[]
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      feed_items: {
        Row: {
          author_name: string | null
          author_user_id: string | null
          body: string | null
          community_id: string | null
          created_at: string
          id: string
          image_url: string | null
          is_hidden: boolean
          is_published: boolean
          kind: string
          link: string | null
          metadata: Json
          module: string
          tags: string[]
          title: string
          updated_at: string
        }
        Insert: {
          author_name?: string | null
          author_user_id?: string | null
          body?: string | null
          community_id?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_hidden?: boolean
          is_published?: boolean
          kind?: string
          link?: string | null
          metadata?: Json
          module: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          author_name?: string | null
          author_user_id?: string | null
          body?: string | null
          community_id?: string | null
          created_at?: string
          id?: string
          image_url?: string | null
          is_hidden?: boolean
          is_published?: boolean
          kind?: string
          link?: string | null
          metadata?: Json
          module?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_items_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_preferences: {
        Row: {
          created_at: string
          enabled_modules: string[]
          notify_modules: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          enabled_modules?: string[]
          notify_modules?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled_modules?: string[]
          notify_modules?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      goal_completions: {
        Row: {
          coins_earned: number
          completed_at: string
          completed_with_timer: boolean
          goal_id: string
          id: string
          user_id: string
        }
        Insert: {
          coins_earned?: number
          completed_at?: string
          completed_with_timer?: boolean
          goal_id: string
          id?: string
          user_id: string
        }
        Update: {
          coins_earned?: number
          completed_at?: string
          completed_with_timer?: boolean
          goal_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goal_completions_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
        ]
      }
      goal_progress: {
        Row: {
          created_at: string
          goal_id: string
          id: string
          value: number
        }
        Insert: {
          created_at?: string
          goal_id: string
          id?: string
          value: number
        }
        Update: {
          created_at?: string
          goal_id?: string
          id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "goal_progress_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
        ]
      }
      goals: {
        Row: {
          category: string | null
          created_at: string
          current_value: number
          description: string | null
          goal_type: string
          id: string
          is_public: boolean
          priority: string
          start_date: string
          status: string
          tags: string[]
          target_date: string | null
          target_value: number
          title: string
          unit: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          current_value?: number
          description?: string | null
          goal_type?: string
          id?: string
          is_public?: boolean
          priority?: string
          start_date?: string
          status?: string
          tags?: string[]
          target_date?: string | null
          target_value?: number
          title: string
          unit?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string | null
          created_at?: string
          current_value?: number
          description?: string | null
          goal_type?: string
          id?: string
          is_public?: boolean
          priority?: string
          start_date?: string
          status?: string
          tags?: string[]
          target_date?: string | null
          target_value?: number
          title?: string
          unit?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      institution_requests: {
        Row: {
          created_at: string
          id: string
          payload: Json
          requested_by: string
          review_notes: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
        }
        Insert: {
          created_at?: string
          id?: string
          payload: Json
          requested_by: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          payload?: Json
          requested_by?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
        }
        Relationships: []
      }
      institution_types: {
        Row: {
          category: string
          created_at: string
          id: string
          key: string
          label: string
        }
        Insert: {
          category?: string
          created_at?: string
          id?: string
          key: string
          label: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          key?: string
          label?: string
        }
        Relationships: []
      }
      institutions: {
        Row: {
          aliases: string[]
          city_id: string | null
          country_id: string | null
          created_at: string
          duplicate_of: string | null
          id: string
          logo_url: string | null
          name: string
          nirf_rank: number | null
          popularity: number
          search_text: string | null
          short_name: string | null
          source: string | null
          state_id: string | null
          status: string
          type_id: string | null
          updated_at: string
          verified: boolean
          website: string | null
        }
        Insert: {
          aliases?: string[]
          city_id?: string | null
          country_id?: string | null
          created_at?: string
          duplicate_of?: string | null
          id?: string
          logo_url?: string | null
          name: string
          nirf_rank?: number | null
          popularity?: number
          search_text?: string | null
          short_name?: string | null
          source?: string | null
          state_id?: string | null
          status?: string
          type_id?: string | null
          updated_at?: string
          verified?: boolean
          website?: string | null
        }
        Update: {
          aliases?: string[]
          city_id?: string | null
          country_id?: string | null
          created_at?: string
          duplicate_of?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          nirf_rank?: number | null
          popularity?: number
          search_text?: string | null
          short_name?: string | null
          source?: string | null
          state_id?: string | null
          status?: string
          type_id?: string | null
          updated_at?: string
          verified?: boolean
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "institutions_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "institutions_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "institutions_duplicate_of_fkey"
            columns: ["duplicate_of"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "institutions_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "institutions_type_id_fkey"
            columns: ["type_id"]
            isOneToOne: false
            referencedRelation: "institution_types"
            referencedColumns: ["id"]
          },
        ]
      }
      interest_categories: {
        Row: {
          color: string
          created_at: string
          description: string
          icon: string | null
          id: string
          name: string
        }
        Insert: {
          color?: string
          created_at?: string
          description?: string
          icon?: string | null
          id?: string
          name: string
        }
        Update: {
          color?: string
          created_at?: string
          description?: string
          icon?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      interview_question_lists: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          difficulty: string
          id: string
          is_published: boolean
          role_track: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description: string
          difficulty: string
          id?: string
          is_published?: boolean
          role_track: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          difficulty?: string
          id?: string
          is_published?: boolean
          role_track?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      interview_questions: {
        Row: {
          company_name: string | null
          created_at: string
          difficulty: string | null
          id: string
          key_points: string | null
          list_id: string
          position: number
          prompt: string
          question_type: string
          sample_answer: string
          source_url: string | null
          updated_at: string
        }
        Insert: {
          company_name?: string | null
          created_at?: string
          difficulty?: string | null
          id?: string
          key_points?: string | null
          list_id: string
          position: number
          prompt: string
          question_type: string
          sample_answer: string
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          company_name?: string | null
          created_at?: string
          difficulty?: string | null
          id?: string
          key_points?: string | null
          list_id?: string
          position?: number
          prompt?: string
          question_type?: string
          sample_answer?: string
          source_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interview_questions_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "interview_question_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          feed_item_id: string | null
          id: string
          kind: string
          link: string | null
          module: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          feed_item_id?: string | null
          id?: string
          kind?: string
          link?: string | null
          module?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          feed_item_id?: string | null
          id?: string
          kind?: string
          link?: string | null
          module?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_feed_item_id_fkey"
            columns: ["feed_item_id"]
            isOneToOne: false
            referencedRelation: "feed_items"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_access: {
        Row: {
          company_id: string | null
          created_at: string
          domain_kind: string | null
          elevated: boolean
          institution_id: string | null
          portal: string
          reason: string | null
          source: string
          updated_at: string
          user_id: string
          verified_domain: string | null
        }
        Insert: {
          company_id?: string | null
          created_at?: string
          domain_kind?: string | null
          elevated?: boolean
          institution_id?: string | null
          portal?: string
          reason?: string | null
          source?: string
          updated_at?: string
          user_id: string
          verified_domain?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          domain_kind?: string | null
          elevated?: boolean
          institution_id?: string | null
          portal?: string
          reason?: string | null
          source?: string
          updated_at?: string
          user_id?: string
          verified_domain?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_access_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_access_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
        ]
      }
      post_comments: {
        Row: {
          community_id: string
          content: string
          created_at: string
          id: string
          is_hidden: boolean
          post_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          community_id: string
          content: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          post_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          community_id?: string
          content?: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          post_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "post_comments_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "community_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      professional_profile: {
        Row: {
          consulting_availability: string | null
          created_at: string
          current_company_id: string | null
          current_salary_band: string | null
          department: string | null
          designation: string | null
          employment_type: string | null
          expected_salary_band: string | null
          expertise_areas: string[]
          faculty_subject: string | null
          github_url: string | null
          headline: string | null
          industry: string | null
          languages: string[]
          linkedin_url: string | null
          managerial_level: string | null
          mentorship_availability: string | null
          office_city_id: string | null
          open_to_collaboration: boolean
          open_to_freelance: boolean
          open_to_jobs: boolean
          open_to_mentoring: boolean
          portfolio_url: string | null
          professional_email: string | null
          research_area: string | null
          speaking_experience: string | null
          summary: string | null
          supervisor: string | null
          tech_stack: string[]
          tools: string[]
          updated_at: string
          user_id: string
          website_url: string | null
          years_experience: number | null
        }
        Insert: {
          consulting_availability?: string | null
          created_at?: string
          current_company_id?: string | null
          current_salary_band?: string | null
          department?: string | null
          designation?: string | null
          employment_type?: string | null
          expected_salary_band?: string | null
          expertise_areas?: string[]
          faculty_subject?: string | null
          github_url?: string | null
          headline?: string | null
          industry?: string | null
          languages?: string[]
          linkedin_url?: string | null
          managerial_level?: string | null
          mentorship_availability?: string | null
          office_city_id?: string | null
          open_to_collaboration?: boolean
          open_to_freelance?: boolean
          open_to_jobs?: boolean
          open_to_mentoring?: boolean
          portfolio_url?: string | null
          professional_email?: string | null
          research_area?: string | null
          speaking_experience?: string | null
          summary?: string | null
          supervisor?: string | null
          tech_stack?: string[]
          tools?: string[]
          updated_at?: string
          user_id: string
          website_url?: string | null
          years_experience?: number | null
        }
        Update: {
          consulting_availability?: string | null
          created_at?: string
          current_company_id?: string | null
          current_salary_band?: string | null
          department?: string | null
          designation?: string | null
          employment_type?: string | null
          expected_salary_band?: string | null
          expertise_areas?: string[]
          faculty_subject?: string | null
          github_url?: string | null
          headline?: string | null
          industry?: string | null
          languages?: string[]
          linkedin_url?: string | null
          managerial_level?: string | null
          mentorship_availability?: string | null
          office_city_id?: string | null
          open_to_collaboration?: boolean
          open_to_freelance?: boolean
          open_to_jobs?: boolean
          open_to_mentoring?: boolean
          portfolio_url?: string | null
          professional_email?: string | null
          research_area?: string | null
          speaking_experience?: string | null
          summary?: string | null
          supervisor?: string | null
          tech_stack?: string[]
          tools?: string[]
          updated_at?: string
          user_id?: string
          website_url?: string | null
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "professional_profile_current_company_id_fkey"
            columns: ["current_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "professional_profile_office_city_id_fkey"
            columns: ["office_city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
        ]
      }
      post_reactions: {
        Row: { created_at: string; emoji: string; post_id: string; user_id: string }
        Insert: { created_at?: string; emoji: string; post_id: string; user_id: string }
        Update: { created_at?: string; emoji?: string; post_id?: string; user_id?: string }
        Relationships: []
      }
      profiles: {
        Row: {
          about_me: string | null
          avatar_url: string | null
          background: string | null
          city_id: string | null
          country_id: string | null
          cover_url: string | null
          created_at: string
          display_name: string | null
          district_id: string | null
          education: Json
          email: string | null
          email_verified: boolean
          experience: Json
          expertise: string[]
          id: string
          onboarding_completed_at: string | null
          onboarding_step: number
          phone: string | null
          phone_verified: boolean
          professional_links: Json
          resume_url: string | null
          resume_verified: boolean
          social_links: Json
          state_id: string | null
          updated_at: string
          user_id: string
          user_type: Database["public"]["Enums"]["user_type"] | null
        }
        Insert: {
          about_me?: string | null
          avatar_url?: string | null
          background?: string | null
          city_id?: string | null
          country_id?: string | null
          cover_url?: string | null
          created_at?: string
          display_name?: string | null
          district_id?: string | null
          education?: Json
          email?: string | null
          email_verified?: boolean
          experience?: Json
          expertise?: string[]
          id?: string
          onboarding_completed_at?: string | null
          onboarding_step?: number
          phone?: string | null
          phone_verified?: boolean
          professional_links?: Json
          resume_url?: string | null
          resume_verified?: boolean
          social_links?: Json
          state_id?: string | null
          updated_at?: string
          user_id: string
          user_type?: Database["public"]["Enums"]["user_type"] | null
        }
        Update: {
          about_me?: string | null
          avatar_url?: string | null
          background?: string | null
          city_id?: string | null
          country_id?: string | null
          cover_url?: string | null
          created_at?: string
          display_name?: string | null
          district_id?: string | null
          education?: Json
          email?: string | null
          email_verified?: boolean
          experience?: Json
          expertise?: string[]
          id?: string
          onboarding_completed_at?: string | null
          onboarding_step?: number
          phone?: string | null
          phone_verified?: boolean
          professional_links?: Json
          resume_url?: string | null
          resume_verified?: boolean
          social_links?: Json
          state_id?: string | null
          updated_at?: string
          user_id?: string
          user_type?: Database["public"]["Enums"]["user_type"] | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "cities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_district_id_fkey"
            columns: ["district_id"]
            isOneToOne: false
            referencedRelation: "districts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_state_id_fkey"
            columns: ["state_id"]
            isOneToOne: false
            referencedRelation: "states"
            referencedColumns: ["id"]
          },
        ]
      }
      resume_import_history: {
        Row: {
          applied_data: Json
          changes: Json
          choices: Json
          coins_awarded: number
          created_at: string
          file_name: string | null
          id: string
          parsed_data: Json
          resume_url: string | null
          snapshot_before: Json
          status: string
          user_id: string
          validation_warnings: Json
        }
        Insert: {
          applied_data?: Json
          changes?: Json
          choices?: Json
          coins_awarded?: number
          created_at?: string
          file_name?: string | null
          id?: string
          parsed_data?: Json
          resume_url?: string | null
          snapshot_before?: Json
          status?: string
          user_id: string
          validation_warnings?: Json
        }
        Update: {
          applied_data?: Json
          changes?: Json
          choices?: Json
          coins_awarded?: number
          created_at?: string
          file_name?: string | null
          id?: string
          parsed_data?: Json
          resume_url?: string | null
          snapshot_before?: Json
          status?: string
          user_id?: string
          validation_warnings?: Json
        }
        Relationships: []
      }
      resume_parsing_logs: {
        Row: {
          created_at: string
          error: string | null
          extracted: Json | null
          id: string
          model: string | null
          resume_url: string | null
          status: string
          used_ocr: boolean | null
          user_id: string
        }
        Insert: {
          created_at?: string
          error?: string | null
          extracted?: Json | null
          id?: string
          model?: string | null
          resume_url?: string | null
          status?: string
          used_ocr?: boolean | null
          user_id: string
        }
        Update: {
          created_at?: string
          error?: string | null
          extracted?: Json | null
          id?: string
          model?: string | null
          resume_url?: string | null
          status?: string
          used_ocr?: boolean | null
          user_id?: string
        }
        Relationships: []
      }
      quiz_attempts: {
        Row: {
          answers: Json
          coins_awarded: number
          correct_count: number
          created_at: string
          duration_seconds: number | null
          id: string
          proctor_events: Json
          quiz_id: string
          score_percent: number
          session_id: string | null
          submission_reason: string
          total_questions: number
          user_id: string
          violation_count: number
        }
        Insert: {
          answers?: Json
          coins_awarded?: number
          correct_count: number
          created_at?: string
          duration_seconds?: number | null
          id?: string
          proctor_events?: Json
          quiz_id: string
          score_percent: number
          session_id?: string | null
          submission_reason?: string
          total_questions: number
          user_id: string
          violation_count?: number
        }
        Update: {
          answers?: Json
          coins_awarded?: number
          correct_count?: number
          created_at?: string
          duration_seconds?: number | null
          id?: string
          proctor_events?: Json
          quiz_id?: string
          score_percent?: number
          session_id?: string | null
          submission_reason?: string
          total_questions?: number
          user_id?: string
          violation_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_attempts_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "quiz_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_coin_awards: {
        Row: {
          attempt_id: string | null
          awarded_at: string
          coins_awarded: number
          quiz_id: string
          user_id: string
        }
        Insert: {
          attempt_id?: string | null
          awarded_at?: string
          coins_awarded: number
          quiz_id: string
          user_id: string
        }
        Update: {
          attempt_id?: string | null
          awarded_at?: string
          coins_awarded?: number
          quiz_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_coin_awards_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "quiz_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_coin_awards_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_proctor_events: {
        Row: {
          action_taken: string
          details: string | null
          event_type: string
          id: string
          occurred_at: string
          quiz_id: string
          session_id: string
          user_id: string
          warning_number: number
        }
        Insert: {
          action_taken: string
          details?: string | null
          event_type: string
          id?: string
          occurred_at?: string
          quiz_id: string
          session_id: string
          user_id: string
          warning_number: number
        }
        Update: {
          action_taken?: string
          details?: string | null
          event_type?: string
          id?: string
          occurred_at?: string
          quiz_id?: string
          session_id?: string
          user_id?: string
          warning_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "quiz_proctor_events_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_proctor_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "quiz_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_sessions: {
        Row: {
          answers: Json
          attempt_id: string | null
          created_at: string
          ends_at: string
          fullscreen_supported: boolean
          id: string
          marked_questions: Json
          quiz_id: string
          rules_agreed_at: string
          section_elapsed: Json
          started_at: string
          status: string
          submitted_at: string | null
          updated_at: string
          user_id: string
          violation_count: number
        }
        Insert: {
          answers?: Json
          attempt_id?: string | null
          created_at?: string
          ends_at: string
          fullscreen_supported?: boolean
          id?: string
          marked_questions?: Json
          quiz_id: string
          rules_agreed_at?: string
          section_elapsed?: Json
          started_at?: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id: string
          violation_count?: number
        }
        Update: {
          answers?: Json
          attempt_id?: string | null
          created_at?: string
          ends_at?: string
          fullscreen_supported?: boolean
          id?: string
          marked_questions?: Json
          quiz_id?: string
          rules_agreed_at?: string
          section_elapsed?: Json
          started_at?: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
          user_id?: string
          violation_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "quiz_sessions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "quiz_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_sessions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_question_reports: {
        Row: {
          created_at: string
          id: string
          is_ai_generated: boolean
          question_id: string
          question_prompt: string
          quiz_id: string
          quiz_title: string
          reason: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_ai_generated?: boolean
          question_id: string
          question_prompt?: string
          quiz_id: string
          quiz_title?: string
          reason: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_ai_generated?: boolean
          question_id?: string
          question_prompt?: string
          quiz_id?: string
          quiz_title?: string
          reason?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_question_reports_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_question_reports_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_questions: {
        Row: {
          created_at: string
          id: string
          options: Json
          position: number
          prompt: string
          quiz_id: string
          section_key: string | null
          topic_tag: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          options: Json
          position: number
          prompt: string
          quiz_id: string
          section_key?: string | null
          topic_tag?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          options?: Json
          position?: number
          prompt?: string
          quiz_id?: string
          section_key?: string | null
          topic_tag?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quizzes: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          difficulty: string
          domain_tags: string[]
          id: string
          is_ai_generated: boolean
          is_published: boolean
          quiz_kind: string
          reward_coins: number
          source_label: string | null
          source_type: string
          time_limit_seconds: number | null
          title: string
          updated_at: string
        }
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          difficulty: string
          domain_tags?: string[]
          id?: string
          is_ai_generated?: boolean
          is_published?: boolean
          quiz_kind?: string
          reward_coins?: number
          source_label?: string | null
          source_type?: string
          time_limit_seconds?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          difficulty?: string
          domain_tags?: string[]
          id?: string
          is_ai_generated?: boolean
          is_published?: boolean
          quiz_kind?: string
          reward_coins?: number
          source_label?: string | null
          source_type?: string
          time_limit_seconds?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      placement_mock_results: {
        Row: {
          attempt_id: string
          created_at: string
          id: string
          mock_test_id: string
          quiz_id: string
          section_scores: Json
          study_next: Json
          user_id: string
          weak_topics: Json
        }
        Insert: {
          attempt_id: string
          created_at?: string
          id?: string
          mock_test_id: string
          quiz_id: string
          section_scores?: Json
          study_next?: Json
          user_id: string
          weak_topics?: Json
        }
        Update: {
          attempt_id?: string
          created_at?: string
          id?: string
          mock_test_id?: string
          quiz_id?: string
          section_scores?: Json
          study_next?: Json
          user_id?: string
          weak_topics?: Json
        }
        Relationships: [
          {
            foreignKeyName: "placement_mock_results_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "quiz_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "placement_mock_results_mock_test_id_fkey"
            columns: ["mock_test_id"]
            isOneToOne: false
            referencedRelation: "placement_mock_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "placement_mock_results_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      placement_mock_tests: {
        Row: {
          company: string
          created_at: string
          duration_minutes: number
          generation_attempts: number
          generation_status: string
          id: string
          last_error: string | null
          quiz_id: string
          role: string
          sections: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          company: string
          created_at?: string
          duration_minutes: number
          generation_attempts?: number
          generation_status?: string
          id?: string
          last_error?: string | null
          quiz_id: string
          role: string
          sections?: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          company?: string
          created_at?: string
          duration_minutes?: number
          generation_attempts?: number
          generation_status?: string
          id?: string
          last_error?: string | null
          quiz_id?: string
          role?: string
          sections?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "placement_mock_tests_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: true
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      resume_reports: {
        Row: {
          ai_comments: Json | null
          created_at: string
          file_name: string | null
          file_sha256: string
          id: string
          job_description: string
          originality_hints: Json
          resume_url: string | null
          rubric_breakdown: Json
          rubric_version: string
          total_score: number
          updated_at: string
          user_id: string
          word_count: number
        }
        Insert: {
          ai_comments?: Json | null
          created_at?: string
          file_name?: string | null
          file_sha256: string
          id?: string
          job_description?: string
          originality_hints?: Json
          resume_url?: string | null
          rubric_breakdown?: Json
          rubric_version?: string
          total_score: number
          updated_at?: string
          user_id: string
          word_count?: number
        }
        Update: {
          ai_comments?: Json | null
          created_at?: string
          file_name?: string | null
          file_sha256?: string
          id?: string
          job_description?: string
          originality_hints?: Json
          resume_url?: string | null
          rubric_breakdown?: Json
          rubric_version?: string
          total_score?: number
          updated_at?: string
          user_id?: string
          word_count?: number
        }
        Relationships: []
      }
      reward_claims: {
        Row: {
          claimed_at: string
          id: string
          reward_key: string
          transaction_id: string | null
          user_id: string
        }
        Insert: {
          claimed_at?: string
          id?: string
          reward_key: string
          transaction_id?: string | null
          user_id: string
        }
        Update: {
          claimed_at?: string
          id?: string
          reward_key?: string
          transaction_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reward_claims_reward_key_fkey"
            columns: ["reward_key"]
            isOneToOne: false
            referencedRelation: "reward_rules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "reward_claims_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "coin_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_rules: {
        Row: {
          active: boolean
          amount: number
          created_at: string
          description: string | null
          key: string
          one_time: boolean
          updated_at: string
        }
        Insert: {
          active?: boolean
          amount: number
          created_at?: string
          description?: string | null
          key: string
          one_time?: boolean
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount?: number
          created_at?: string
          description?: string | null
          key?: string
          one_time?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      states: {
        Row: {
          code: string | null
          country_id: string
          created_at: string
          id: string
          name: string
        }
        Insert: {
          code?: string | null
          country_id: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          code?: string | null
          country_id?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "states_country_id_fkey"
            columns: ["country_id"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["id"]
          },
        ]
      }
      study_material_requests: {
        Row: {
          audience: string
          board: string | null
          branch: string | null
          class_level: string | null
          created_at: string
          details: string | null
          id: string
          material_type: string | null
          semester: string | null
          status: string
          subject: string
          updated_at: string
          user_id: string
        }
        Insert: {
          audience?: string
          board?: string | null
          branch?: string | null
          class_level?: string | null
          created_at?: string
          details?: string | null
          id?: string
          material_type?: string | null
          semester?: string | null
          status?: string
          subject: string
          updated_at?: string
          user_id: string
        }
        Update: {
          audience?: string
          board?: string | null
          branch?: string | null
          class_level?: string | null
          created_at?: string
          details?: string | null
          id?: string
          material_type?: string | null
          semester?: string | null
          status?: string
          subject?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_material_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      study_materials: {
        Row: {
          approval_status: string
          audience: string
          board: string | null
          branch: string | null
          category: string
          class_level: string | null
          confirmed_rights: boolean
          confirmed_rights_at: string | null
          created_at: string
          description: string | null
          download_count: number
          file_name: string | null
          file_size_bytes: number | null
          id: string
          is_hidden: boolean
          licence: string
          material_type: string
          mime_type: string | null
          official_provider: string | null
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          semester: string | null
          source_url: string | null
          storage_path: string | null
          subject: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          approval_status?: string
          audience?: string
          board?: string | null
          branch?: string | null
          category: string
          class_level?: string | null
          confirmed_rights?: boolean
          confirmed_rights_at?: string | null
          created_at?: string
          description?: string | null
          download_count?: number
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          is_hidden?: boolean
          licence?: string
          material_type: string
          mime_type?: string | null
          official_provider?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          semester?: string | null
          source_url?: string | null
          storage_path?: string | null
          subject?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          approval_status?: string
          audience?: string
          board?: string | null
          branch?: string | null
          category?: string
          class_level?: string | null
          confirmed_rights?: boolean
          confirmed_rights_at?: string | null
          created_at?: string
          description?: string | null
          download_count?: number
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          is_hidden?: boolean
          licence?: string
          material_type?: string
          mime_type?: string | null
          official_provider?: string | null
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          semester?: string | null
          source_url?: string | null
          storage_path?: string | null
          subject?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_materials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      trusted_email_domains: {
        Row: {
          active: boolean
          company_id: string | null
          created_at: string
          domain: string
          grants_user_types: Database["public"]["Enums"]["user_type"][]
          id: string
          institution_id: string | null
          is_suffix: boolean
          kind: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          company_id?: string | null
          created_at?: string
          domain: string
          grants_user_types?: Database["public"]["Enums"]["user_type"][]
          id?: string
          institution_id?: string | null
          is_suffix?: boolean
          kind?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          company_id?: string | null
          created_at?: string
          domain?: string
          grants_user_types?: Database["public"]["Enums"]["user_type"][]
          id?: string
          institution_id?: string | null
          is_suffix?: boolean
          kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "trusted_email_domains_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trusted_email_domains_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_appearance_settings: {
        Row: {
          accent_blocked_by_cors: boolean
          bg_external_url: string | null
          bg_source: string
          bg_storage_path: string | null
          color_mode: string
          created_at: string
          custom_accent_dark_hsl: string | null
          custom_accent_light_hsl: string | null
          custom_overlay_opacity: number
          id: string
          role_theme: string
          updated_at: string
          user_id: string
        }
        Insert: {
          accent_blocked_by_cors?: boolean
          bg_external_url?: string | null
          bg_source?: string
          bg_storage_path?: string | null
          color_mode?: string
          created_at?: string
          custom_accent_dark_hsl?: string | null
          custom_accent_light_hsl?: string | null
          custom_overlay_opacity?: number
          id?: string
          role_theme?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          accent_blocked_by_cors?: boolean
          bg_external_url?: string | null
          bg_source?: string
          bg_storage_path?: string | null
          color_mode?: string
          created_at?: string
          custom_accent_dark_hsl?: string | null
          custom_accent_light_hsl?: string | null
          custom_overlay_opacity?: number
          id?: string
          role_theme?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_certifications: {
        Row: {
          created_at: string
          credential_url: string | null
          id: string
          issue_date: string | null
          issuer: string | null
          name: string
          source: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credential_url?: string | null
          id?: string
          issue_date?: string | null
          issuer?: string | null
          name: string
          source?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credential_url?: string | null
          id?: string
          issue_date?: string | null
          issuer?: string | null
          name?: string
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_coins: {
        Row: {
          created_at: string
          id: string
          last_claim_date: string | null
          streak: number
          total_coins: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          last_claim_date?: string | null
          streak?: number
          total_coins?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_claim_date?: string | null
          streak?: number
          total_coins?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_education: {
        Row: {
          batch: string | null
          board_id: string | null
          class: string | null
          created_at: string
          degree: string | null
          department: string | null
          graduation_year: number | null
          id: string
          institution_id: string | null
          is_current: boolean
          level: string | null
          roll_number: string | null
          section: string | null
          semester: string | null
          student_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          batch?: string | null
          board_id?: string | null
          class?: string | null
          created_at?: string
          degree?: string | null
          department?: string | null
          graduation_year?: number | null
          id?: string
          institution_id?: string | null
          is_current?: boolean
          level?: string | null
          roll_number?: string | null
          section?: string | null
          semester?: string | null
          student_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          batch?: string | null
          board_id?: string | null
          class?: string | null
          created_at?: string
          degree?: string | null
          department?: string | null
          graduation_year?: number | null
          id?: string
          institution_id?: string | null
          is_current?: boolean
          level?: string | null
          roll_number?: string | null
          section?: string | null
          semester?: string | null
          student_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_education_board_id_fkey"
            columns: ["board_id"]
            isOneToOne: false
            referencedRelation: "boards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_education_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_languages: {
        Row: {
          created_at: string
          id: string
          name: string
          proficiency: string | null
          source: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          proficiency?: string | null
          source?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          proficiency?: string | null
          source?: string
          user_id?: string
        }
        Relationships: []
      }
      user_projects: {
        Row: {
          created_at: string
          description: string | null
          id: string
          link: string | null
          source: string
          technologies: string[] | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          link?: string | null
          source?: string
          technologies?: string[] | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          link?: string | null
          source?: string
          technologies?: string[] | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_skills: {
        Row: {
          category: string | null
          created_at: string
          id: string
          name: string
          source: string
          updated_at: string
          user_id: string
          verification: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          name: string
          source?: string
          updated_at?: string
          user_id: string
          verification?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          name?: string
          source?: string
          updated_at?: string
          user_id?: string
          verification?: string
        }
        Relationships: []
      }
      user_verifications: {
        Row: {
          created_at: string
          evidence_url: string | null
          id: string
          kind: string
          meta: Json
          status: string
          updated_at: string
          user_id: string
          verified_at: string | null
        }
        Insert: {
          created_at?: string
          evidence_url?: string | null
          id?: string
          kind: string
          meta?: Json
          status?: string
          updated_at?: string
          user_id: string
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          evidence_url?: string | null
          id?: string
          kind?: string
          meta?: Json
          status?: string
          updated_at?: string
          user_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      user_blocks: {
        Row: {
          blocked_user_id: string
          blocker_user_id: string
          created_at: string
        }
        Insert: {
          blocked_user_id: string
          blocker_user_id: string
          created_at?: string
        }
        Update: {
          blocked_user_id?: string
          blocker_user_id?: string
          created_at?: string
        }
        Relationships: []
      }
      user_badges: {
        Row: {
          awarded_at: string
          badge_key: string
          bonus_coins_awarded: number
          progress_value: number
          transaction_id: string | null
          user_id: string
        }
        Insert: {
          awarded_at?: string
          badge_key: string
          bonus_coins_awarded?: number
          progress_value?: number
          transaction_id?: string | null
          user_id: string
        }
        Update: {
          awarded_at?: string
          badge_key?: string
          bonus_coins_awarded?: number
          progress_value?: number
          transaction_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_badges_badge_key_fkey"
            columns: ["badge_key"]
            isOneToOne: false
            referencedRelation: "badge_definitions"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "user_badges_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "coin_transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_policy_acceptances: {
        Row: {
          accepted_at: string
          policy_key: string
          user_id: string
          version: string
        }
        Insert: {
          accepted_at?: string
          policy_key: string
          user_id: string
          version: string
        }
        Update: {
          accepted_at?: string
          policy_key?: string
          user_id?: string
          version?: string
        }
        Relationships: []
      }
      user_suspensions: {
        Row: {
          active: boolean
          created_at: string
          reason: string
          suspended_by: string
          suspended_until: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          reason: string
          suspended_by: string
          suspended_until?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          reason?: string
          suspended_by?: string
          suspended_until?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      video_study_sessions: {
        Row: {
          channel_title: string | null
          chapter_source: string
          chapters: Json
          completed_chapter_ids: Json
          created_at: string
          current_block_index: number
          doubts_text: string
          focus_blocks: Json
          goal_id: string | null
          id: string
          interruption_count: number
          interruption_events: Json
          last_studied_at: string
          notes_text: string
          sessions_completed: number
          status: string
          timer_mode: string
          timer_remaining_seconds: number
          topic: string
          updated_at: string
          user_id: string
          video_duration_seconds: number
          video_position_seconds: number
          video_title: string
          youtube_url: string
          youtube_video_id: string
        }
        Insert: {
          channel_title?: string | null
          chapter_source?: string
          chapters?: Json
          completed_chapter_ids?: Json
          created_at?: string
          current_block_index?: number
          doubts_text?: string
          focus_blocks?: Json
          goal_id?: string | null
          id?: string
          interruption_count?: number
          interruption_events?: Json
          last_studied_at?: string
          notes_text?: string
          sessions_completed?: number
          status?: string
          timer_mode?: string
          timer_remaining_seconds?: number
          topic: string
          updated_at?: string
          user_id: string
          video_duration_seconds: number
          video_position_seconds?: number
          video_title: string
          youtube_url: string
          youtube_video_id: string
        }
        Update: {
          channel_title?: string | null
          chapter_source?: string
          chapters?: Json
          completed_chapter_ids?: Json
          created_at?: string
          current_block_index?: number
          doubts_text?: string
          focus_blocks?: Json
          goal_id?: string | null
          id?: string
          interruption_count?: number
          interruption_events?: Json
          last_studied_at?: string
          notes_text?: string
          sessions_completed?: number
          status?: string
          timer_mode?: string
          timer_remaining_seconds?: number
          topic?: string
          updated_at?: string
          user_id?: string
          video_duration_seconds?: number
          video_position_seconds?: number
          video_title?: string
          youtube_url?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_study_sessions_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "goals"
            referencedColumns: ["id"]
          },
        ]
      }
      user_follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
        }
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
        }
        Relationships: []
      }
      qa_questions: {
        Row: {
          accepted_answer_id: string | null
          answers_count: number
          author_id: string
          body: string
          created_at: string
          downvotes_count: number
          followers_count: number
          id: string
          is_hidden: boolean
          post_type: string
          tags: string[]
          title: string
          topic: string
          updated_at: string
          upvotes_count: number
        }
        Insert: {
          accepted_answer_id?: string | null
          answers_count?: number
          author_id: string
          body?: string
          created_at?: string
          downvotes_count?: number
          followers_count?: number
          id?: string
          is_hidden?: boolean
          post_type?: string
          tags?: string[]
          title: string
          topic?: string
          updated_at?: string
          upvotes_count?: number
        }
        Update: {
          accepted_answer_id?: string | null
          answers_count?: number
          author_id?: string
          body?: string
          created_at?: string
          downvotes_count?: number
          followers_count?: number
          id?: string
          is_hidden?: boolean
          post_type?: string
          tags?: string[]
          title?: string
          topic?: string
          updated_at?: string
          upvotes_count?: number
        }
        Relationships: []
      }
      qa_answers: {
        Row: {
          author_credential: string | null
          author_id: string
          body: string
          comments_count: number
          created_at: string
          downvotes_count: number
          id: string
          is_accepted: boolean
          is_hidden: boolean
          question_id: string
          updated_at: string
          upvotes_count: number
        }
        Insert: {
          author_credential?: string | null
          author_id: string
          body: string
          comments_count?: number
          created_at?: string
          downvotes_count?: number
          id?: string
          is_accepted?: boolean
          is_hidden?: boolean
          question_id: string
          updated_at?: string
          upvotes_count?: number
        }
        Update: {
          author_credential?: string | null
          author_id?: string
          body?: string
          comments_count?: number
          created_at?: string
          downvotes_count?: number
          id?: string
          is_accepted?: boolean
          is_hidden?: boolean
          question_id?: string
          updated_at?: string
          upvotes_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "qa_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "qa_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_question_upvotes: {
        Row: {
          created_at: string
          question_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          question_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          question_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_question_upvotes_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "qa_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_question_downvotes: {
        Row: {
          created_at: string
          question_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          question_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          question_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_question_downvotes_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "qa_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_answer_upvotes: {
        Row: {
          answer_id: string
          created_at: string
          user_id: string
        }
        Insert: {
          answer_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          answer_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_answer_upvotes_answer_id_fkey"
            columns: ["answer_id"]
            isOneToOne: false
            referencedRelation: "qa_answers"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_answer_downvotes: {
        Row: {
          answer_id: string
          created_at: string
          user_id: string
        }
        Insert: {
          answer_id: string
          created_at?: string
          user_id: string
        }
        Update: {
          answer_id?: string
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_answer_downvotes_answer_id_fkey"
            columns: ["answer_id"]
            isOneToOne: false
            referencedRelation: "qa_answers"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_answer_comments: {
        Row: {
          answer_id: string
          author_id: string
          body: string
          created_at: string
          id: string
          is_hidden: boolean
          updated_at: string
        }
        Insert: {
          answer_id: string
          author_id: string
          body: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          updated_at?: string
        }
        Update: {
          answer_id?: string
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_answer_comments_answer_id_fkey"
            columns: ["answer_id"]
            isOneToOne: false
            referencedRelation: "qa_answers"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_bookmarks: {
        Row: {
          created_at: string
          question_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          question_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          question_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_bookmarks_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "qa_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_question_follows: {
        Row: {
          created_at: string
          question_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          question_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          question_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_question_follows_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "qa_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      qa_topic_follows: {
        Row: {
          created_at: string
          topic: string
          user_id: string
        }
        Insert: {
          created_at?: string
          topic: string
          user_id: string
        }
        Update: {
          created_at?: string
          topic?: string
          user_id?: string
        }
        Relationships: []
      }
      qa_answer_requests: {
        Row: {
          created_at: string
          id: string
          question_id: string
          requested_user_id: string
          requester_id: string
          status: string
        }
        Insert: {
          created_at?: string
          id?: string
          question_id: string
          requested_user_id: string
          requester_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          question_id?: string
          requested_user_id?: string
          requester_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "qa_answer_requests_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "qa_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_conversations: {
        Row: {
          accepted_at: string | null
          created_at: string
          declined_at: string | null
          deleted_for_a_at: string | null
          deleted_for_b_at: string | null
          id: string
          last_message_at: string
          last_message_sender_id: string | null
          last_message_text: string | null
          participant_a: string
          participant_b: string
          participant_pair: string
          request_note: string | null
          requested_by: string | null
          status: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          declined_at?: string | null
          deleted_for_a_at?: string | null
          deleted_for_b_at?: string | null
          id?: string
          last_message_at?: string
          last_message_sender_id?: string | null
          last_message_text?: string | null
          participant_a: string
          participant_b: string
          participant_pair?: string
          request_note?: string | null
          requested_by?: string | null
          status?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          declined_at?: string | null
          deleted_for_a_at?: string | null
          deleted_for_b_at?: string | null
          id?: string
          last_message_at?: string
          last_message_sender_id?: string | null
          last_message_text?: string | null
          participant_a?: string
          participant_b?: string
          participant_pair?: string
          request_note?: string | null
          requested_by?: string | null
          status?: string
        }
        Relationships: []
      }
      direct_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          media_duration_sec: number | null
          media_mime: string | null
          media_name: string | null
          media_path: string | null
          media_size_bytes: number | null
          meeting_data: Json | null
          message_type: string
          reactions: Json
          read_at: string | null
          recipient_id: string
          reply_to_message_id: string | null
          sender_id: string
          shared_question_id: string | null
          starred_by: string[]
        }
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          media_duration_sec?: number | null
          media_mime?: string | null
          media_name?: string | null
          media_path?: string | null
          media_size_bytes?: number | null
          meeting_data?: Json | null
          message_type?: string
          reactions?: Json
          read_at?: string | null
          recipient_id: string
          reply_to_message_id?: string | null
          sender_id: string
          shared_question_id?: string | null
          starred_by?: string[]
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          media_duration_sec?: number | null
          media_mime?: string | null
          media_name?: string | null
          media_path?: string | null
          media_size_bytes?: number | null
          meeting_data?: Json | null
          message_type?: string
          reactions?: Json
          read_at?: string | null
          recipient_id?: string
          reply_to_message_id?: string | null
          sender_id?: string
          shared_question_id?: string | null
          starred_by?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "direct_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "direct_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_messages_shared_question_id_fkey"
            columns: ["shared_question_id"]
            isOneToOne: false
            referencedRelation: "qa_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      meet_rooms: {
        Row: {
          call_type: string
          community_id: string
          created_at: string
          created_by: string
          id: string
          title: string
        }
        Insert: {
          call_type?: string
          community_id: string
          created_at?: string
          created_by: string
          id: string
          title?: string
        }
        Update: {
          call_type?: string
          community_id?: string
          created_at?: string
          created_by?: string
          id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "meet_rooms_community_id_fkey"
            columns: ["community_id"]
            isOneToOne: false
            referencedRelation: "communities"
            referencedColumns: ["id"]
          },
        ]
      }
      official_group_followers: {
        Row: {
          created_at: string
          group_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          group_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          group_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "official_group_followers_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "official_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      official_group_posts: {
        Row: {
          author_id: string
          body: string
          category: string
          created_at: string
          group_id: string
          id: string
          is_pinned: boolean
          title: string
        }
        Insert: {
          author_id: string
          body: string
          category?: string
          created_at?: string
          group_id: string
          id?: string
          is_pinned?: boolean
          title: string
        }
        Update: {
          author_id?: string
          body?: string
          category?: string
          created_at?: string
          group_id?: string
          id?: string
          is_pinned?: boolean
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "official_group_posts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "official_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      official_groups: {
        Row: {
          created_at: string
          description: string
          id: string
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          description: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      user_chat_preferences: {
        Row: {
          chat_wallpaper: string
          created_at: string
          enter_to_send: boolean
          read_receipts_enabled: boolean
          show_online_status: boolean
          sound_effects_enabled: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          chat_wallpaper?: string
          created_at?: string
          enter_to_send?: boolean
          read_receipts_enabled?: boolean
          show_online_status?: boolean
          sound_effects_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          chat_wallpaper?: string
          created_at?: string
          enter_to_send?: boolean
          read_receipts_enabled?: boolean
          show_online_status?: boolean
          sound_effects_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      public_profiles: {
        Row: {
          about_me: string | null
          avatar_url: string | null
          background: string | null
          display_name: string | null
          education: Json | null
          experience: Json | null
          expertise: string[] | null
          is_admin: boolean | null
          location: string | null
          professional_links: Json | null
          social_links: Json | null
          user_id: string
        }
        Relationships: []
      }
    }
    Functions: {
      accept_qa_answer: {
        Args: { p_answer_id: string; p_question_id: string }
        Returns: boolean
      }
      is_account_admin: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      get_or_create_direct_conversation: {
        Args: { p_other_user_id: string; p_request_note?: string }
        Returns: {
          accepted_at: string | null
          created_at: string
          declined_at: string | null
          deleted_for_a_at: string | null
          deleted_for_b_at: string | null
          id: string
          last_message_at: string
          last_message_sender_id: string | null
          last_message_text: string | null
          participant_a: string
          participant_b: string
          participant_pair: string
          request_note: string | null
          requested_by: string | null
          status: string
        }
      }
      respond_to_chat_request: {
        Args: { p_accept: boolean; p_conversation_id: string }
        Returns: {
          accepted_at: string | null
          created_at: string
          declined_at: string | null
          deleted_for_a_at: string | null
          deleted_for_b_at: string | null
          id: string
          last_message_at: string
          last_message_sender_id: string | null
          last_message_text: string | null
          participant_a: string
          participant_b: string
          participant_pair: string
          request_note: string | null
          requested_by: string | null
          status: string
        }
      }
      create_community_meet_room: {
        Args: {
          p_call_type?: string
          p_community_id: string
          p_room_id: string
          p_title?: string
        }
        Returns: {
          call_type: string
          community_id: string
          created_at: string
          created_by: string
          id: string
          title: string
        }
      }
      delete_direct_conversation: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      get_official_group_owners: {
        Args: never
        Returns: {
          avatar_url: string | null
          background: string
          display_name: string
          user_id: string
        }[]
      }
      get_shared_communities: {
        Args: { p_other_user_id: string }
        Returns: {
          id: string
          name: string
        }[]
      }
      has_accepted_guidelines: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      is_active_community_member: {
        Args: { p_community_id: string; p_user_id: string }
        Returns: boolean
      }
      shares_community_with: {
        Args: { p_user_a: string; p_user_b: string }
        Returns: boolean
      }
      respond_to_meeting_invite: {
        Args: { p_message_id: string; p_response: string }
        Returns: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          media_duration_sec: number | null
          media_mime: string | null
          media_name: string | null
          media_path: string | null
          media_size_bytes: number | null
          meeting_data: Json | null
          message_type: string
          reactions: Json
          read_at: string | null
          recipient_id: string
          reply_to_message_id: string | null
          sender_id: string
          shared_question_id: string | null
          starred_by: string[]
        }
      }
      toggle_dm_reaction: {
        Args: { p_emoji: string; p_message_id: string }
        Returns: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          media_duration_sec: number | null
          media_mime: string | null
          media_name: string | null
          media_path: string | null
          media_size_bytes: number | null
          meeting_data: Json | null
          message_type: string
          reactions: Json
          read_at: string | null
          recipient_id: string
          reply_to_message_id: string | null
          sender_id: string
          shared_question_id: string | null
          starred_by: string[]
        }
      }
      toggle_dm_star: {
        Args: { p_message_id: string }
        Returns: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          media_duration_sec: number | null
          media_mime: string | null
          media_name: string | null
          media_path: string | null
          media_size_bytes: number | null
          meeting_data: Json | null
          message_type: string
          reactions: Json
          read_at: string | null
          recipient_id: string
          reply_to_message_id: string | null
          sender_id: string
          shared_question_id: string | null
          starred_by: string[]
        }
      }
      award_coins: {
        Args: {
          p_amount: number
          p_metadata?: Json
          p_notes?: string
          p_reference_id?: string
          p_reference_type?: string
          p_reward_key?: string
          p_type: string
          p_user_id: string
        }
        Returns: Json
      }
      claim_one_time_reward: {
        Args: { p_reward_key: string; p_user_id: string }
        Returns: Json
      }
      clerk_user_id: { Args: never; Returns: string }
      community_role_rank: { Args: { _role: string }; Returns: number }
      current_guidelines_version: { Args: never; Returns: string }
      current_terms_version: { Args: never; Returns: string }
      join_community: {
        Args: { p_community_id: string }
        Returns: Json
      }
      evaluate_user_badges: {
        Args: { p_user_id: string }
        Returns: Json
      }
      get_achievements_leaderboard: {
        Args: { p_limit?: number; p_period?: string }
        Returns: {
          awards_count: number
          badges_count: number
          coins_earned: number
          display_name: string
          is_current_user: boolean
          period_start: string
          rank: number
        }[]
      }
      get_public_badge_verification: {
        Args: { p_code: string }
        Returns: {
          action_metric: string
          awarded_at: string
          badge_category: string
          badge_description: string
          badge_key: string
          badge_title: string
          code: string
          display_name: string
          threshold: number
        }[]
      }
      get_quiz_leaderboard: {
        Args: { p_limit?: number; p_quiz_id?: string | null }
        Returns: {
          avatar_url: string | null
          avg_score_percent: number
          best_duration_seconds: number | null
          best_score_percent: number
          coins_earned: number
          display_name: string
          last_attempt_at: string
          quizzes_completed: number
          rank: number
          total_points: number
          user_id: string
        }[]
      }
      has_accepted_current_policies: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      has_community_role: {
        Args: { _community_id: string; _min_role: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_blocked_between: {
        Args: { p_user_a: string; p_user_b: string }
        Returns: boolean
      }
      is_community_member: {
        Args: { _community_id: string; _user_id: string }
        Returns: boolean
      }
      is_school_student: {
        Args: { _user_id: string }
        Returns: boolean
      }
      is_user_suspended: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      mark_notifications_read: { Args: { p_ids?: string[] }; Returns: number }
      my_portal_access: { Args: never; Returns: Json }
      portal_for_user_type: {
        Args: { _t: Database["public"]["Enums"]["user_type"] }
        Returns: string
      }
      refresh_portal_access: { Args: never; Returns: Json }
      search_companies: {
        Args: { p_limit?: number; q: string }
        Returns: {
          aliases: string[]
          id: string
          industry: string
          logo_url: string
          name: string
          score: number
          website: string
        }[]
      }
      search_institutions: {
        Args: {
          p_limit?: number
          p_state_id?: string
          p_type_key?: string
          q: string
        }
        Returns: {
          aliases: string[]
          city_name: string
          id: string
          logo_url: string
          name: string
          score: number
          short_name: string
          state_name: string
          type_key: string
        }[]
      }
      show_limit: { Args: never; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      spend_coins: {
        Args: {
          p_amount: number
          p_metadata?: Json
          p_notes?: string
          p_reference_id?: string
          p_reference_type?: string
          p_type: string
          p_user_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
      community_role: "admin" | "moderator" | "contributor" | "follower"
      user_type:
        | "school_student"
        | "college_student"
        | "professional"
        | "faculty"
        | "research_scholar"
        | "other"
        | "industry_mentor"
        | "recruiter"
        | "startup_founder"
        | "institution"
        | "organization"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
      community_role: ["admin", "moderator", "contributor", "follower"],
      user_type: [
        "school_student",
        "college_student",
        "professional",
        "faculty",
        "research_scholar",
        "other",
        "industry_mentor",
        "recruiter",
        "startup_founder",
        "institution",
        "organization",
      ],
    },
  },
} as const
