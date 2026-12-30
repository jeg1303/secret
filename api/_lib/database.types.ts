// Auto-generated Supabase type definitions for Naanga Naalu Peru
// Regenerate with: npx supabase gen types typescript --project-id YOUR_PROJECT_ID

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id:         string;      // uuid, primary key
          user_id:    string;      // nnp_xxxx unique public ID
          name:       string;
          email:      string;
          password:   string;
          bio:        string;
          avatar:     string;
          is_online:  boolean;
          last_seen:  string;      // ISO timestamp
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['users']['Row'], 'created_at' | 'updated_at'> & {
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['users']['Insert']>;
      };

      friend_requests: {
        Row: {
          id:         string;
          from_id:    string;      // users.id
          to_id:      string;      // users.id
          status:     'pending' | 'accepted' | 'rejected';
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['friend_requests']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['friend_requests']['Insert']>;
      };

      friendships: {
        Row: {
          id:         string;
          user_a:     string;      // users.id  (always user_a < user_b for dedup)
          user_b:     string;      // users.id
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['friendships']['Row'], 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['friendships']['Insert']>;
      };

      conversations: {
        Row: {
          id:              string;
          participant_a:   string;  // users.id  (always a < b for dedup)
          participant_b:   string;  // users.id
          last_message_id: string | null;
          created_at:      string;
          updated_at:      string;
        };
        Insert: Omit<Database['public']['Tables']['conversations']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['conversations']['Insert']>;
      };

      messages: {
        Row: {
          id:              string;
          conversation_id: string;  // conversations.id  OR  groups.id
          conv_type:       'conversation' | 'group';
          sender_id:       string;  // users.id
          content:         string;
          type:            'text' | 'image' | 'file';
          file_url:        string;
          file_name:       string;
          reply_to_id:     string | null;
          reactions:       Json;    // { emoji: string; user_id: string }[]
          status:          'sent' | 'delivered' | 'seen';
          edited:          boolean;
          deleted:         boolean;
          created_at:      string;
          updated_at:      string;
        };
        Insert: Omit<Database['public']['Tables']['messages']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['messages']['Insert']>;
      };

      groups: {
        Row: {
          id:              string;
          name:            string;
          avatar:          string;
          description:     string;
          created_by:      string;  // users.id
          last_message_id: string | null;
          created_at:      string;
          updated_at:      string;
        };
        Insert: Omit<Database['public']['Tables']['groups']['Row'], 'id' | 'created_at' | 'updated_at'> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['groups']['Insert']>;
      };

      group_members: {
        Row: {
          id:         string;
          group_id:   string;      // groups.id
          user_id:    string;      // users.id
          role:       'admin' | 'member';
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['group_members']['Row'], 'id' | 'created_at'> & {
          id?: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['group_members']['Insert']>;
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}

// Convenience row aliases
export type UserRow            = Database['public']['Tables']['users']['Row'];
export type FriendRequestRow   = Database['public']['Tables']['friend_requests']['Row'];
export type FriendshipRow      = Database['public']['Tables']['friendships']['Row'];
export type ConversationRow    = Database['public']['Tables']['conversations']['Row'];
export type MessageRow         = Database['public']['Tables']['messages']['Row'];
export type GroupRow           = Database['public']['Tables']['groups']['Row'];
export type GroupMemberRow     = Database['public']['Tables']['group_members']['Row'];
