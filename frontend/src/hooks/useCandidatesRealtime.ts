import { useEffect, useCallback } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import type { Candidate } from "../types/candidate";

export function useCandidatesRealtime(
  onInsert: (c: Candidate) => void,
  onUpdate: (c: Candidate) => void,
  onDelete: (id: string) => void
) {
  const handleChanges = useCallback(
    (payload: { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> }) => {
      if (payload.eventType === "INSERT" && payload.new) {
        onInsert(payload.new as unknown as Candidate);
      }
      if (payload.eventType === "UPDATE" && payload.new) {
        onUpdate(payload.new as unknown as Candidate);
      }
      if (payload.eventType === "DELETE" && payload.old) {
        onDelete((payload.old as { id: string }).id);
      }
    },
    [onInsert, onUpdate, onDelete]
  );

  useEffect(() => {
    const channel: RealtimeChannel = supabase
      .channel("candidates-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "candidates" },
        handleChanges
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [handleChanges]);
}
