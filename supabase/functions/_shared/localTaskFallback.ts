import { isIntroLine, prepareItemPlan, type ItemProposal } from "./itemPlan.ts";

const listIntent = /کارها|کارام|وظیفه|یادآور|برنامه|فهرست|لیست|ثبت کن|دسته.?بندی/;
const bullet = /^(?:[-*•]\s*|[0-9۰-۹٠-٩]+[.)،]\s*)/;
const actionLine = /کنم|بدهم|بدم|بزنم|بخرم|بفرستم|بخوانم|بگیرم|برم|انجام بده|پیگیری کن|پرداخت کن|تماس بگیر/;

function category(text: string): ItemProposal["category"] {
  if (/دارو|قرص|دکتر|پزشک|درمان|آزمایش|بیمارستان|ورزش/.test(text)) return "health";
  if (/قبض|قسط|پرداخت|بانک|حساب|فاکتور|مالیات|بیمه|هزینه/.test(text)) return "finance";
  if (/درس|امتحان|مدرسه|دانشگاه|مطالعه|کتاب|کلاس|آموزش/.test(text)) return "study";
  if (/خانه|خونه|خرید|نظافت|لباس|آشپزخانه|تعمیر/.test(text)) return "home";
  if (/پروژه|مشتری|جلسه|شرکت|همکار|ایمیل|گزارش|سایت/.test(text)) return "work";
  return "other";
}

/** Conservative text-only fallback when a free model cannot answer. */
export function localTaskFallback(message: string): Omit<ItemProposal, "source_text">[] | null {
  const lines = message.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > 11) return null;
  const hasIntro = isIntroLine(lines[0]);
  const taskLines = hasIntro ? lines.slice(1) : lines;
  if (taskLines.length < 2 || taskLines.length > 10) return null;
  if (!listIntent.test(message) && !taskLines.every((line) => bullet.test(line))
    && !(taskLines.length >= 3 && taskLines.every((line) => actionLine.test(line)))) return null;
  const entries = taskLines.map((source_text) => {
    const content = source_text.replace(bullet, "").trim();
    return { source_text, content, kind: "task" as const, category: category(content) };
  });
  try {
    return prepareItemPlan(entries, message);
  } catch {
    return null;
  }
}

