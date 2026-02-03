import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: allCandidates, error: fetchError } = await supabase
      .from("candidates")
      .select("id, status, applied_position, created_at")
      .eq("user_id", user.id);

    if (fetchError) {
      return new Response(
        JSON.stringify({ error: fetchError.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const candidates = allCandidates ?? [];
    const total = candidates.length;

    const statusCount: Record<string, number> = {};
    for (const c of candidates) {
      statusCount[c.status] = (statusCount[c.status] ?? 0) + 1;
    }
    const statusRatio: Record<string, number> = {};
    for (const [status, count] of Object.entries(statusCount)) {
      statusRatio[status] = total > 0 ? Math.round((count / total) * 10000) / 100 : 0;
    }

    const positionCount: Record<string, number> = {};
    for (const c of candidates) {
      const pos = c.applied_position || "Unknown";
      positionCount[pos] = (positionCount[pos] ?? 0) + 1;
    }
    const top3Positions = Object.entries(positionCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([position, count]) => ({ position, count }));

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentCandidates = candidates.filter(
      (c) => new Date(c.created_at) >= sevenDaysAgo
    );

    const result = {
      total_candidates: total,
      status_ratio: statusRatio,
      top_3_positions: top3Positions,
      new_in_last_7_days: recentCandidates.length,
      new_in_last_7_days_list: recentCandidates
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 10)
        .map((c) => ({
          id: c.id,
          status: c.status,
          applied_position: c.applied_position,
          created_at: c.created_at,
        })),
    };

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(
      JSON.stringify({ error: String(e) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
