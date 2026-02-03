import type { Candidate } from "../types/candidate";

export interface CursorPageResult {
  page: Candidate[];
  nextCursor: string | null;
  hasMore: boolean;
}

const PAGE_SIZE = 10;

export function encodeCursor(c: Candidate): string {
  return `${c.created_at}::${c.id}`;
}

export function decodeCursor(cursor: string): { created_at: string; id: string } {
  const [created_at, id] = cursor.split("::");
  return { created_at: created_at ?? "", id: id ?? "" };
}

export function getCursorPage(
  sortedList: Candidate[],
  pageSize: number = PAGE_SIZE,
  cursor: string | null
): CursorPageResult {
  let start = 0;
  if (cursor) {
    const { created_at, id } = decodeCursor(cursor);
    const ct = new Date(created_at).getTime();
    start = sortedList.findIndex(
      (c) =>
        new Date(c.created_at).getTime() < ct ||
        (new Date(c.created_at).getTime() === ct && c.id < id)
    );
    if (start < 0) start = sortedList.length;
    else start = start + 1;
  }

  const page = sortedList.slice(start, start + pageSize);
  const nextCursor =
    start + pageSize < sortedList.length && page.length > 0
      ? encodeCursor(page[page.length - 1])
      : null;

  return {
    page,
    nextCursor,
    hasMore: nextCursor !== null,
  };
}

export { PAGE_SIZE };
