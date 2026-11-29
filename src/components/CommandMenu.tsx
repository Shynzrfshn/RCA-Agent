"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType, type SVGProps } from "react";
import { SearchIcon } from "./Icons";

export type CommandDestination = {
  href: string;
  label: string;
  detail: string;
  keywords: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
};

const normalize = (value: string) => value.toLocaleLowerCase("fa").replace(/ي/g, "ی").replace(/ك/g, "ک").trim();

export default function CommandMenu({
  open,
  onClose,
  destinations,
}: {
  open: boolean;
  onClose: () => void;
  destinations: CommandDestination[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const term = normalize(query);
  const results = term
    ? destinations.filter((item) => normalize(`${item.label} ${item.detail} ${item.keywords}`).includes(term))
    : destinations;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function close() {
    setQuery("");
    setActiveIndex(0);
    onClose();
  }

  return (
    <dialog ref={dialogRef} onClose={close} onClick={(event) => {
      if (event.target === dialogRef.current) close();
    }} className="command-dialog" aria-label="جست‌وجوی سریع">
      <div className="command-panel" dir="rtl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <p className="text-[11px] font-bold tracking-[.12em] text-accent">RCA / COMMAND</p>
            <h2 className="mt-1 text-base font-bold">دسترسی سریع</h2>
          </div>
          <button type="button" onClick={close} className="rounded-md border border-border px-2.5 py-1.5 text-xs text-muted hover:bg-surface-2" aria-label="بستن جست‌وجوی سریع">Esc</button>
        </div>
        <label className="flex items-center gap-3 border-b border-border px-5 py-3">
          <SearchIcon width={20} height={20} className="shrink-0 text-accent" />
          <span className="sr-only">جست‌وجوی بخش‌ها</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") { event.preventDefault(); setActiveIndex((index) => Math.min(index + 1, results.length - 1)); }
              if (event.key === "ArrowUp") { event.preventDefault(); setActiveIndex((index) => Math.max(index - 1, 0)); }
              if (event.key === "Enter" && results[activeIndex]) {
                event.preventDefault();
                router.push(results[activeIndex].href);
                close();
              }
            }}
            className="min-w-0 flex-1 bg-transparent py-2 text-base text-foreground outline-none placeholder:text-muted"
            placeholder="بخش موردنظرت را پیدا کن..."
            autoComplete="off"
          />
        </label>
        <div className="max-h-[min(55vh,27rem)] overflow-y-auto p-2" aria-label="نتایج جست‌وجو">
          {results.length ? results.map(({ href, label, detail, Icon }, index) => (
            <Link
              key={href}
              href={href}
              onClick={close}
              onMouseEnter={() => setActiveIndex(index)}
              className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2.5 transition ${activeIndex === index ? "bg-accent-soft" : "hover:bg-surface-2"}`}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-surface text-accent"><Icon width={19} height={19} /></span>
              <span className="min-w-0 flex-1"><strong className="block text-sm">{label}</strong><small className="block truncate text-xs text-muted">{detail}</small></span>
              <span aria-hidden className="text-muted">←</span>
            </Link>
          )) : <p className="px-4 py-10 text-center text-sm text-muted">بخشی با این نام پیدا نشد.</p>}
        </div>
        <div className="border-t border-border px-5 py-3 text-xs text-muted">با کلیدهای ↑ و ↓ انتخاب کن و Enter بزن.</div>
      </div>
    </dialog>
  );
}
