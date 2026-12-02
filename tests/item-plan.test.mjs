import assert from "node:assert/strict";
import test from "node:test";
import { prepareItemPlan } from "../supabase/functions/_shared/itemPlan.ts";
import { localTaskFallback } from "../supabase/functions/_shared/localTaskFallback.ts";
import { paragraphTaskPlan } from "../supabase/functions/_shared/paragraphTaskPlan.ts";
import { savePlannedItems } from "../supabase/functions/_shared/tools.ts";

const message = "کارهایم را مرتب کن:\nفردا ساعت ۹ به دکتر زنگ بزنم\nقبض برق را پرداخت کنم\nبرای امتحان ریاضی بخوانم\nخرید خانه را انجام بدهم";
const entries = [
  { source_text: "فردا ساعت ۹ به دکتر زنگ بزنم", kind: "reminder", category: "health", content: "تماس با دکتر", due_at: "2026-11-28T09:00:00+03:30" },
  { source_text: "قبض برق را پرداخت کنم", kind: "task", category: "finance", content: "پرداخت قبض برق" },
  { source_text: "برای امتحان ریاضی بخوانم", kind: "task", category: "study", content: "مطالعه برای امتحان ریاضی" },
  { source_text: "خرید خانه را انجام بدهم", kind: "task", category: "home", content: "خرید خانه" },
];

test("prepares one categorized proposal for each distinct line", () => {
  const plan = prepareItemPlan(entries, message);
  assert.equal(plan.length, 4);
  assert.deepEqual(plan.map((item) => item.category), ["health", "finance", "study", "home"]);
  assert.equal(plan[1].due_at, undefined);
  assert.equal(plan[0].due_at, "2026-11-28T09:00:00+03:30");
});

test("rejects a multi-line message copied into one task", () => {
  assert.throws(() => prepareItemPlan([{ source_text: message, kind: "task", category: "other", content: message }], message));
});

test("does not silently drop one line from a list of tasks", () => {
  assert.throws(() => prepareItemPlan(entries.slice(0, 3), message), /every_task_line_needs_its_own_item/);
});

test("rejects invented times for vague dates", () => {
  assert.throws(() => prepareItemPlan([{ ...entries[1], source_text: "قبض برق را پرداخت کنم", due_at: "2026-11-28T09:00:00+03:30" }], "قبض برق را پرداخت کنم"), /never_guess_missing_date_or_time/);
});

test("does not label an untimed task as an active reminder", () => {
  const plan = prepareItemPlan([{ source_text: "فردا به دکتر زنگ بزنم", kind: "reminder", category: "health", content: "تماس با دکتر" }], "فردا به دکتر زنگ بزنم");
  assert.equal(plan[0].kind, "task");
  assert.equal(plan[0].due_at, undefined);
});

test("requires a phrase actually present in the user's message", () => {
  assert.throws(() => prepareItemPlan([{ ...entries[1], source_text: "جلسه با مدیر" }], "قبض برق را پرداخت کنم"), /source_text_must_match_one_user_phrase/);
});

test("saves a categorized plan in one statement with stable item references", async () => {
  const inserts = [];
  const db = { from(table) {
    assert.equal(table, "items");
    return { insert(rows) {
      inserts.push(rows);
      return { select() { return Promise.resolve({ data: rows.map((row, i) => ({ ...row, id: String(i) })), error: null }); } };
    } };
  } };
  const requestId = "11111111-1111-4111-8111-111111111111";
  const saved = await savePlannedItems(prepareItemPlan(entries, message), { db, userId: "user-1", tz: "Asia/Tehran" }, requestId);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].length, 4);
  assert.deepEqual(inserts[0].map((row) => row.source_ref), [0, 1, 2, 3].map((i) => `${requestId}:${i}`));
  assert.equal(saved.length, 4);
});

test("keeps every task separate when the free model is unavailable", () => {
  const plan = localTaskFallback(message);
  assert.equal(plan?.length, 4);
  assert.deepEqual(plan?.map((item) => item.category), ["health", "finance", "study", "home"]);
  assert.ok(plan?.every((item) => item.kind === "task" && item.due_at === undefined));
});

test("does not save arbitrary paragraphs or an incomplete long list", () => {
  assert.equal(localTaskFallback("چرا این اتفاق افتاد؟\nتوضیح بده\nنظرت را بگو"), null);
  assert.equal(localTaskFallback("کارهایم:\n" + Array.from({ length: 11 }, (_, i) => `${i + 1}. کار ${i + 1}`).join("\n")), null);
});

test("recognizes an unlabelled list of short actions", () => {
  const plan = localTaskFallback("به دکتر زنگ بزنم\nقبض را پرداخت کنم\nبرای امتحان بخوانم");
  assert.deepEqual(plan?.map((item) => item.category), ["health", "finance", "study"]);
});

test("keeps an actionable first line that starts with please", () => {
  const text = "لطفا به دکتر زنگ بزنم\nقبض را پرداخت کنم\nبرای امتحان بخوانم";
  const plan = localTaskFallback(text);
  assert.equal(plan?.length, 3);
  assert.equal(plan?.[0].category, "health");
});

test("captures a single explicit task during a model outage", () => {
  const plan = localTaskFallback("فردا به دکتر زنگ بزنم");
  assert.equal(plan?.length, 1);
  assert.equal(plan?.[0].category, "health");
  assert.equal(plan?.[0].due_at, undefined);
  assert.equal(localTaskFallback("امروز چه کارهایی دارم؟"), null);
});

test("turns one Persian paragraph with several clauses into separate scheduled tasks", () => {
  const paragraph = "سلام امیدوارم حالت خوب باشه. پنجشنبه ظهر ساعت دو و نیم من کلاس زبان دارم تا سه و نیم، جمعه ساعت ده صبح تا دوازده ظهر پروژه زبان دارم، روز 15 آذر امتحان لسنینگ دارم برای مدرسه، روز جمعه عصر با دوستم جلسه دارم احتمالا ساعت 5، باید تا شنبه 10 نفر رو مشخص کنم و کارت هاشونو براشون اماده کنم، باید صفحه شرکت را تا قبل از روز شنبه اماده کنم، باید فاکتور شناس و RCA رو بسازم، باید دفتر شهرقدیم رو پیگیری کنم و اینکه باید ی پیام اماده کنم برا کسایی که خریدن تا اطلاعات مورد نیازشون رو برام بفرستن. مهلت همه این کارها تا شنبه هست. بچین برنامه رو.";
  const plan = paragraphTaskPlan(paragraph, "Asia/Tehran", new Date("2026-12-02T20:04:00Z"));
  assert.equal(plan?.length, 11);
  assert.deepEqual(plan?.slice(0, 4).map((item) => item.category), ["study", "study", "study", "work"]);
  assert.equal(plan?.[0].due_at, "2026-12-03T11:00:00.000Z");
  assert.equal(plan?.[1].due_at, "2026-12-04T06:30:00.000Z");
  assert.equal(plan?.[3].due_at, "2026-12-04T13:30:00.000Z");
  assert.equal(plan?.[2].due_at, undefined);
  assert.ok(plan?.[8].content.includes("فاکتور RCA"));
  assert.ok(plan?.[9].content.includes("تا شنبه"));
  assert.equal(plan?.[5].category, "work");
  assert.equal(plan?.[5].priority, 2);
});

test("does not save a hypothetical paragraph or a follow-up question", () => {
  assert.equal(paragraphTaskPlan("فرض کن پنجشنبه کلاس دارم، جمعه جلسه دارم. نظرت چیه؟", "Asia/Tehran"), null);
  assert.equal(paragraphTaskPlan("چرا کارهای من ثبت نشد؟", "Asia/Tehran"), null);
});

