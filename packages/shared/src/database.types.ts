// Gerado a partir do schema do Supabase (projeto WebAgent). Não editar à mão:
// regenere com `pnpm db:types` após cada migration.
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
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          metadata: NonNullable<Json>
          system_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: never
          metadata?: NonNullable<Json>
          system_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          metadata?: NonNullable<Json>
          system_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      business_hours: {
        Row: {
          break_end: string | null
          break_start: string | null
          closes_at: string
          enabled: boolean
          id: string
          opens_at: string
          system_id: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          break_end?: string | null
          break_start?: string | null
          closes_at?: string
          enabled?: boolean
          id?: string
          opens_at?: string
          system_id: string
          weekday: number
        }
        Update: {
          break_end?: string | null
          break_start?: string | null
          closes_at?: string
          enabled?: boolean
          id?: string
          opens_at?: string
          system_id?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "business_hours_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_dispatch: {
        Row: {
          current_campaign_id: string | null
          next_at: string | null
          note: string | null
          system_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          current_campaign_id?: string | null
          next_at?: string | null
          note?: string | null
          system_id: string
          updated_at?: string
        }
        Update: {
          current_campaign_id?: string | null
          next_at?: string | null
          note?: string | null
          system_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_dispatch_current_campaign_id_fkey"
            columns: ["current_campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_dispatch_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: true
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      campaign_recipients: {
        Row: {
          auto_replies: number
          bot_break_at: string | null
          bot_break_message_id: string | null
          campaign_id: string
          company_key: string | null
          contact_id: string
          error: string | null
          followups: NonNullable<Json>
          funnel: string[]
          id: string
          last_sent_at: string | null
          lead_name: string | null
          message: string | null
          message_id: string | null
          next_at: string | null
          replied_at: string | null
          row_data: NonNullable<Json>
          send_after: string | null
          sent_at: string | null
          stage: string | null
          status: Database["public"]["Enums"]["recipient_status"]
          step: number
          system_id: string
        }
        ComputedFields: never
        Insert: {
          auto_replies?: number
          bot_break_at?: string | null
          bot_break_message_id?: string | null
          campaign_id: string
          company_key?: never
          contact_id: string
          error?: string | null
          followups?: NonNullable<Json>
          funnel?: string[]
          id?: string
          last_sent_at?: string | null
          lead_name?: string | null
          message?: string | null
          message_id?: string | null
          next_at?: string | null
          replied_at?: string | null
          row_data?: NonNullable<Json>
          send_after?: string | null
          sent_at?: string | null
          stage?: string | null
          status?: Database["public"]["Enums"]["recipient_status"]
          step?: number
          system_id: string
        }
        Update: {
          auto_replies?: number
          bot_break_at?: string | null
          bot_break_message_id?: string | null
          campaign_id?: string
          company_key?: never
          contact_id?: string
          error?: string | null
          followups?: NonNullable<Json>
          funnel?: string[]
          id?: string
          last_sent_at?: string | null
          lead_name?: string | null
          message?: string | null
          message_id?: string | null
          next_at?: string | null
          replied_at?: string | null
          row_data?: NonNullable<Json>
          send_after?: string | null
          sent_at?: string | null
          stage?: string | null
          status?: Database["public"]["Enums"]["recipient_status"]
          step?: number
          system_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "campaign_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campaign_recipients_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      campaigns: {
        Row: {
          append_optout: boolean
          audience_tags: string[]
          batch_count: number
          batch_pause_max_s: number
          batch_pause_min_s: number
          batch_size: number | null
          created_at: string
          created_by: string | null
          daily_limit: number | null
          failed: number
          finished_at: string | null
          followups_enabled: boolean
          id: string
          kind: string
          mapping: NonNullable<Json>
          max_interval_s: number
          message: string
          min_interval_s: number
          name: string
          on_overflow: string
          opted_out: number
          replied: number
          respect_day: boolean
          scheduled_at: string | null
          sent: number
          skipped: number
          source_name: string | null
          source_url: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["campaign_status"]
          system_id: string
          total: number
          typing: boolean
          updated_at: string
          window_enabled: boolean
          window_end: string
          window_start: string
          with_menu: boolean
        }
        ComputedFields: never
        Insert: {
          append_optout?: boolean
          audience_tags?: string[]
          batch_count?: number
          batch_pause_max_s?: number
          batch_pause_min_s?: number
          batch_size?: number | null
          created_at?: string
          created_by?: string | null
          daily_limit?: number | null
          failed?: number
          finished_at?: string | null
          followups_enabled?: boolean
          id?: string
          kind?: string
          mapping?: NonNullable<Json>
          max_interval_s?: number
          message: string
          min_interval_s?: number
          name: string
          on_overflow?: string
          opted_out?: number
          replied?: number
          respect_day?: boolean
          scheduled_at?: string | null
          sent?: number
          skipped?: number
          source_name?: string | null
          source_url?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["campaign_status"]
          system_id: string
          total?: number
          typing?: boolean
          updated_at?: string
          window_enabled?: boolean
          window_end?: string
          window_start?: string
          with_menu?: boolean
        }
        Update: {
          append_optout?: boolean
          audience_tags?: string[]
          batch_count?: number
          batch_pause_max_s?: number
          batch_pause_min_s?: number
          batch_size?: number | null
          created_at?: string
          created_by?: string | null
          daily_limit?: number | null
          failed?: number
          finished_at?: string | null
          followups_enabled?: boolean
          id?: string
          kind?: string
          mapping?: NonNullable<Json>
          max_interval_s?: number
          message?: string
          min_interval_s?: number
          name?: string
          on_overflow?: string
          opted_out?: number
          replied?: number
          respect_day?: boolean
          scheduled_at?: string | null
          sent?: number
          skipped?: number
          source_name?: string | null
          source_url?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["campaign_status"]
          system_id?: string
          total?: number
          typing?: boolean
          updated_at?: string
          window_enabled?: boolean
          window_end?: string
          window_start?: string
          with_menu?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "campaigns_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      channel_secrets: {
        Row: {
          channel_id: string
          data: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          data?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          channel_id?: string
          data?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channel_secrets_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: true
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
        ]
      }
      channels: {
        Row: {
          connected_at: string | null
          created_at: string
          id: string
          instance_name: string
          last_status_at: string | null
          name: string
          phone: string | null
          profile_name: string | null
          profile_picture_url: string | null
          provider: string
          status: Database["public"]["Enums"]["channel_status"]
          system_id: string
          type: Database["public"]["Enums"]["channel_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          connected_at?: string | null
          created_at?: string
          id?: string
          instance_name: string
          last_status_at?: string | null
          name: string
          phone?: string | null
          profile_name?: string | null
          profile_picture_url?: string | null
          provider?: string
          status?: Database["public"]["Enums"]["channel_status"]
          system_id: string
          type?: Database["public"]["Enums"]["channel_type"]
          updated_at?: string
        }
        Update: {
          connected_at?: string | null
          created_at?: string
          id?: string
          instance_name?: string
          last_status_at?: string | null
          name?: string
          phone?: string | null
          profile_name?: string | null
          profile_picture_url?: string | null
          provider?: string
          status?: Database["public"]["Enums"]["channel_status"]
          system_id?: string
          type?: Database["public"]["Enums"]["channel_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channels_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_events: {
        Row: {
          actor_id: string | null
          contact_id: string
          created_at: string
          evidence: string | null
          id: string
          source: string
          status: Database["public"]["Enums"]["consent_status"]
          system_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          contact_id: string
          created_at?: string
          evidence?: string | null
          id?: string
          source: string
          status: Database["public"]["Enums"]["consent_status"]
          system_id: string
        }
        Update: {
          actor_id?: string | null
          contact_id?: string
          created_at?: string
          evidence?: string | null
          id?: string
          source?: string
          status?: Database["public"]["Enums"]["consent_status"]
          system_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consent_events_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consent_events_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      contacts: {
        Row: {
          avatar_url: string | null
          consent_status: Database["public"]["Enums"]["consent_status"]
          consent_updated_at: string | null
          created_at: string
          email: string | null
          id: string
          last_inbound_at: string | null
          name: string | null
          notes: string | null
          phone: string
          push_name: string | null
          system_id: string
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          consent_status?: Database["public"]["Enums"]["consent_status"]
          consent_updated_at?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_inbound_at?: string | null
          name?: string | null
          notes?: string | null
          phone: string
          push_name?: string | null
          system_id: string
          tags?: string[]
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          consent_status?: Database["public"]["Enums"]["consent_status"]
          consent_updated_at?: string | null
          created_at?: string
          email?: string | null
          id?: string
          last_inbound_at?: string | null
          name?: string | null
          notes?: string | null
          phone?: string
          push_name?: string | null
          system_id?: string
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contacts_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          assignee_id: string | null
          bot_state: Json | null
          channel_id: string
          contact_id: string
          created_at: string
          csat_answered_at: string | null
          csat_requested_at: string | null
          csat_score: number | null
          discard_reason: string | null
          discarded_at: string | null
          discarded_by: string | null
          first_response_at: string | null
          id: string
          last_message_at: string
          last_message_preview: string | null
          opened_outside_hours: boolean
          origin: string
          protocol: string
          resolved_at: string | null
          status: Database["public"]["Enums"]["conversation_status"]
          system_id: string
          unread_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          bot_state?: Json | null
          channel_id: string
          contact_id: string
          created_at?: string
          csat_answered_at?: string | null
          csat_requested_at?: string | null
          csat_score?: number | null
          discard_reason?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          first_response_at?: string | null
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          opened_outside_hours?: boolean
          origin?: string
          protocol: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["conversation_status"]
          system_id: string
          unread_count?: number
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          bot_state?: Json | null
          channel_id?: string
          contact_id?: string
          created_at?: string
          csat_answered_at?: string | null
          csat_requested_at?: string | null
          csat_score?: number | null
          discard_reason?: string | null
          discarded_at?: string | null
          discarded_by?: string | null
          first_response_at?: string | null
          id?: string
          last_message_at?: string
          last_message_preview?: string | null
          opened_outside_hours?: boolean
          origin?: string
          protocol?: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["conversation_status"]
          system_id?: string
          unread_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      cookie_consents: {
        Row: {
          analytics: boolean
          anon_id: string | null
          created_at: string
          id: string
          necessary: boolean
          preferences: boolean
          user_agent: string | null
          user_id: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          analytics?: boolean
          anon_id?: string | null
          created_at?: string
          id?: string
          necessary?: boolean
          preferences?: boolean
          user_agent?: string | null
          user_id?: string | null
          version: string
        }
        Update: {
          analytics?: boolean
          anon_id?: string | null
          created_at?: string
          id?: string
          necessary?: boolean
          preferences?: boolean
          user_agent?: string | null
          user_id?: string | null
          version?: string
        }
        Relationships: []
      }
      data_requests: {
        Row: {
          contact_id: string | null
          created_at: string
          created_by: string | null
          due_at: string
          id: string
          notes: string | null
          requester_contact: string
          requester_name: string
          resolved_at: string | null
          status: Database["public"]["Enums"]["data_request_status"]
          system_id: string
          type: Database["public"]["Enums"]["data_request_type"]
        }
        ComputedFields: never
        Insert: {
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string
          id?: string
          notes?: string | null
          requester_contact: string
          requester_name: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["data_request_status"]
          system_id: string
          type: Database["public"]["Enums"]["data_request_type"]
        }
        Update: {
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          due_at?: string
          id?: string
          notes?: string | null
          requester_contact?: string
          requester_name?: string
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["data_request_status"]
          system_id?: string
          type?: Database["public"]["Enums"]["data_request_type"]
        }
        Relationships: [
          {
            foreignKeyName: "data_requests_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "data_requests_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      holidays: {
        Row: {
          created_at: string
          date: string
          id: string
          name: string
          system_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          id?: string
          name: string
          system_id?: string | null
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          name?: string
          system_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "holidays_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string | null
          conversation_id: string
          created_at: string
          direction: Database["public"]["Enums"]["message_direction"]
          error: string | null
          external_id: string | null
          id: string
          is_internal: boolean
          media_mime: string | null
          media_path: string | null
          sender_id: string | null
          sender_type: Database["public"]["Enums"]["sender_type"]
          status: Database["public"]["Enums"]["message_status"]
          system_id: string
          type: Database["public"]["Enums"]["message_type"]
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          conversation_id: string
          created_at?: string
          direction: Database["public"]["Enums"]["message_direction"]
          error?: string | null
          external_id?: string | null
          id?: string
          is_internal?: boolean
          media_mime?: string | null
          media_path?: string | null
          sender_id?: string | null
          sender_type: Database["public"]["Enums"]["sender_type"]
          status?: Database["public"]["Enums"]["message_status"]
          system_id: string
          type?: Database["public"]["Enums"]["message_type"]
        }
        Update: {
          body?: string | null
          conversation_id?: string
          created_at?: string
          direction?: Database["public"]["Enums"]["message_direction"]
          error?: string | null
          external_id?: string | null
          id?: string
          is_internal?: boolean
          media_mime?: string | null
          media_path?: string | null
          sender_id?: string | null
          sender_type?: Database["public"]["Enums"]["sender_type"]
          status?: Database["public"]["Enums"]["message_status"]
          system_id?: string
          type?: Database["public"]["Enums"]["message_type"]
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      oncall_alerts: {
        Row: {
          analyst_id: string | null
          analyst_name: string
          body: string
          conversation_id: string | null
          created_at: string
          error: string | null
          id: string
          phone: string
          reason: string
          sent_at: string | null
          status: string
          system_id: string
        }
        ComputedFields: never
        Insert: {
          analyst_id?: string | null
          analyst_name: string
          body: string
          conversation_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          phone: string
          reason: string
          sent_at?: string | null
          status?: string
          system_id: string
        }
        Update: {
          analyst_id?: string | null
          analyst_name?: string
          body?: string
          conversation_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          phone?: string
          reason?: string
          sent_at?: string | null
          status?: string
          system_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "oncall_alerts_analyst_id_fkey"
            columns: ["analyst_id"]
            isOneToOne: false
            referencedRelation: "oncall_analysts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oncall_alerts_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "oncall_alerts_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      oncall_analysts: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          phone: string
          position: number
          system_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          phone: string
          position?: number
          system_id: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          phone?: string
          position?: number
          system_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "oncall_analysts_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      post_targets: {
        Row: {
          account_id: string
          error: string | null
          external_id: string | null
          id: string
          permalink: string | null
          post_id: string
          published_at: string | null
          status: Database["public"]["Enums"]["post_target_status"]
          system_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          error?: string | null
          external_id?: string | null
          id?: string
          permalink?: string | null
          post_id: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["post_target_status"]
          system_id: string
        }
        Update: {
          account_id?: string
          error?: string | null
          external_id?: string | null
          id?: string
          permalink?: string | null
          post_id?: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["post_target_status"]
          system_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_targets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_targets_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_targets_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      posting_slots: {
        Row: {
          system_id: string
          times: string[]
          updated_at: string
          updated_by: string | null
          weekdays: number[]
        }
        ComputedFields: never
        Insert: {
          system_id: string
          times?: string[]
          updated_at?: string
          updated_by?: string | null
          weekdays?: number[]
        }
        Update: {
          system_id?: string
          times?: string[]
          updated_at?: string
          updated_by?: string | null
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "posting_slots_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: true
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          caption: string
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          error: string | null
          hashtags: string[]
          id: string
          media: NonNullable<Json>
          programmed_at: string | null
          programmed_by: string | null
          published_at: string | null
          scheduled_at: string | null
          status: Database["public"]["Enums"]["post_status"]
          system_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caption?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          hashtags?: string[]
          id?: string
          media?: NonNullable<Json>
          programmed_at?: string | null
          programmed_by?: string | null
          published_at?: string | null
          scheduled_at?: string | null
          status?: Database["public"]["Enums"]["post_status"]
          system_id: string
          updated_at?: string
        }
        Update: {
          caption?: string
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          hashtags?: string[]
          id?: string
          media?: NonNullable<Json>
          programmed_at?: string | null
          programmed_by?: string | null
          published_at?: string | null
          scheduled_at?: string | null
          status?: Database["public"]["Enums"]["post_status"]
          system_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "posts_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string
          id: string
          is_platform_admin: boolean
          theme: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id: string
          is_platform_admin?: boolean
          theme?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string
          id?: string
          is_platform_admin?: boolean
          theme?: string
          updated_at?: string
        }
        Relationships: []
      }
      protocol_counters: {
        Row: {
          day: string
          last_value: number
          system_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          last_value?: number
          system_id: string
        }
        Update: {
          day?: string
          last_value?: number
          system_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "protocol_counters_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device: string
          endpoint: string
          failures: number
          id: string
          last_success_at: string | null
          p256dh: string
          scope: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          device?: string
          endpoint: string
          failures?: number
          id?: string
          last_success_at?: string | null
          p256dh: string
          scope?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          device?: string
          endpoint?: string
          failures?: number
          id?: string
          last_success_at?: string | null
          p256dh?: string
          scope?: string
          user_id?: string
        }
        Relationships: []
      }
      quick_replies: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          shortcut: string
          system_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          shortcut: string
          system_id: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          shortcut?: string
          system_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_replies_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      social_account_secrets: {
        Row: {
          access_token: string
          account_id: string
          extra: NonNullable<Json>
          refresh_expires_at: string | null
          refresh_token: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          account_id: string
          extra?: NonNullable<Json>
          refresh_expires_at?: string | null
          refresh_token?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string
          account_id?: string
          extra?: NonNullable<Json>
          refresh_expires_at?: string | null
          refresh_token?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_account_secrets_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: true
            referencedRelation: "social_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      social_accounts: {
        Row: {
          avatar_url: string | null
          connected_by: string | null
          created_at: string
          external_id: string
          id: string
          name: string
          provider: Database["public"]["Enums"]["social_provider"]
          status: string
          status_detail: string | null
          system_id: string
          token_expires_at: string | null
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          connected_by?: string | null
          created_at?: string
          external_id: string
          id?: string
          name: string
          provider: Database["public"]["Enums"]["social_provider"]
          status?: string
          status_detail?: string | null
          system_id: string
          token_expires_at?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          connected_by?: string | null
          created_at?: string
          external_id?: string
          id?: string
          name?: string
          provider?: Database["public"]["Enums"]["social_provider"]
          status?: string
          status_detail?: string | null
          system_id?: string
          token_expires_at?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_accounts_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      system_heartbeats: {
        Row: {
          created_at: string
          id: number
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          source?: string
        }
        Update: {
          created_at?: string
          id?: never
          source?: string
        }
        Relationships: []
      }
      system_members: {
        Row: {
          created_at: string
          role: Database["public"]["Enums"]["system_role"]
          system_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role?: Database["public"]["Enums"]["system_role"]
          system_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: Database["public"]["Enums"]["system_role"]
          system_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "system_members_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          away_enabled: boolean
          away_message: string
          bot_breaker: NonNullable<Json>
          closing_enabled: boolean
          closing_message: string
          csat_enabled: boolean
          csat_message: string
          lead_menu: NonNullable<Json>
          oncall_enabled: boolean
          oncall_last_id: string | null
          opt_out_message: string
          retention_days: number
          system_id: string
          updated_at: string
          welcome_cooldown_minutes: number
          welcome_enabled: boolean
          welcome_message: string
        }
        ComputedFields: never
        Insert: {
          away_enabled?: boolean
          away_message?: string
          bot_breaker?: NonNullable<Json>
          closing_enabled?: boolean
          closing_message?: string
          csat_enabled?: boolean
          csat_message?: string
          lead_menu?: NonNullable<Json>
          oncall_enabled?: boolean
          oncall_last_id?: string | null
          opt_out_message?: string
          retention_days?: number
          system_id: string
          updated_at?: string
          welcome_cooldown_minutes?: number
          welcome_enabled?: boolean
          welcome_message?: string
        }
        Update: {
          away_enabled?: boolean
          away_message?: string
          bot_breaker?: NonNullable<Json>
          closing_enabled?: boolean
          closing_message?: string
          csat_enabled?: boolean
          csat_message?: string
          lead_menu?: NonNullable<Json>
          oncall_enabled?: boolean
          oncall_last_id?: string | null
          opt_out_message?: string
          retention_days?: number
          system_id?: string
          updated_at?: string
          welcome_cooldown_minutes?: number
          welcome_enabled?: boolean
          welcome_message?: string
        }
        Relationships: [
          {
            foreignKeyName: "system_settings_oncall_last_id_fkey"
            columns: ["oncall_last_id"]
            isOneToOne: false
            referencedRelation: "oncall_analysts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "system_settings_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: true
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      systems: {
        Row: {
          color: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          protocol_prefix: string
          slug: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          protocol_prefix: string
          slug: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          color?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          protocol_prefix?: string
          slug?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      campaign_skip_contacted: {
        Args: { p_campaign: string }
        Returns: { reason: string; total: number }[]
      }
      claim_push_subscription: {
        Args: {
          p_auth: string
          p_device: string
          p_endpoint: string
          p_p256dh: string
          p_scope?: string
        }
        Returns: string
      }
      company_key: { Args: { p_name: string }; Returns: string }
      push_subscription_failed: { Args: { p_id: string }; Returns: undefined }
      entity_history: {
        Args: { p_entity: string; p_entity_id: string; p_system: string }
        Returns: {
          action: string
          actor_id: string | null
          actor_name: string
          created_at: string
          id: number
          metadata: Json
        }[]
      }
      lead_contact_conflict: {
        Args: { p_recipient: string }
        Returns: string
      }
      log_audit: {
        Args: {
          p_action: string
          p_entity: string
          p_entity_id: string
          p_metadata?: Json
          p_system: string
        }
        Returns: undefined
      }
      next_protocol: { Args: { p_system: string }; Returns: string }
      people_names: {
        Args: { p_ids: string[]; p_system: string }
        Returns: { id: string; name: string }[]
      }
      oncall_next: {
        Args: { p_system: string }
        Returns: {
          active: boolean
          created_at: string
          id: string
          name: string
          phone: string
          position: number
          system_id: string
          user_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "oncall_analysts"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      panel_context: { Args: { p_active?: string | null }; Returns: Json }
      set_post_stage: { Args: { p_post: string; p_stage: string }; Returns: undefined }
    }
    Enums: {
      campaign_status:
        | "draft"
        | "scheduled"
        | "running"
        | "paused"
        | "completed"
        | "canceled"
      channel_status: "disconnected" | "connecting" | "connected" | "error"
      channel_type: "whatsapp" | "instagram" | "facebook" | "tiktok"
      consent_status: "unknown" | "opt_in" | "opt_out"
      conversation_status: "bot" | "queued" | "open" | "pending" | "resolved"
      data_request_status: "open" | "in_progress" | "done" | "rejected"
      data_request_type:
        | "access"
        | "correction"
        | "deletion"
        | "portability"
        | "revocation"
      message_direction: "in" | "out"
      message_status:
        | "queued"
        | "sent"
        | "delivered"
        | "read"
        | "failed"
        | "received"
      message_type:
        | "text"
        | "image"
        | "audio"
        | "video"
        | "document"
        | "sticker"
        | "location"
        | "contact"
        | "other"
      post_status:
        | "draft"
        | "scheduled"
        | "publishing"
        | "published"
        | "partial"
        | "failed"
        | "canceled"
      post_target_status: "pending" | "publishing" | "published" | "failed"
      recipient_status: "pending" | "sent" | "failed" | "skipped"
      sender_type: "contact" | "agent" | "bot" | "system"
      social_provider: "instagram" | "facebook" | "tiktok"
      system_role: "admin" | "supervisor" | "agent"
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
      campaign_status: [
        "draft",
        "scheduled",
        "running",
        "paused",
        "completed",
        "canceled",
      ],
      channel_status: ["disconnected", "connecting", "connected", "error"],
      channel_type: ["whatsapp", "instagram", "facebook", "tiktok"],
      consent_status: ["unknown", "opt_in", "opt_out"],
      conversation_status: ["bot", "queued", "open", "pending", "resolved"],
      data_request_status: ["open", "in_progress", "done", "rejected"],
      data_request_type: [
        "access",
        "correction",
        "deletion",
        "portability",
        "revocation",
      ],
      message_direction: ["in", "out"],
      message_status: [
        "queued",
        "sent",
        "delivered",
        "read",
        "failed",
        "received",
      ],
      message_type: [
        "text",
        "image",
        "audio",
        "video",
        "document",
        "sticker",
        "location",
        "contact",
        "other",
      ],
      post_status: [
        "draft",
        "scheduled",
        "publishing",
        "published",
        "partial",
        "failed",
        "canceled",
      ],
      post_target_status: ["pending", "publishing", "published", "failed"],
      recipient_status: ["pending", "sent", "failed", "skipped"],
      sender_type: ["contact", "agent", "bot", "system"],
      social_provider: ["instagram", "facebook", "tiktok"],
      system_role: ["admin", "supervisor", "agent"],
    },
  },
} as const
