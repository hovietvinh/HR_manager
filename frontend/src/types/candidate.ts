import type { CandidateRow } from "./database";

export type Candidate = CandidateRow;
export type CandidateStatus = Candidate["status"];

export const STATUS_OPTIONS: CandidateStatus[] = [
  "New",
  "Interviewing",
  "Hired",
];

export interface AddCandidateInput {
  full_name: string;
  applied_position: string;
  resume_url?: string;
  status?: CandidateStatus;
}

export interface Filters {
  full_name: string;
  applied_position: string;
  status: string;
  date_from: string;
  date_to: string;
}

export type SortField = "full_name" | "applied_position" | "status" | "created_at";
export type SortOrder = "asc" | "desc";
