import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

interface AddCandidateBody {
  full_name: string;
  applied_position: string;
  resume_url?: string;
  status?: string;
}

function validateBody(body: unknown): body is AddCandidateBody {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.full_name === "string" &&
    b.full_name.trim().length > 0 &&
    typeof b.applied_position === "string" &&
    b.applied_position.trim().length > 0
  );
}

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

    const body = await req.json().catch(() => null);
    if (!validateBody(body)) {
      return new Response(
        JSON.stringify({
          error: "Invalid body: full_name and applied_position are required (non-empty strings)",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const status = (body.status && ["New", "Interviewing", "Hired"].includes(body.status))
      ? body.status
      : "New";

    const { data, error } = await supabase
      .from("candidates")
      .insert({
        user_id: user.id,
        full_name: body.full_name.trim(),
        applied_position: body.applied_position.trim(),
        resume_url: body.resume_url ?? null,
        status,
      })
      .select("id, full_name, applied_position, status, resume_url, created_at")
      .single();

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify(data), {
      status: 201,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(
      JSON.stringify({ error: String(e) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
