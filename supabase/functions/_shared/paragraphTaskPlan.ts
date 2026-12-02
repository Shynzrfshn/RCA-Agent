import { localDayBounds, localParts } from "./time.ts";
import { prepareItemPlan, type ItemProposal } from "./itemPlan.ts";

const WEEKDAYS: Record<string, number> = {
  "یکشنبه": 0, "دوشنبه": 1, "سه‌شنبه": 2, "سه شنبه": 2, "چهارشنبه": 3,
  "پنجشنبه": 4, "پنج‌شنبه": 4, "جمعه": 5, "شنبه": 6,
};
const ENGLISH_DAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const WORD_HOURS: Record<string, number> = {
  "یک": 1, "یه": 1, "دو": 2, "سه": 3, "چهار": 4, "پنج": 5, "شش": 6,
  "هفت": 7, "هشت": 8, "نه": 9, "ده": 10, "یازده": 11, "دوازده": 12,
};
const DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const action = /دارم|باید|کنم|بدهم|بدم|بزنم|بخرم|بفرستم|بخوانم|بگیرم|برم|بسازم|آماده کنم|اماده کنم|پیگیری کنم|کلاس|امتحان|جلسه|پروژه/;

const normalize = (text: string) => text.replace(/[۰-۹٠-٩]/g, (char) => {
  const fa = DIGITS.indexOf(char);
  return String(fa >= 0 ? fa : ARABIC_DIGITS.indexOf(char));
}).replace(/ي/g, "ی").replace(/ك/g, "ک");

function category(text: string): ItemProposal["category"] {
  if (/دکتر|پزشک|دارو|قرص|درمان|بیمارستان|ورزش/.test(text)) return "health";
  if (/قبض|قسط|پرداخت|بانک|فاکتور|مالیات|بیمه|هزینه/.test(text)) return "finance";
  if (/کلاس|امتحان|مدرسه|دانشگاه|زبان|لسنینگ|درس|مطالعه/.test(text)) return "study";
  if (/خانه|خونه|خرید|نظافت|تعمیر/.test(text)) return "home";
  if (/پروژه|مشتری|جلسه|شرکت|همکار|ایمیل|سایت|صفحه|دفتر|شناس|کارت/.test(text)) return "work";
  return "personal";
}

function explicitTime(source: string): { hour: number; minute: number } | null {
  const text = normalize(source);
  const match = /ساعت\s*(\d{1,2}|یک|یه|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|یازده|دوازده)(?::(\d{2})|\s+و\s+(نیم|ربع))?/.exec(text);
  if (!match) return null;
  let hour = /^\d+$/.test(match[1]) ? Number(match[1]) : WORD_HOURS[match[1]];
  const minute = match[2] ? Number(match[2]) : match[3] === "نیم" ? 30 : match[3] === "ربع" ? 15 : 0;
  const after = text.slice(match.index + match[0].length, match.index + match[0].length + 8);
  const before = text.slice(0, match.index);
  const period = /^(?:\s*)(صبح|ظهر|عصر|شب)/.exec(after)?.[1] ?? [...before.matchAll(/صبح|ظهر|عصر|شب/g)].at(-1)?.[0];
  if (period === "عصر" || period === "شب" || period === "ظهر" && hour < 12) {
    if (hour < 12) hour += 12;
  } else if (period === "صبح" && hour === 12) hour = 0;
  if (!Number.isInteger(hour) || hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function scheduledAt(source: string, tz: string, now: Date): string | undefined {
  const text = normalize(source);
  const dayName = Object.keys(WEEKDAYS).find((day) => text.includes(day));
  const time = explicitTime(source);
  if (!dayName || !time) return undefined;
  const currentDay = ENGLISH_DAYS[localParts(tz, now).weekday];
  if (currentDay === undefined) return undefined;
  let delta = (WEEKDAYS[dayName] - currentDay + 7) % 7;
  if (delta === 0) delta = 7;
  const start = localDayBounds(tz, now).start;
  return new Date(start.getTime() + delta * 86400_000 + (time.hour * 60 + time.minute) * 60_000).toISOString();
}

/** Extract actionable clauses from a Persian paragraph with an explicit request to plan or save them. */
export function paragraphTaskPlan(message: string, tz: string, now = new Date()): Omit<ItemProposal, "source_text">[] | null {
  if (!/(?:بچین|برنامه.?ریزی|دسته.?بندی|ثبت کن|ذخیره کن)/.test(message)) return null;
  const chunks = message.split(/[،,\n]+/).flatMap((piece) => piece.split(/[.!؟?]+/))
    .flatMap((piece) => piece.split(/\s+و اینکه\s+(?=باید)/))
    .map((piece) => piece.trim()).filter(Boolean);
  const tasks: { source_text: string; content: string }[] = [];
  let globalDeadline: string | null = null;
  for (const rawPart of chunks) {
    let raw = rawPart;
    if (/^سلام|^امیدوارم/.test(raw)) {
      const start = raw.search(/(?:شنبه|پنجشنبه|جمعه|دوشنبه|سه.?شنبه|چهارشنبه|یکشنبه|باید)/);
      if (start < 0) continue;
      raw = raw.slice(start);
    }
    if (/^مهلت همه/.test(raw)) {
      globalDeadline = /تا\s+(?:روز\s+)?(?:شنبه|یکشنبه|دوشنبه|سه.?شنبه|چهارشنبه|پنجشنبه|جمعه)/.exec(raw)?.[0] ?? null;
      continue;
    }
    if (/^(?:بچین|برنامه را بچین|برنامه رو بچین)/.test(raw)) continue;
    const source = raw.replace(/^(?:و اینکه\s+|اینکه\s+|و\s+)/, "").trim();
    if (!source) continue;
    const cardSplit = /\s+و\s+(?=کارت(?:\s|‌|ه))/.exec(source);
    if (cardSplit?.index !== undefined) {
      const first = source.slice(0, cardSplit.index).trim();
      const second = source.slice(cardSplit.index + cardSplit[0].length).trim();
      tasks.push({ source_text: first, content: first }, { source_text: second, content: second });
      continue;
    }
    const invoices = /فاکتور\s+(.+?)\s+و\s+(.+?)\s+رو\s+بسازم/.exec(source);
    if (invoices) {
      tasks.push({ source_text: `فاکتور ${invoices[1]}`, content: `ساخت فاکتور ${invoices[1]}` });
      tasks.push({ source_text: `${invoices[2]} رو بسازم`, content: `ساخت فاکتور ${invoices[2]}` });
      continue;
    }
    if (!action.test(source)) return null;
    tasks.push({ source_text: source, content: source });
  }
  if (tasks.length < 2 || tasks.length > 20) return null;
  const entries: ItemProposal[] = tasks.map(({ source_text, content }) => {
    const due_at = scheduledAt(source_text, tz, now);
    const hasOwnDate = /شنبه|یکشنبه|دوشنبه|سه.?شنبه|چهارشنبه|پنجشنبه|جمعه|\d{1,2}\s*(?:آذر|دی|بهمن|فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|اسفند)/.test(normalize(source_text));
    const title = globalDeadline && !hasOwnDate && /باید|کارت|فاکتور|پیگیری/.test(content)
      ? `${content} (${globalDeadline})` : content;
    return {
      source_text, content: title.slice(0, 160), kind: due_at ? "reminder" : "task",
      category: category(content), priority: /امتحان|باید|مهلت|قبل از/.test(content) || globalDeadline && !hasOwnDate ? 2 : 1,
      ...(due_at ? { due_at } : {}),
    };
  });
  try { return prepareItemPlan(entries, message); } catch { return null; }
}
