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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      calendar_accounts: {
        Row: {
          access_token: string | null
          created_at: string
          email: string
          expires_at: string | null
          id: string
          last_synced_at: string | null
          needs_reauth: boolean
          provider: Database["public"]["Enums"]["calendar_provider"]
          refresh_token: string | null
          sync_token: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          created_at?: string
          email: string
          expires_at?: string | null
          id?: string
          last_synced_at?: string | null
          needs_reauth?: boolean
          provider?: Database["public"]["Enums"]["calendar_provider"]
          refresh_token?: string | null
          sync_token?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string | null
          created_at?: string
          email?: string
          expires_at?: string | null
          id?: string
          last_synced_at?: string | null
          needs_reauth?: boolean
          provider?: Database["public"]["Enums"]["calendar_provider"]
          refresh_token?: string | null
          sync_token?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          calendar_account_id: string
          cancelled: boolean
          ends_at: string
          etag: string | null
          fetched_at: string
          google_event_id: string
          id: string
          is_all_day: boolean
          starts_at: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          calendar_account_id: string
          cancelled?: boolean
          ends_at: string
          etag?: string | null
          fetched_at?: string
          google_event_id: string
          id?: string
          is_all_day?: boolean
          starts_at: string
          title?: string | null
        }
        Update: {
          calendar_account_id?: string
          cancelled?: boolean
          ends_at?: string
          etag?: string | null
          fetched_at?: string
          google_event_id?: string
          id?: string
          is_all_day?: boolean
          starts_at?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_calendar_account_id_fkey"
            columns: ["calendar_account_id"]
            isOneToOne: false
            referencedRelation: "calendar_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      day_plans: {
        Row: {
          closed_at: string | null
          created_at: string
          day: string
          done_min: number
          id: string
          moved_count: number
          planned_min: number
          rev: number
          state: Database["public"]["Enums"]["day_plan_state"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          day: string
          done_min?: number
          id?: string
          moved_count?: number
          planned_min?: number
          rev?: number
          state?: Database["public"]["Enums"]["day_plan_state"]
          updated_at?: string
          user_id: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          day?: string
          done_min?: number
          id?: string
          moved_count?: number
          planned_min?: number
          rev?: number
          state?: Database["public"]["Enums"]["day_plan_state"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      focus_sessions: {
        Row: {
          created_at: string
          ended_at: string | null
          id: string
          paused_ms: number
          source: Database["public"]["Enums"]["focus_source"]
          started_at: string
          task_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ended_at?: string | null
          id?: string
          paused_ms?: number
          source?: Database["public"]["Enums"]["focus_source"]
          started_at: string
          task_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          id?: string
          paused_ms?: number
          source?: Database["public"]["Enums"]["focus_source"]
          started_at?: string
          task_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "focus_sessions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_log: {
        Row: {
          id: number
          kind: Database["public"]["Enums"]["notify_kind"]
          sent_at: string
          sent_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          kind: Database["public"]["Enums"]["notify_kind"]
          sent_at?: string
          sent_on: string
          user_id: string
        }
        Update: {
          id?: never
          kind?: Database["public"]["Enums"]["notify_kind"]
          sent_at?: string
          sent_on?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          break_length_min: number
          break_start_min: number
          created_at: string
          default_length_min: number
          deleted_at: string | null
          display_name: string | null
          hour12: boolean
          id: string
          locale: string
          onboarded_at: string | null
          plan_at_min: number
          shutdown_at_min: number
          theme: Database["public"]["Enums"]["theme_name"]
          tz: string
          updated_at: string
          work_end_min: number
          work_start_min: number
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          break_length_min?: number
          break_start_min?: number
          created_at?: string
          default_length_min?: number
          deleted_at?: string | null
          display_name?: string | null
          hour12?: boolean
          id: string
          locale?: string
          onboarded_at?: string | null
          plan_at_min?: number
          shutdown_at_min?: number
          theme?: Database["public"]["Enums"]["theme_name"]
          tz?: string
          updated_at?: string
          work_end_min?: number
          work_start_min?: number
        }
        Update: {
          avatar_url?: string | null
          break_length_min?: number
          break_start_min?: number
          created_at?: string
          default_length_min?: number
          deleted_at?: string | null
          display_name?: string | null
          hour12?: boolean
          id?: string
          locale?: string
          onboarded_at?: string | null
          plan_at_min?: number
          shutdown_at_min?: number
          theme?: Database["public"]["Enums"]["theme_name"]
          tz?: string
          updated_at?: string
          work_end_min?: number
          work_start_min?: number
        }
        Relationships: []
      }
      projects: {
        Row: {
          archived: boolean
          color: string
          created_at: string
          deleted: boolean
          id: string
          name: string
          rev: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          color?: string
          created_at?: string
          deleted?: boolean
          id?: string
          name: string
          rev?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          archived?: boolean
          color?: string
          created_at?: string
          deleted?: boolean
          id?: string
          name?: string
          rev?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          failed_count: number
          id: string
          installed_pwa: boolean
          last_used_at: string | null
          p256dh: string
          platform: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          failed_count?: number
          id?: string
          installed_pwa?: boolean
          last_used_at?: string | null
          p256dh: string
          platform?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          failed_count?: number
          id?: string
          installed_pwa?: boolean
          last_used_at?: string | null
          p256dh?: string
          platform?: string | null
          user_id?: string
        }
        Relationships: []
      }
      sub_steps: {
        Row: {
          created_at: string
          deleted: boolean
          done: boolean
          id: string
          position: number
          rev: number
          task_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted?: boolean
          done?: boolean
          id?: string
          position?: number
          rev?: number
          task_id: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted?: boolean
          done?: boolean
          id?: string
          position?: number
          rev?: number
          task_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_steps_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_log: {
        Row: {
          applied_at: string
          client_rev: number | null
          entity: string
          entity_id: string
          id: number
          mutation_id: string | null
          op: Database["public"]["Enums"]["sync_op"]
          server_rev: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          client_rev?: number | null
          entity: string
          entity_id: string
          id?: never
          mutation_id?: string | null
          op: Database["public"]["Enums"]["sync_op"]
          server_rev?: number
          user_id: string
        }
        Update: {
          applied_at?: string
          client_rev?: number | null
          entity?: string
          entity_id?: string
          id?: never
          mutation_id?: string | null
          op?: Database["public"]["Enums"]["sync_op"]
          server_rev?: number
          user_id?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          created_at: string
          day: string | null
          deleted: boolean
          done_at: string | null
          id: string
          length_min: number
          notes: string | null
          order_key: number
          project_id: string | null
          rev: number
          start_min: number | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day?: string | null
          deleted?: boolean
          done_at?: string | null
          id?: string
          length_min?: number
          notes?: string | null
          order_key?: number
          project_id?: string | null
          rev?: number
          start_min?: number | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          day?: string | null
          deleted?: boolean
          done_at?: string | null
          id?: string
          length_min?: number
          notes?: string | null
          order_key?: number
          project_id?: string | null
          rev?: number
          start_min?: number | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_summaries: {
        Row: {
          best_day: string | null
          created_at: string
          done_min: number
          id: string
          moved_count: number
          pct: number
          per_day: NonNullable<Json>
          planned_min: number
          top_project_id: string | null
          updated_at: string
          user_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          best_day?: string | null
          created_at?: string
          done_min?: number
          id?: string
          moved_count?: number
          pct?: number
          per_day?: NonNullable<Json>
          planned_min?: number
          top_project_id?: string | null
          updated_at?: string
          user_id: string
          week_start: string
        }
        Update: {
          best_day?: string | null
          created_at?: string
          done_min?: number
          id?: string
          moved_count?: number
          pct?: number
          per_day?: NonNullable<Json>
          planned_min?: number
          top_project_id?: string | null
          updated_at?: string
          user_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_summaries_top_project_id_fkey"
            columns: ["top_project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      current_sync_rev: { Args: Record<PropertyKey, never>; Returns: number }
      log_sync_mutation: {
        Args: {
          p_client_rev: number
          p_entity: string
          p_entity_id: string
          p_mutation_id: string
          p_op: Database["public"]["Enums"]["sync_op"]
        }
        Returns: number
      }
    }
    Enums: {
      calendar_provider: "google" | "outlook"
      day_plan_state: "planning" | "active" | "closed"
      focus_source: "now_card" | "focus_mode"
      notify_kind: "plan" | "shutdown" | "review"
      sync_op: "upsert" | "delete"
      task_status: "inbox" | "planned" | "done"
      theme_name: "daylight" | "graphite" | "meadow" | "forest"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      calendar_provider: ["google", "outlook"],
      day_plan_state: ["planning", "active", "closed"],
      focus_source: ["now_card", "focus_mode"],
      notify_kind: ["plan", "shutdown", "review"],
      sync_op: ["upsert", "delete"],
      task_status: ["inbox", "planned", "done"],
      theme_name: ["daylight", "graphite", "meadow", "forest"],
    },
  },
} as const
