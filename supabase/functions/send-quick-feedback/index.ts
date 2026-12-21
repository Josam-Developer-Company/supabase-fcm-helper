import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  formatQuickFeedback,
  sendTelegramNotification,
} from "https://esm.sh/gh/Josam-Developer-Company/supabase-fcm-helper/telegram_notifications.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return json(405, { error: "Method not allowed" });
  }

  const jwt = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)
    ?.[1];
  if (!jwt) return json(401, { error: "Unauthorized" });

  const requestId = crypto.randomUUID();
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const apiKey = Deno.env.get("API_PUBLISHABLE_KEY");
    if (!url || !apiKey) throw new Error("Missing Supabase configuration");

    const client = createClient(url, apiKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error } = await client.auth.getUser(jwt);
    if (error || !user) return json(401, { error: "Unauthorized" });

    const body = await request.json().catch(() => null);
    const message = typeof body?.message === "string"
      ? body.message.trim()
      : "";
    if (!message || message.length > 3500) {
      return json(400, { error: "Invalid feedback message" });
    }

    await sendTelegramNotification(formatQuickFeedback({
      message,
      platform: typeof body.platform === "string" ? body.platform : undefined,
      version: typeof body.version === "string" ? body.version : undefined,
    }));
    return json(200, { sent: true });
  } catch {
    console.warn("Quick feedback delivery failed", requestId);
    return json(503, { error: "Feedback delivery unavailable" });
  }
});
