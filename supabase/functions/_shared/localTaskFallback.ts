import { isIntroLine, prepareItemPlan, type ItemProposal } from "./itemPlan.ts";

const listIntent = /کارها|کارام|وظیفه|یادآور|برنامه|فهرست|لیست|ثبت کن|دسته.?بندی/;
const bullet = /^(?:[-*•]\s*|[0-9۰-۹٠-٩]+[.)،]\s*)/;
const actionLine = /کنم|بدهم|بدم|بزنم|بخرم|بفرستم|بخوانم|بگیرم|برم|انجام بده|پیگیری کن|پرداخت کن|تماس بگیر/;
const singleIntent = /یادم بنداز|یادآوری کن|ثبت کن|اضافه کن|باید|لازم دارم|می[‌\s]?خوام|می[‌\s]?خواهم|کنم|بدهم|بدم|بزنم|بخرم|بفرستم|بخوانم|بگیرم|برم|پیگیری کن|پرداخت کن|تماس بگیر/;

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
  if (!lines.length || lines.length > 11) return null;
  const hasIntro = isIntroLine(lines[0]);
  const taskLines = hasIntro ? lines.slice(1) : lines;
  if (!taskLines.length || taskLines.length > 10) return null;
  if (taskLines.some((line) => /[؟?]/.test(line))) return null;
  if (taskLines.length === 1 && !singleIntent.test(taskLines[0])) return null;
  if (taskLines.length > 1 && !listIntent.test(message) && !taskLines.every((line) => bullet.test(line))
    && !(taskLines.length >= 3 && taskLines.every((line) => actionLine.test(line)))) return null;
  const entries = taskLines.map((source_text) => {
    const content = source_text.replace(bullet, "").trim();
    const kind = /ایده|پیشنهاد|فکری دارم/.test(content) ? "idea" as const
      : /یادداشت|نکته/.test(content) ? "note" as const : "task" as const;
    return { source_text, content, kind, category: category(content) };
  });
  try {
    return prepareItemPlan(entries, message);
  } catch {
    return null;
  }
}
