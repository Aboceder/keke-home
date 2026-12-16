"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDisplay(s: string): string {
  const [y, m, d] = s.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

function monthIndex(y: number, m: number): number {
  return y * 12 + m;
}

/** 自定义日期选择：按钮 + 日历面板，替代原生 input[type=date] */
export function DatePicker({
  value,
  max,
  onChange,
}: {
  value: string;
  max: string;
  onChange: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => {
    const d = parseDate(value);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      const d = parseDate(value);
      setView({ y: d.getFullYear(), m: d.getMonth() });
    }
    setOpen((o) => !o);
  }

  const maxDate = parseDate(max);
  const canNext = monthIndex(view.y, view.m) < monthIndex(maxDate.getFullYear(), maxDate.getMonth());

  const firstDay = new Date(view.y, view.m, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(view.y, view.m, d));
  while (cells.length % 7 !== 0) cells.push(null);

  function shiftMonth(delta: number) {
    setView((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`选择日期，当前 ${formatDisplay(value)}`}
        className="flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-1 font-digits text-[13px] font-bold transition-colors hover:bg-base-200/60"
        onClick={toggle}
      >
        <CalendarDays className="size-3.5 shrink-0 text-ink-primary" strokeWidth={2.4} />
        <span className="truncate">{formatDisplay(value)}</span>
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label="选择日期"
          className="surface absolute inset-x-0 top-full z-50 mt-1.5 rounded-3xl p-3"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              className="btn btn-ghost btn-circle size-8 min-h-0"
              aria-label="上个月"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft className="size-4" />
            </button>
            <p className="font-digits text-sm font-bold">
              {view.y}年{view.m + 1}月
            </p>
            <button
              type="button"
              className="btn btn-ghost btn-circle size-8 min-h-0"
              aria-label="下个月"
              disabled={!canNext}
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {WEEKDAYS.map((w) => (
              <span key={w} className="grid h-6 place-items-center text-[10px] font-bold text-muted">
                {w}
              </span>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={`blank-${i}`} />;
              const ds = formatDate(d);
              const disabled = ds > max;
              const selected = ds === value;
              const isToday = ds === max;
              return (
                <div key={ds} className="grid place-items-center">
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`${d.getMonth() + 1}月${d.getDate()}日`}
                    aria-pressed={selected}
                    className={`grid size-9 place-items-center rounded-full font-digits text-[12px] font-bold transition-colors disabled:opacity-30 ${
                      selected
                        ? "bg-primary text-primary-content"
                        : isToday
                          ? "text-ink-primary ring-1 ring-primary/50 hover:bg-primary/15"
                          : "hover:bg-base-200/70"
                    }`}
                    onClick={() => {
                      onChange(ds);
                      setOpen(false);
                    }}
                  >
                    {d.getDate()}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
