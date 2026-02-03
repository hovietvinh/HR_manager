export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      candidates: {
        Row: {
          id: string;
          user_id: string;
          full_name: string;
          applied_position: string;
          status: "New" | "Interviewing" | "Hired";
          resume_url: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          full_name: string;
          applied_position: string;
          status?: "New" | "Interviewing" | "Hired";
          resume_url?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          full_name?: string;
          applied_position?: string;
          status?: "New" | "Interviewing" | "Hired";
          resume_url?: string | null;
          created_at?: string;
        };
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
  };
}

export type CandidateRow = Database["public"]["Tables"]["candidates"]["Row"];
