import { createClient } from "@/lib/supabase/client";

export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const SESSION_EXPIRED_MESSAGE = "نشست ورود منقضی شده است. دوباره وارد حساب شو و سپس پیام را بفرست.";

/** Calls a Supabase Edge Function as the signed-in user. */
export async function callFunction<T>(
  name: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  const supabase = createClient();
  const { data: auth, error: authError } = await supabase.auth.getSession();
  if (authError || !auth.session) throw new Error(SESSION_EXPIRED_MESSAGE);
  let accessToken = auth.session.access_token;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await supabase.functions.invoke(name, {
      body,
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!error) return data as T;
    let message = error.message;
    let status: number | undefined;
    try {
      const ctx = (error as { context?: Response }).context;
      status = ctx?.status;
      const parsed = ctx ? await ctx.json() : null;
      if (typeof parsed?.error === "string") message = parsed.error;
      else if (typeof parsed?.message === "string") message = parsed.message;
    } catch {
      /* keep original message */
    }
    if (attempt === 0 && status === 401 && /jwt.*expired|expired.*jwt/i.test(message)) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError || !refreshed.session) throw new Error(SESSION_EXPIRED_MESSAGE);
      accessToken = refreshed.session.access_token;
      continue;
    }
    if (status === 401 && /jwt.*expired|expired.*jwt/i.test(message)) throw new Error(SESSION_EXPIRED_MESSAGE);
    if (/Failed to send a request|FunctionsFetchError/i.test(message)) {
      message = "سرور ایجنت در دسترس نیست. احتمالاً Edge Functionها هنوز deploy نشده‌اند.";
    }
    throw new Error(message);
  }
  throw new Error(SESSION_EXPIRED_MESSAGE);
}

export type PendingAgentAction = { tool: string; input: Record<string, unknown> };
export type AgentReply = {
  reply: string;
  actions: { tool: string; ok: boolean }[];
  pending_actions?: PendingAgentAction[];
};

export const askAgent = (message: string, image?: string, requestId = crypto.randomUUID()) =>
  callFunction<AgentReply>("agent", image ? { message, image, request_id: requestId } : { message, request_id: requestId });

export const resolveAgentActions = (requestId: string, action: "confirm" | "cancel") =>
  callFunction<AgentReply>("agent", { action, request_id: requestId });


