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
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      allergens: {
        Row: {
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
        }
        Update: {
          id?: string
          name?: string
        }
        Relationships: []
      }
      capability_catalog: {
        Row: {
          capability: string
          default_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          capability: string
          default_enabled?: boolean
        }
        Update: {
          capability?: string
          default_enabled?: boolean
        }
        Relationships: []
      }
      child_allergens: {
        Row: {
          allergen_id: string
          child_id: string
        }
        ComputedFields: never
        Insert: {
          allergen_id: string
          child_id: string
        }
        Update: {
          allergen_id?: string
          child_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_allergens_allergen_id_fkey"
            columns: ["allergen_id"]
            isOneToOne: false
            referencedRelation: "allergens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_allergens_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      child_lunch_days: {
        Row: {
          child_id: string
          school_id: string
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          child_id: string
          school_id: string
          weekdays: number[]
        }
        Update: {
          child_id?: string
          school_id?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "child_lunch_days_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_lunch_days_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      children: {
        Row: {
          class_id: string | null
          created_at: string | null
          first_name: string
          id: string
          is_active: boolean
          last_name: string
        }
        ComputedFields: never
        Insert: {
          class_id?: string | null
          created_at?: string | null
          first_name: string
          id?: string
          is_active?: boolean
          last_name: string
        }
        Update: {
          class_id?: string | null
          created_at?: string | null
          first_name?: string
          id?: string
          is_active?: boolean
          last_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "children_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "children_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "meal_history"
            referencedColumns: ["class_id"]
          },
        ]
      }
      class_capability_overrides: {
        Row: {
          capability: string
          class_id: string
          enabled: boolean
        }
        ComputedFields: never
        Insert: {
          capability: string
          class_id: string
          enabled: boolean
        }
        Update: {
          capability?: string
          class_id?: string
          enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "class_capability_overrides_capability_fkey"
            columns: ["capability"]
            isOneToOne: false
            referencedRelation: "capability_catalog"
            referencedColumns: ["capability"]
          },
          {
            foreignKeyName: "class_capability_overrides_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_capability_overrides_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "meal_history"
            referencedColumns: ["class_id"]
          },
        ]
      }
      classes: {
        Row: {
          id: string
          is_active: boolean
          name: string
          school_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          name: string
          school_id?: string | null
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
          school_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_attendance: {
        Row: {
          attendance_date: string
          child_id: string
          class_id: string
          confirmed_at: string
          confirmed_by: string
          present: boolean
          school_id: string
        }
        ComputedFields: never
        Insert: {
          attendance_date: string
          child_id: string
          class_id: string
          confirmed_at?: string
          confirmed_by: string
          present: boolean
          school_id: string
        }
        Update: {
          attendance_date?: string
          child_id?: string
          class_id?: string
          confirmed_at?: string
          confirmed_by?: string
          present?: boolean
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_attendance_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_attendance_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_attendance_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "meal_history"
            referencedColumns: ["class_id"]
          },
          {
            foreignKeyName: "daily_attendance_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_attendance_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      device_claims: {
        Row: {
          claimed_at: string
          device_id: string
          device_identifier: string
          id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          device_id: string
          device_identifier: string
          id?: string
        }
        Update: {
          claimed_at?: string
          device_id?: string
          device_identifier?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_claims_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      device_setup_attempts: {
        Row: {
          attempt_count: number
          device_identifier: string
          last_attempt_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          device_identifier: string
          last_attempt_at?: string
          window_started_at?: string
        }
        Update: {
          attempt_count?: number
          device_identifier?: string
          last_attempt_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      device_setup_global_attempts: {
        Row: {
          attempt_count: number
          id: boolean
          last_attempt_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          id?: boolean
          last_attempt_at?: string
          window_started_at?: string
        }
        Update: {
          attempt_count?: number
          id?: boolean
          last_attempt_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      devices: {
        Row: {
          active: boolean
          config_code_expires_at: string | null
          config_code_hash: string | null
          created_at: string
          id: string
          identifier: string | null
          last_seen_at: string | null
          name: string
          revoked: boolean
          revoked_at: string | null
          school_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          config_code_expires_at?: string | null
          config_code_hash?: string | null
          created_at?: string
          id?: string
          identifier?: string | null
          last_seen_at?: string | null
          name: string
          revoked?: boolean
          revoked_at?: string | null
          school_id: string
        }
        Update: {
          active?: boolean
          config_code_expires_at?: string | null
          config_code_hash?: string | null
          created_at?: string
          id?: string
          identifier?: string | null
          last_seen_at?: string | null
          name?: string
          revoked?: boolean
          revoked_at?: string | null
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "devices_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      family_requests: {
        Row: {
          child_id: string
          contact_detail: string | null
          contact_method: Database["public"]["Enums"]["contact_method"] | null
          created_at: string
          date: string
          id: string
          message: string
          parent_id: string
          payload: NonNullable<Json>
          request_type: Database["public"]["Enums"]["family_request_type"]
        }
        ComputedFields: never
        Insert: {
          child_id: string
          contact_detail?: string | null
          contact_method?: Database["public"]["Enums"]["contact_method"] | null
          created_at?: string
          date: string
          id?: string
          message: string
          parent_id?: string
          payload?: NonNullable<Json>
          request_type: Database["public"]["Enums"]["family_request_type"]
        }
        Update: {
          child_id?: string
          contact_detail?: string | null
          contact_method?: Database["public"]["Enums"]["contact_method"] | null
          created_at?: string
          date?: string
          id?: string
          message?: string
          parent_id?: string
          payload?: NonNullable<Json>
          request_type?: Database["public"]["Enums"]["family_request_type"]
        }
        Relationships: [
          {
            foreignKeyName: "family_requests_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_requests_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      incidents: {
        Row: {
          category: string | null
          child_id: string | null
          created_at: string | null
          date: string | null
          description: string | null
          family_responded_at: string | null
          family_response: string | null
          family_seen: boolean | null
          id: string
          monitor_id: string
          monitor_validated: boolean | null
          requires_family_signature: boolean | null
          reviewed: boolean | null
          send_notification: boolean | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          child_id?: string | null
          created_at?: string | null
          date?: string | null
          description?: string | null
          family_responded_at?: string | null
          family_response?: string | null
          family_seen?: boolean | null
          id?: string
          monitor_id: string
          monitor_validated?: boolean | null
          requires_family_signature?: boolean | null
          reviewed?: boolean | null
          send_notification?: boolean | null
        }
        Update: {
          category?: string | null
          child_id?: string | null
          created_at?: string | null
          date?: string | null
          description?: string | null
          family_responded_at?: string | null
          family_response?: string | null
          family_seen?: boolean | null
          id?: string
          monitor_id?: string
          monitor_validated?: boolean | null
          requires_family_signature?: boolean | null
          reviewed?: boolean | null
          send_notification?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "incidents_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incidents_monitor_id_fkey"
            columns: ["monitor_id"]
            isOneToOne: false
            referencedRelation: "meal_history"
            referencedColumns: ["monitor_id"]
          },
          {
            foreignKeyName: "incidents_monitor_id_fkey"
            columns: ["monitor_id"]
            isOneToOne: false
            referencedRelation: "monitors"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_records: {
        Row: {
          child_id: string
          dessert: Database["public"]["Enums"]["meal_status"]
          first_course: Database["public"]["Enums"]["meal_status"]
          id: string
          meal_type_id: string
          notes: string | null
          recorded_at: string
          recorded_by: string
          recorded_date: string
          second_course: Database["public"]["Enums"]["meal_status"]
          status: Database["public"]["Enums"]["meal_status"]
        }
        ComputedFields: never
        Insert: {
          child_id: string
          dessert?: Database["public"]["Enums"]["meal_status"]
          first_course?: Database["public"]["Enums"]["meal_status"]
          id?: string
          meal_type_id: string
          notes?: string | null
          recorded_at?: string
          recorded_by: string
          recorded_date?: string
          second_course?: Database["public"]["Enums"]["meal_status"]
          status: Database["public"]["Enums"]["meal_status"]
        }
        Update: {
          child_id?: string
          dessert?: Database["public"]["Enums"]["meal_status"]
          first_course?: Database["public"]["Enums"]["meal_status"]
          id?: string
          meal_type_id?: string
          notes?: string | null
          recorded_at?: string
          recorded_by?: string
          recorded_date?: string
          second_course?: Database["public"]["Enums"]["meal_status"]
          status?: Database["public"]["Enums"]["meal_status"]
        }
        Relationships: [
          {
            foreignKeyName: "meal_records_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_records_meal_type_id_fkey"
            columns: ["meal_type_id"]
            isOneToOne: false
            referencedRelation: "meal_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_records_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      meal_types: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          school_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          school_id: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          school_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "meal_types_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      menus: {
        Row: {
          dessert: string | null
          first_course: string
          id: string
          salad: string | null
          second_course: string
          side: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          dessert?: string | null
          first_course: string
          id?: string
          salad?: string | null
          second_course: string
          side?: string | null
          type: string
        }
        Update: {
          dessert?: string | null
          first_course?: string
          id?: string
          salad?: string | null
          second_course?: string
          side?: string | null
          type?: string
        }
        Relationships: []
      }
      menus_schools: {
        Row: {
          date: string
          menu_id: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          date?: string
          menu_id: string
          school_id: string
        }
        Update: {
          date?: string
          menu_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "menus_schools_menu_id_fkey"
            columns: ["menu_id"]
            isOneToOne: false
            referencedRelation: "menus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "menus_schools_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      monitors: {
        Row: {
          code: number | null
          created_at: string | null
          first_name: string
          id: string
          last_name: string
          school_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          code?: number | null
          created_at?: string | null
          first_name: string
          id?: string
          last_name: string
          school_id: string
          user_id?: string | null
        }
        Update: {
          code?: number | null
          created_at?: string | null
          first_name?: string
          id?: string
          last_name?: string
          school_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monitors_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      monitors_schools: {
        Row: {
          monitor_id: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          monitor_id: string
          school_id: string
        }
        Update: {
          monitor_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "monitors_schools_monitor_id_fkey"
            columns: ["monitor_id"]
            isOneToOne: false
            referencedRelation: "meal_history"
            referencedColumns: ["monitor_id"]
          },
          {
            foreignKeyName: "monitors_schools_monitor_id_fkey"
            columns: ["monitor_id"]
            isOneToOne: false
            referencedRelation: "monitors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monitors_schools_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      parents_children: {
        Row: {
          child_id: string
          parent_id: string
        }
        ComputedFields: never
        Insert: {
          child_id: string
          parent_id: string
        }
        Update: {
          child_id?: string
          parent_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parents_children_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parents_children_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      school_capabilities: {
        Row: {
          capability: string
          enabled: boolean
          school_id: string
        }
        ComputedFields: never
        Insert: {
          capability: string
          enabled: boolean
          school_id: string
        }
        Update: {
          capability?: string
          enabled?: boolean
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_capabilities_capability_fkey"
            columns: ["capability"]
            isOneToOne: false
            referencedRelation: "capability_catalog"
            referencedColumns: ["capability"]
          },
          {
            foreignKeyName: "school_capabilities_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      school_notices: {
        Row: {
          body: string | null
          created_at: string
          id: string
          school_id: string
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          id?: string
          school_id: string
          status?: string
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          id?: string
          school_id?: string
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_notices_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      school_supervisor_assignments: {
        Row: {
          school_id: string
          supervisor_id: string
        }
        ComputedFields: never
        Insert: {
          school_id: string
          supervisor_id: string
        }
        Update: {
          school_id?: string
          supervisor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_supervisor_assignments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_supervisor_assignments_supervisor_id_fkey"
            columns: ["supervisor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: {
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
        }
        Update: {
          id?: string
          name?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          active: boolean
          created_at: string | null
          full_name: string | null
          id: string
          role: Database["public"]["Enums"]["user_role"]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string | null
          full_name?: string | null
          id?: string
          role: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          active?: boolean
          created_at?: string | null
          full_name?: string | null
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: []
      }
    }
    Views: {
      meal_history: {
        Row: {
          child_first_name: string | null
          child_id: string | null
          child_last_name: string | null
          class_id: string | null
          class_name: string | null
          dessert: Database["public"]["Enums"]["meal_status"] | null
          first_course: Database["public"]["Enums"]["meal_status"] | null
          id: string | null
          meal_date: string | null
          meal_type: string | null
          monitor_first_name: string | null
          monitor_id: string | null
          monitor_last_name: string | null
          rating: Database["public"]["Enums"]["meal_status"] | null
          recorded_at: string | null
          school_id: string | null
          second_course: Database["public"]["Enums"]["meal_status"] | null
          worker_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_records_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_records_recorded_by_fkey"
            columns: ["worker_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      claim_device: {
        Args: { p_code: string; p_device_identifier: string }
        Returns: Json
      }
      create_monitor: {
        Args: {
          p_code?: number
          p_first_name: string
          p_last_name: string
          p_pin: string
          p_school_id: string
        }
        Returns: Json
      }
      current_user_active: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      current_user_can_access_child: {
        Args: { p_child_id: string }
        Returns: boolean
      }
      current_user_can_access_class: {
        Args: { p_class_id: string }
        Returns: boolean
      }
      current_user_can_manage_child_lunch_days: {
        Args: { p_school_id: string }
        Returns: boolean
      }
      current_user_can_manage_daily_attendance: {
        Args: { p_school_id: string }
        Returns: boolean
      }
      current_user_can_manage_school_capabilities: {
        Args: { p_school_id: string }
        Returns: boolean
      }
      current_user_id: { Args: Record<PropertyKey, never>; Returns: string }
      current_user_role: { Args: Record<PropertyKey, never>; Returns: string }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
      generate_device_config_code: {
        Args: { p_device_id: string }
        Returns: string
      }
      get_capability_settings: {
        Args: { p_school_id: string }
        Returns: {
          capability: string
          class_id: string
          enabled: boolean
          override_value: boolean
          school_value: boolean
          source: string
        }[]
      }
      get_device_claims: { Args: { p_device_id: string }; Returns: Json }
      get_device_monitors: {
        Args: { p_device_identifier: string }
        Returns: Json
      }
      get_effective_capabilities: {
        Args: { p_child_id?: string; p_class_id?: string }
        Returns: {
          capability: string
          enabled: boolean
        }[]
      }
      get_monitor_pin_lockout: {
        Args: { p_device_identifier: string; p_monitor_id: string }
        Returns: Json
      }
      get_school_supervisor_assignments: {
        Args: { p_school_id: string }
        Returns: {
          active: boolean
          assigned: boolean
          full_name: string
          supervisor_id: string
        }[]
      }
      record_meal_incident: {
        Args: {
          p_child_id: string
          p_description?: string
          p_meal_type_id: string
          p_monitor_id?: string
          p_notes: string
          p_recorded_at?: string
          p_recorded_date: string
          p_status: Database["public"]["Enums"]["meal_status"]
        }
        Returns: {
          child_id: string
          dessert: Database["public"]["Enums"]["meal_status"]
          first_course: Database["public"]["Enums"]["meal_status"]
          id: string
          meal_type_id: string
          notes: string | null
          recorded_at: string
          recorded_by: string
          recorded_date: string
          second_course: Database["public"]["Enums"]["meal_status"]
          status: Database["public"]["Enums"]["meal_status"]
        }
        SetofOptions: {
          from: "*"
          to: "meal_records"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reset_class_capability: {
        Args: { p_capability: string; p_class_id: string }
        Returns: undefined
      }
      save_menu_with_schools: {
        Args: {
          p_date: string
          p_menu: Json
          p_menu_id: string
          p_school_ids: string[]
        }
        Returns: string
      }
      save_special_menus: {
        Args: { p_date: string; p_menus: Json; p_school_ids: string[] }
        Returns: string[]
      }
      set_class_capability: {
        Args: { p_capability: string; p_class_id: string; p_enabled: boolean }
        Returns: undefined
      }
      set_school_capability: {
        Args: { p_capability: string; p_enabled: boolean; p_school_id: string }
        Returns: undefined
      }
      set_school_supervisor_assignment: {
        Args: {
          p_assigned: boolean
          p_school_id: string
          p_supervisor_id: string
        }
        Returns: undefined
      }
      verify_monitor_pin: {
        Args: {
          p_device_identifier: string
          p_monitor_id: string
          p_pin: string
        }
        Returns: Json
      }
    }
    Enums: {
      contact_method: "email" | "telefono" | "otro"
      family_request_type:
        | "special_menu"
        | "dieta"
        | "fuera_de_hora"
        | "ausencia"
      meal_status: "todo" | "casi_todo" | "casi_nada" | "nada"
      user_role: "admin" | "monitor" | "parent"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      contact_method: ["email", "telefono", "otro"],
      family_request_type: [
        "special_menu",
        "dieta",
        "fuera_de_hora",
        "ausencia",
      ],
      meal_status: ["todo", "casi_todo", "casi_nada", "nada"],
      user_role: ["admin", "monitor", "parent"],
    },
  },
} as const
