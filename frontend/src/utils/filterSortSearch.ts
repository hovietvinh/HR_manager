import type { Candidate } from "../types/candidate";
import type { Filters, SortField, SortOrder } from "../types/candidate";

function normalize(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function keywordScore(keyword: string, text: string): number {
  if (!keyword.trim()) return 1;
  const k = normalize(keyword);
  const t = normalize(text);
  if (!t) return 0;
  const tokens = k.split(" ").filter(Boolean);
  if (tokens.length === 0) return 1;
  let matches = 0;
  for (const token of tokens) {
    if (t.includes(token)) matches++;
  }
  return matches / tokens.length;
}

function combinedRelevanceScore(c: Candidate, filters: Filters): number {
  let score = 1;
  if (filters.full_name) {
    score *= 0.4 + 0.6 * keywordScore(filters.full_name, c.full_name);
  }
  if (filters.applied_position) {
    score *= 0.4 + 0.6 * keywordScore(filters.applied_position, c.applied_position);
  }
  return score;
}

export function filterSortCandidates(
  candidates: Candidate[],
  filters: Filters,
  sortField: SortField,
  sortOrder: SortOrder,
  sortByRelevance: boolean
): Candidate[] {
  let list = [...candidates];

  if (filters.full_name.trim()) {
    const k = normalize(filters.full_name);
    list = list.filter((c) => {
      const name = normalize(c.full_name);
      const pos = normalize(c.applied_position);
      return name.includes(k) || pos.includes(k) || k.split(" ").every((t) => name.includes(t) || pos.includes(t));
    });
  }
  if (filters.applied_position.trim()) {
    const k = normalize(filters.applied_position);
    list = list.filter((c) => normalize(c.applied_position).includes(k) || keywordScore(filters.applied_position, c.applied_position) > 0);
  }
  if (filters.status) {
    list = list.filter((c) => c.status === filters.status);
  }
  if (filters.date_from) {
    const from = new Date(filters.date_from).getTime();
    list = list.filter((c) => new Date(c.created_at).getTime() >= from);
  }
  if (filters.date_to) {
    const to = new Date(filters.date_to);
    to.setHours(23, 59, 59, 999);
    const toTime = to.getTime();
    list = list.filter((c) => new Date(c.created_at).getTime() <= toTime);
  }

  if (sortByRelevance && (filters.full_name.trim() || filters.applied_position.trim())) {
    list.sort((a, b) => {
      const sa = combinedRelevanceScore(a, filters);
      const sb = combinedRelevanceScore(b, filters);
      return sortOrder === "desc" ? sb - sa : sa - sb;
    });
  } else {
    list.sort((a, b) => {
      let aVal: string | number = (a as Record<string, unknown>)[sortField] as string | number;
      let bVal: string | number = (b as Record<string, unknown>)[sortField] as string | number;
      if (sortField === "created_at") {
        aVal = new Date(aVal as string).getTime();
        bVal = new Date(bVal as string).getTime();
      }
      if (aVal < bVal) return sortOrder === "asc" ? -1 : 1;
      if (aVal > bVal) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }

  return list;
}
