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
          likes_count?: number
          media?: Json
          post_type?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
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
      feed_items: {
        Row: {
          author_name: string | null
          author_user_id: string | null
          body: string | null
          community_id: string | null
          created_at: string
          id: string
          image_url: string | null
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
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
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
      deduct_coins_and_join_community: {
        Args: { p_coin_cost: number; p_community_id: string; p_user_id: string }
        Returns: Json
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
      is_community_member: {
        Args: { _community_id: string; _user_id: string }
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
