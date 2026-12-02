export const ITEM_CATEGORIES = ["work", "personal", "health", "finance", "home", "study", "other"] as const;
export const ITEM_KINDS = ["task", "reminder", "note", "idea"] as const;

const digits = (value: string) => value.replace(/[۰-۹٠-٩]/g, (char) => {
  const fa = "۰۱۲۳۴۵۶۷۸۹".indexOf(char);
  return String(fa >= 0 ? fa : "٠١٢٣٤٥٦٧٨٩".indexOf(char));
});

const hasExactTime = (value: string) => {
  const text = digits(value);
  return /(?:ساعت\s*)?\b(?:[01]?\d|2[0-3]):[0-5]\d\b/.test(text)
    || /ساعت\s*(?:[01]?\d|2[0-3])(?:\s*(?:صبح|ظهر|عصر|شب))?/.test(text)
    || /ساعت\s*(?:یک|یه|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|یازده|دوازده)(?:\s+و\s+(?:نیم|ربع))?/.test(text)
    || /\b(?:[01]?\d|2[0-3])\s*(?:صبح|ظهر|عصر|شب)/.test(text);
};

const hasDate = (value: string) => /امروز|امشب|فردا|شنبه|یکشنبه|دوشنبه|سه.?شنبه|چهارشنبه|پنج.?شنبه|جمعه|روزانه|هر\s*روز|\b\d{4}-\d\d-\d\d\b|\d+\s*(?:فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند)/.test(digits(value));

export const isIntroLine = (line: string) => /[:：]$/.test(line)
  || /^(?:لطفا|لطفاً)?\s*(?:این کارها|کارهایم|کارام|لیست|فهرست).*(?:مرتب|دسته.?بندی|ثبت|برنامه.?ریزی|بچین|انجام بده)/.test(line);

export const hasExplicitSchedule = (value: string) => hasExactTime(value) && hasDate(value);

export type ItemProposal = {
  source_text: string;
  kind: (typeof ITEM_KINDS)[number];
  category: (typeof ITEM_CATEGORIES)[number];
  content: string;
  due_at?: string;
  priority?: number;
  recurrence?: "daily" | "weekly" | "monthly";
};

/** Validate the model's plan before showing it for user confirmation. */
export function prepareItemPlan(input: unknown, userMessage: string): Omit<ItemProposal, "source_text">[] {
  if (!Array.isArray(input) || !input.length || input.length > 20) throw new Error("plan_requires_1_to_20_items");
  const lines = userMessage.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 3 && input.length === 1) throw new Error("split_each_task_into_a_separate_item");
  const taskLines = lines.filter((line, index) => !(index === 0 && isIntroLine(line)));
  if (taskLines.length >= 3) {
    const sources = input.map((raw) => typeof raw?.source_text === "string" ? raw.source_text.trim() : "");
    if (taskLines.some((line) => !sources.some((source) => source && (line.includes(source) || source.includes(line))))) {
      throw new Error("every_task_line_needs_its_own_item");
    }
  }
  const seen = new Set<string>();
  return input.map((raw) => {
    if (!raw || typeof raw !== "object") throw new Error("invalid_item_plan");
    const item = raw as Record<string, unknown>;
    const source = typeof item.source_text === "string" ? item.source_text.trim() : "";
    const content = typeof item.content === "string" ? item.content.trim() : "";
    if (!source || /[\r\n]/.test(source) || !userMessage.includes(source)) throw new Error("source_text_must_match_one_user_phrase");
    if (!content || content.length > 160 || /[\r\n]/.test(content)) throw new Error("one_short_task_per_item_required");
    if (!ITEM_KINDS.includes(item.kind as ItemProposal["kind"])) throw new Error("invalid_item_kind");
    if (!ITEM_CATEGORIES.includes(item.category as ItemProposal["category"])) throw new Error("invalid_item_category");
    if (item.priority !== undefined && (!Number.isInteger(item.priority) || (item.priority as number) < 0 || (item.priority as number) > 3)) throw new Error("invalid_item_priority");
    if (item.due_at !== undefined && item.due_at !== null && item.due_at !== "") {
      if (typeof item.due_at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(item.due_at) || !/(Z|[+-]\d\d:\d\d)$/.test(item.due_at) || Number.isNaN(Date.parse(item.due_at))) throw new Error("valid_ISO_due_at_required");
      if (!hasExplicitSchedule(source)) throw new Error("never_guess_missing_date_or_time");
    }
    if (item.recurrence !== undefined && !["daily", "weekly", "monthly"].includes(String(item.recurrence))) throw new Error("invalid_item_recurrence");
    const key = `${source}|${content}`;
    if (seen.has(key)) throw new Error("duplicate_item_plan");
    seen.add(key);
    const dueAt = item.due_at || undefined;
    return {
      kind: item.kind === "reminder" && !dueAt ? "task" : item.kind as ItemProposal["kind"],
      category: item.category as ItemProposal["category"],
      content,
      ...(dueAt ? { due_at: dueAt as string } : {}),
      ...(item.priority !== undefined ? { priority: item.priority as number } : {}),
      ...(item.recurrence ? { recurrence: item.recurrence as ItemProposal["recurrence"] } : {}),
    };
  });
}

