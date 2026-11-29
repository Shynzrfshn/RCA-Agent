export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const cloudflareOrigin = "https://throbbing-limit-b2c7.shayanzarfeshan0019.workers.dev";

export function isAllowedOrigin(origin: string | null): origin is string {
  if (!origin) return false;
  const configured = Deno.env.get("APP_ORIGIN");
  return configured === "*" || origin === configured || origin === cloudflareOrigin;
}

function responseWithCors(req: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  const origin = req.headers.get("Origin");
  if (isAllowedOrigin(origin)) headers.set("Access-Control-Allow-Origin", origin);
  else headers.delete("Access-Control-Allow-Origin");
  headers.append("Vary", "Origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function preflight(req: Request): Response | null {
  return req.method === "OPTIONS"
    ? responseWithCors(req, new Response("ok", { headers: corsHeaders }))
    : null;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Wraps a handler with CORS preflight and uniform error responses. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    const pre = preflight(req);
    if (pre) return pre;
    try {
      return responseWithCors(req, await handler(req));
    } catch (err) {
      if (err instanceof HttpError) return responseWithCors(req, json({ error: err.message }, err.status));
      if ((err as Error).name === "LlmError" || /^LLM \d+/.test((err as Error).message)) {
        const status = (err as { status?: number }).status;
        console.error(err);
        return responseWithCors(req, json(
          {
            error:
              status === 429
                ? "سقف استفاده‌ی رایگان مدل پر شده؛ چند دقیقه دیگه دوباره امتحان کن."
                : status === 503
                  ? "سرویس رایگان هوش مصنوعی به‌موقع پاسخ نداد. کمی بعد دوباره امتحان کن."
                  : "مدل هوش مصنوعی در دسترس نیست. کلید یا اسم مدل رو چک کن.",
          },
          502,
        ));
      }
      console.error(err);
      return responseWithCors(req, json({ error: "internal_error" }, 500));
    }
  });
}

export function isCron(req: Request): boolean {
  const secret = Deno.env.get("CRON_SECRET");
  return !!secret && req.headers.get("x-cron-secret") === secret;
}

