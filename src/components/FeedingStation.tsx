"use client";

import {
  BottleModal,
  ManualFeedingModal,
  SleepModal,
  StartFeedingModal,
  StartSleepModal,
  StoolModal,
} from "@/components/RecordModals";
import { api, fmtClock, fmtDuration, fmtDurationMin } from "@/lib/client";
import { CountUp } from "@/components/CountUp";
import { PullToRefreshIndicator, usePullToRefresh } from "@/components/PullToRefresh";
import { SegmentedControl } from "@/components/SegmentedControl";
import { ThemeToggle } from "@/components/ThemeToggle";
import { isOvernight, sleepSeconds } from "@/lib/sleep";
import {
  MAX_SIDE_SECONDS,
  type ActiveSleepState,
  type ActiveState,
  type DayData,
  type Side,
  type TimerData,
} from "@/lib/types";
import {
  AlertCircle,
  AlertTriangle,
  Baby,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Milk,
  Moon,
  Scale,
  Sparkles,
  Sprout,
  Toilet,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Filter = "all" | "breast" | "bottle" | "stool" | "sleep";

const SIDE_NAME: Record<Side, string> = { left: "左侧", right: "右侧" };

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/* ---------------- 常驻喂养条（签名元素） ---------------- */

function ActiveBar({
  active,
  nowMs,
  anchor,
  onAction,
  busy,
}: {
  active: ActiveState;
  nowMs: number;
  anchor: { startedAt: string; elapsed: number; atMs: number } | null;
  onAction: (action: "endSide" | "switch" | "resume" | "finish", side?: Side) => void;
  busy: boolean;
}) {
  // 锚点 = 换侧时的服务器秒数 + 本地钟增量；同侧期间连续走秒，
  // 不用「设备当前时间 - 服务器开始时间」：设备与服务器时钟偏差会导致算出负数
  const liveElapsed =
    active.activeSide && anchor
      ? Math.min(
          MAX_SIDE_SECONDS,
          Math.max(0, anchor.elapsed + Math.floor((nowMs - anchor.atMs) / 1000)),
        )
      : 0;

  const doneTotal = (active.leftSeconds ?? 0) + (active.rightSeconds ?? 0);

  if (active.activeSide) {
    return (
      <div
        role="alert"
        className="overflow-hidden rounded-3xl border-[1.5px] border-line bg-primary text-primary-content shadow-[var(--sticker-shadow)]"
      >
        <div className="flex items-center gap-2.5 p-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/30">
            <Baby className="size-4.5" strokeWidth={2.3} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[11px] font-bold opacity-90">
              <span className="breathing-dot size-1.5 rounded-full bg-current" />
              母乳 · {SIDE_NAME[active.activeSide]}计时中
              <span className="ml-auto shrink-0 text-[10px] font-medium opacity-70">
                满{MAX_SIDE_SECONDS / 60}分钟自动停
              </span>
            </p>
            <p className="font-digits text-[28px] leading-none font-bold">{fmtClock(liveElapsed)}</p>
          </div>
          <button
            className="btn btn-sm shrink-0 rounded-full border-line bg-base-100 text-base-content shadow-[0_1.5px_0_var(--line)] hover:bg-base-100"
            disabled={busy}
            onClick={() => onAction("endSide")}
          >
            结束本侧
          </button>
        </div>
      </div>
    );
  }

  // 有一侧已结束：待处理提醒（所有设备同步显示）
  const doneSide = active.leftDone ? "left" : active.rightDone ? "right" : null;
  const bothDone = active.leftDone && active.rightDone;
  const sideDoneSeconds = doneSide
    ? doneSide === "left"
      ? active.leftSeconds
      : active.rightSeconds
    : null;
  const switchTarget: Side | null = !active.leftDone
    ? "left"
    : !active.rightDone
      ? "right"
      : null;
  const leftMaxed = (active.leftSeconds ?? 0) >= MAX_SIDE_SECONDS;
  const rightMaxed = (active.rightSeconds ?? 0) >= MAX_SIDE_SECONDS;
  const doneMaxed = doneSide === "left" ? leftMaxed : doneSide === "right" ? rightMaxed : false;

  return (
    <div
      role="alert"
      className="overflow-hidden rounded-3xl border-[1.5px] border-line bg-accent text-accent-content shadow-[var(--sticker-shadow)]"
    >
      <div className="flex flex-wrap items-center gap-2 p-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white/40">
          <AlertTriangle className="size-4" strokeWidth={2.3} />
        </span>
        <p className="min-w-0 flex-1 text-[13px] font-bold">
          {bothDone
            ? `已喂 ${fmtDuration(doneTotal)}`
            : doneSide && sideDoneSeconds != null
              ? `${SIDE_NAME[doneSide]}已喂 ${fmtDuration(sideDoneSeconds)}${doneMaxed ? "（已到 30 分钟上限）" : ""}`
              : "一侧已喂完"}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {bothDone ? (
            <>
              {!leftMaxed && (
                <button
                  className="btn btn-sm rounded-full border-line bg-base-100 text-base-content shadow-[0_1.5px_0_var(--line)] hover:bg-base-100"
                  disabled={busy}
                  onClick={() => onAction("resume", "left")}
                >
                  继续左
                </button>
              )}
              {!rightMaxed && (
                <button
                  className="btn btn-sm rounded-full border-line bg-base-100 text-base-content shadow-[0_1.5px_0_var(--line)] hover:bg-base-100"
                  disabled={busy}
                  onClick={() => onAction("resume", "right")}
                >
                  继续右
                </button>
              )}
            </>
          ) : (
            doneSide &&
            !doneMaxed && (
              <button
                className="btn btn-sm rounded-full border-line bg-base-100 text-base-content shadow-[0_1.5px_0_var(--line)] hover:bg-base-100"
                disabled={busy}
                onClick={() => onAction("resume", doneSide)}
              >
                继续
              </button>
            )
          )}
          {switchTarget && (
            <button
              className="btn btn-sm rounded-full border-line bg-base-100 text-base-content shadow-[0_1.5px_0_var(--line)] hover:bg-base-100"
              disabled={busy}
              onClick={() => onAction("switch", switchTarget)}
            >
              切换{SIDE_NAME[switchTarget]}
            </button>
          )}
          <button
            className="btn btn-primary btn-sm rounded-full border-line shadow-[0_1.5px_0_var(--line)]"
            disabled={busy}
            onClick={() => onAction("finish")}
          >
            结束
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 常驻睡眠条 ---------------- */

function SleepBar({
  activeSleep,
  liveElapsed,
  onWake,
  busy,
}: {
  activeSleep: ActiveSleepState;
  liveElapsed: number;
  onWake: () => void;
  busy: boolean;
}) {
  return (
    <div
      role="alert"
      className="overflow-hidden rounded-3xl border-[1.5px] border-line bg-info text-info-content shadow-[var(--sticker-shadow)]"
    >
      <div className="flex items-center gap-2.5 p-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/35">
          <Moon className="size-4.5" strokeWidth={2.3} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[11px] font-bold opacity-90">
            <span className="breathing-dot size-1.5 rounded-full bg-current" />
            睡眠 · {activeSleep.startedAt.slice(11)} 开始
          </p>
          <p className="font-digits text-[28px] leading-none font-bold">{fmtClock(liveElapsed)}</p>
        </div>
        <button
          className="btn btn-sm shrink-0 rounded-full border-line bg-base-100 text-base-content shadow-[0_1.5px_0_var(--line)] hover:bg-base-100"
          disabled={busy}
          onClick={onWake}
        >
          醒来
        </button>
      </div>
    </div>
  );
}

/* ---------------- 时间线行 ---------------- */

function Row({
  time,
  icon,
  badge,
  labelClass,
  dotClass,
  title,
  note,
  onEdit,
  onDelete,
}: {
  time: string;
  icon: React.ReactNode;
  badge: string;
  labelClass: string;
  dotClass: string;
  title: string;
  note: string | null;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li
      className="log-row flex cursor-pointer items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-base-200/50 active:bg-base-200/80"
      onClick={onEdit}
    >
      <span className="font-digits w-9 shrink-0 text-right text-[11px] font-bold text-base-content/55">
        {time}
      </span>
      <span aria-hidden className="log-rail">
        <span className={`log-dot ${dotClass}`} />
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold ${labelClass}`}
        >
          {icon}
          {badge}
        </span>
        <p className="min-w-0 truncate text-[13px] font-semibold">{title}</p>
        {note && (
          <span
            className="max-w-[42%] min-w-0 shrink truncate rounded-full bg-base-200/70 px-1.5 py-0.5 text-[10px] leading-none text-muted"
            title={note}
          >
            {note}
          </span>
        )}
      </div>
      <button
        className="btn btn-ghost btn-circle btn-xs size-7 min-h-0 -mr-1 shrink-0 text-base-content/35 transition hover:text-danger-ink"
        aria-label="删除"
        title="删除"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
      >
        <Trash2 className="size-3.5" />
      </button>
    </li>
  );
}

/* ---------------- 今日概览 / 快捷入口 ---------------- */

const TONES = {
  primary: "bg-primary/20 text-ink-primary hover:bg-primary/30",
  secondary: "bg-secondary/20 text-ink-secondary hover:bg-secondary/30",
  accent: "bg-accent/25 text-ink-accent hover:bg-accent/35",
  info: "bg-info/20 text-ink-info hover:bg-info/30",
} as const;

const STAT_INK = {
  primary: "text-ink-primary",
  secondary: "text-ink-secondary",
  accent: "text-ink-accent",
  info: "text-ink-info",
} as const;

type Tone = keyof typeof TONES;

function StatCell({
  icon,
  label,
  value,
  unit,
  detail,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  unit?: string;
  detail: string;
  tone: Tone;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 px-1 py-1">
      <span className={`flex items-center gap-1 text-[10px] font-bold ${STAT_INK[tone]}`}>
        {icon}
        {label}
      </span>
      <span className="font-digits flex items-baseline gap-0.5 text-[15px] leading-none font-bold">
        {value}
        {unit && <span className="text-[10px] font-semibold text-muted">{unit}</span>}
      </span>
      <span className="max-w-full truncate text-[10px] leading-none text-muted">{detail}</span>
    </div>
  );
}

function ActionTile({
  label,
  icon,
  tone,
  disabled,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  tone: Tone;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`tile mx-1 flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-2xl px-1 text-xs font-bold disabled:opacity-45 ${TONES[tone]}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="grid size-5 shrink-0 place-items-center">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}

/* ---------------- 主组件 ---------------- */

export function FeedingStation() {
  const [date, setDate] = useState<string>(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date()));
  const [data, setData] = useState<DayData | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: "error" | "warning" } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const currentDate = useRef<string | null>(null);
  const pendingRequest = useRef<AbortController | null>(null);
  const timerRequest = useRef<AbortController | null>(null);
  const lastTimerKey = useRef<string | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [timers, setTimers] = useState<TimerData | null>(null);

  const [modal, setModal] = useState<
    | { type: "startFeeding" }
    | { type: "bottle" }
    | { type: "stool" }
    | { type: "manualFeeding" }
    | { type: "startSleep" }
    | { type: "manualSleep" }
    | { type: "editBottle"; id: number }
    | { type: "editStool"; id: number }
    | { type: "editFeeding"; id: number }
    | { type: "editSleep"; id: number }
    | null
  >(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: "feeding" | "bottle" | "stool" | "sleep";
    id: number;
    label: string;
  } | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((text: string, kind: "error" | "warning" = "error") => {
    setToast({ text, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    // 警告是给人看的提示（比如睡眠超长），留久一点
    toastTimer.current = setTimeout(() => setToast(null), kind === "warning" ? 6000 : 3500);
  }, []);
  const showError = useCallback((text: string) => showToast(text, "error"), [showToast]);

  // 计时锚点：同一侧计时期间保持不变（本地连续走秒），换侧（activeSideStartedAt 变化）才重置；
  // 免疫设备与服务器时钟偏差，也避免轮询重置导致的显示卡顿
  const [anchor, setAnchor] = useState<{ startedAt: string; elapsed: number; atMs: number } | null>(null);
  // 睡眠只有「开始」一个时刻，用 startedAtMs 判断是否是新的一段计时
  const [sleepAnchor, setSleepAnchor] = useState<{ startedAtMs: string; elapsed: number; atMs: number } | null>(null);
  const applyTimers = useCallback((t: TimerData) => {
    const a = t.active;
    const startedAt = a.activeSideStartedAt;
    if (a.exists && a.activeSide && startedAt) {
      setAnchor((prev) =>
        prev && prev.startedAt === startedAt
          ? prev
          : { startedAt, elapsed: a.elapsed, atMs: Date.now() },
      );
    } else {
      setAnchor(null);
    }
    const s = t.activeSleep;
    if (s.exists && s.startedAtMs) {
      setSleepAnchor((prev) =>
        prev && prev.startedAtMs === s.startedAtMs
          ? prev
          : { startedAtMs: s.startedAtMs!, elapsed: s.elapsed, atMs: Date.now() },
      );
    } else {
      setSleepAnchor(null);
    }
    setTimers(t);
  }, []);

  const applyData = useCallback((d: DayData) => {
    setData(d);
  }, []);

  const refresh = useCallback(async () => {
    // 旧日期的保存回调不能取消新日期的请求，也不能把页面切回旧数据。
    if (currentDate.current !== date) return;
    pendingRequest.current?.abort();
    const controller = new AbortController();
    pendingRequest.current = controller;
    try {
      const next = await api<DayData>(`/api/day?date=${date}`, { signal: controller.signal });
      if (pendingRequest.current === controller && !controller.signal.aborted) {
        applyData(next);
        setLoadError(null);
      }
    } catch {
      if (pendingRequest.current === controller && !controller.signal.aborted) {
        setLoadError("记录加载失败，请稍后重试。");
      }
    } finally {
      if (pendingRequest.current === controller) pendingRequest.current = null;
    }
  }, [date, applyData]);

  const refreshTimers = useCallback(async (refreshRecordsOnChange = true) => {
    timerRequest.current?.abort();
    const controller = new AbortController();
    timerRequest.current = controller;
    try {
      const next = await api<TimerData>("/api/timers", { signal: controller.signal });
      if (timerRequest.current !== controller || controller.signal.aborted) return;
      // elapsed 每秒都在变；只比较计时状态本身，避免计时中每 2 秒重拉整天数据
      const key = JSON.stringify({
        active: {
          exists: next.active.exists,
          version: next.active.version,
          activeSide: next.active.activeSide,
          activeSideStartedAt: next.active.activeSideStartedAt,
          leftSeconds: next.active.leftSeconds,
          rightSeconds: next.active.rightSeconds,
          leftDone: next.active.leftDone,
          rightDone: next.active.rightDone,
        },
        activeSleep: {
          exists: next.activeSleep.exists,
          version: next.activeSleep.version,
          startedAt: next.activeSleep.startedAt,
          startedAtMs: next.activeSleep.startedAtMs,
        },
      });
      const changed = lastTimerKey.current !== null && lastTimerKey.current !== key;
      lastTimerKey.current = key;
      applyTimers(next);
      // 计时结束会落一条记录：状态变化后补拉当天数据
      if (changed && refreshRecordsOnChange) await refresh();
    } catch {
      // 计时轮询失败不打断页面；下一次 tick 自动重试
    } finally {
      if (timerRequest.current === controller) timerRequest.current = null;
    }
  }, [applyTimers, refresh]);

  // 普通记录：进入页面、日期切换、窗口聚焦/可见、下拉刷新时读取
  useEffect(() => {
    currentDate.current = date;
    // 用 setTimeout 触发首拉，避免在 effect 内同步调用会 setState 的异步函数
    const first = setTimeout(() => void refresh(), 0);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      currentDate.current = null;
      pendingRequest.current?.abort();
      pendingRequest.current = null;
      clearTimeout(first);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [date, refresh]);

  // 只轮询轻量计时状态；可见页每 2 秒，本地计时数字仍按秒走
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible" || timerRequest.current) return;
      void refreshTimers();
    };
    tick();
    const t = setInterval(tick, 2000);
    return () => {
      timerRequest.current?.abort();
      timerRequest.current = null;
      clearInterval(t);
    };
  }, [refreshTimers]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const active = timers?.active;
  const activeSleep = timers?.activeSleep;
  const pull = usePullToRefresh(async () => {
    await Promise.all([refresh(), refreshTimers(false)]);
  }, timelineRef);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      showError(err instanceof Error ? err.message : "操作失败");
    } finally {
      // 冲突操作失败后也重新读取状态，让按钮跟随另一台设备的操作结果。
      await Promise.all([refresh(), refreshTimers(false)]);
      setBusy(false);
    }
  }

  function handleActive(action: "endSide" | "switch" | "resume" | "finish", side?: Side) {
    run(() => api("/api/active", {
      method: "POST",
      body: JSON.stringify({ action, side, version: active?.version }),
    }));
  }

  function handleSleepStart() {
    run(() => api("/api/active-sleep", {
      method: "POST",
      body: JSON.stringify({ action: "start" }),
    }));
  }

  // 结束睡眠要看响应里的 discarded / warning，不能走无返回值的 run()
  async function handleSleepWake() {
    setBusy(true);
    try {
      const res = await api<{ discarded?: boolean; warning?: string }>("/api/active-sleep", {
        method: "POST",
        body: JSON.stringify({ action: "wake", version: activeSleep?.version }),
      });
      if (res.discarded) showToast("睡眠不足 1 分钟，已取消计时", "warning");
      else if (res.warning) showToast(res.warning, "warning");
    } catch (err) {
      showError(err instanceof Error ? err.message : "操作失败");
    } finally {
      await Promise.all([refresh(), refreshTimers(false)]);
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!confirmDelete) return;
    const { kind, id } = confirmDelete;
    setConfirmDelete(null);
    await run(() => api(`/api/${kind}s/${id}`, { method: "DELETE" }));
  }

  const loadErrorNotice = loadError && (
    <div role="alert" className="alert alert-error rounded-2xl">
      <AlertCircle className="size-5" />
      <span>{loadError}</span>
      <button className="btn btn-sm" onClick={() => void refresh()}>重试</button>
    </div>
  );

  if (!data) {
    return (
      <main
        className="fixed inset-0 mx-auto flex max-w-xl flex-col overflow-hidden px-3"
        style={{
          paddingTop: "max(0.75rem, env(safe-area-inset-top))",
          paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
        }}
      >
        {loadErrorNotice ? (
          <div className="flex flex-1 items-center justify-center">{loadErrorNotice}</div>
        ) : (
          <div role="status" aria-label="正在加载记录" className="flex min-h-0 flex-1 flex-col">
            <div aria-hidden className="flex min-h-0 flex-1 animate-pulse flex-col gap-2">
              <div className="flex items-center gap-2">
                <div className="size-10 shrink-0 rounded-full bg-base-200" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-4 w-28 rounded-full bg-base-200" />
                  <div className="h-2.5 w-14 rounded-full bg-base-200/80" />
                </div>
                <div className="h-10 w-28 rounded-full bg-base-200/80" />
              </div>
              <div className="h-10 rounded-full bg-base-200/70" />
              <div className="h-[58px] rounded-2xl bg-base-200/70" />
              <div className="grid grid-cols-4 gap-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-11 rounded-2xl bg-base-200/70" />
                ))}
              </div>
              <div className="h-9 rounded-full bg-base-200/70" />
              <div className="min-h-0 flex-1 rounded-3xl bg-base-200/70" />
            </div>
          </div>
        )}
      </main>
    );
  }

  const isToday = data.date === data.today;
  const editingBottle = modal?.type === "editBottle" ? data.bottles.find((b) => b.id === modal.id) : undefined;
  const editingStool = modal?.type === "editStool" ? data.stools.find((s) => s.id === modal.id) : undefined;
  const editingFeeding = modal?.type === "editFeeding" ? data.feedings.find((f) => f.id === modal.id) : undefined;
  const editingSleep = modal?.type === "editSleep" ? data.sleeps.find((s) => s.id === modal.id) : undefined;

  // 时间线合并
  type Entry = { kind: "breast" | "bottle" | "stool" | "sleep"; time: string; node: React.ReactNode };
  const entries: Entry[] = [];
  for (const f of data.feedings) {
    const sides = [
      f.leftSeconds != null ? `左 ${fmtDuration(f.leftSeconds)}` : null,
      f.rightSeconds != null ? `右 ${fmtDuration(f.rightSeconds)}` : null,
    ].filter(Boolean);
    entries.push({
      kind: "breast",
      time: f.startedAt,
      node: (
        <Row
          key={`f${f.id}`}
          time={f.startedAt.slice(11)}
          icon={<Baby className="size-3" strokeWidth={2.6} />}
          badge="母乳"
          labelClass="bg-primary/20 text-ink-primary"
          dotClass="bg-primary"
          title={sides.join(" · ") || fmtDuration((f.leftSeconds ?? 0) + (f.rightSeconds ?? 0))}
          note={f.note}
          onEdit={() => setModal({ type: "editFeeding", id: f.id })}
          onDelete={() =>
            setConfirmDelete({
              kind: "feeding",
              id: f.id,
              label: `母乳记录（${f.startedAt.slice(11)} 开始）`,
            })
          }
        />
      ),
    });
  }
  for (const b of data.bottles) {
    entries.push({
      kind: "bottle",
      time: b.time,
      node: (
        <Row
          key={`b${b.id}`}
          time={b.time.slice(11)}
          icon={<Milk className="size-3" strokeWidth={2.6} />}
          badge="奶瓶"
          labelClass="bg-secondary/20 text-ink-secondary"
          dotClass="bg-secondary"
          title={`${b.amountMl}ml·${b.type}`}
          note={b.note}
          onEdit={() => setModal({ type: "editBottle", id: b.id })}
          onDelete={() =>
            setConfirmDelete({ kind: "bottle", id: b.id, label: `奶瓶记录（${b.time.slice(11)}，${b.amountMl} 毫升）` })
          }
        />
      ),
    });
  }
  for (const s of data.stools) {
    const detail = [s.textureOther ?? s.texture, s.colorOther ?? s.color]
      .filter(Boolean)
      .join(" · ");
    entries.push({
      kind: "stool",
      time: s.time,
      node: (
        <Row
          key={`s${s.id}`}
          time={s.time.slice(11)}
          icon={<Toilet className="size-3" strokeWidth={2.6} />}
          badge="便便"
          labelClass="bg-accent/30 text-ink-accent"
          dotClass="bg-accent"
          title={detail || "仅时间"}
          note={s.note}
          onEdit={() => setModal({ type: "editStool", id: s.id })}
          onDelete={() => setConfirmDelete({ kind: "stool", id: s.id, label: `便便记录（${s.time.slice(11)}）` })}
        />
      ),
    });
  }
  // 睡眠在时间线上是一条区间记录：按入睡时刻归位，时长单独算（跨天时完整时段只出现在入睡日）
  for (const s of data.sleeps) {
    const overnight = isOvernight(s.startedAt, s.endedAt);
    entries.push({
      kind: "sleep",
      time: s.startedAt,
      node: (
        <Row
          key={`z${s.id}`}
          time={s.startedAt.slice(11)}
          icon={<Moon className="size-3" strokeWidth={2.6} />}
          badge="睡眠"
          labelClass="bg-info/20 text-ink-info"
          dotClass="bg-info"
          title={`${fmtDuration(sleepSeconds(s.startedAt, s.endedAt))} · ${overnight ? "跨天到" : "到"} ${s.endedAt.slice(11)}`}
          note={s.note}
          onEdit={() => setModal({ type: "editSleep", id: s.id })}
          onDelete={() =>
            setConfirmDelete({
              kind: "sleep",
              id: s.id,
              label: `睡眠记录（${s.startedAt.slice(11)} 开始）`,
            })
          }
        />
      ),
    });
  }
  entries.sort((a, b) => (a.time < b.time ? 1 : -1));

  const filteredEntries = entries.filter((e) => filter === "all" || filter === e.kind);

  const sleepLiveElapsed = sleepAnchor
    ? Math.max(0, sleepAnchor.elapsed + Math.floor((nowMs - sleepAnchor.atMs) / 1000))
    : 0;

  return (
    <main
      className="fixed inset-0 mx-auto flex max-w-xl flex-col overflow-hidden px-3"
      style={{
        paddingTop: "max(0.75rem, env(safe-area-inset-top))",
        paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
      }}
    >
      <PullToRefreshIndicator distance={pull.distance} refreshing={pull.refreshing} />

      {/* 顶栏：头像 + 标题 + 功能入口 */}
      <header className="mb-2 flex shrink-0 items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/duofu.gif"
          alt="可可"
          className="size-10 shrink-0 object-contain"
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="relative inline-block min-w-0 text-base leading-tight font-extrabold tracking-tight">
              <span className="block truncate">可可的喂养台</span>
              <svg
                aria-hidden
                viewBox="0 0 100 6"
                preserveAspectRatio="none"
                className="absolute -bottom-1 left-0 h-1.5 w-full text-accent"
              >
                <path
                  d="M2 4 Q 14 0.5 26 4 T 50 4 T 74 4 T 98 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </svg>
            </h1>
            <span className="flex shrink-0 items-center gap-0.5 rounded-full border-[1.5px] border-line bg-primary/20 px-1.5 py-0.5 text-[10px] leading-none font-bold text-ink-primary">
              <Sprout className="size-2.5" strokeWidth={2.4} />
              {data.ageDays != null ? `第 ${data.ageDays} 天` : "记录每一天"}
            </span>
          </div>
        </div>
        <div className="surface flex shrink-0 items-center gap-0.5 rounded-full p-1">
          <Link href="/growth" className="btn btn-ghost btn-circle size-8 min-h-0" aria-label="成长记录">
            <Scale className="size-4" />
          </Link>
          <Link href="/stats" className="btn btn-ghost btn-circle size-8 min-h-0" aria-label="统计">
            <BarChart3 className="size-4" />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {loadErrorNotice && <div className="mb-2 shrink-0">{loadErrorNotice}</div>}

      {/* 日期导航 */}
      <div className="mb-2 flex shrink-0 items-center gap-2">
        <div className="surface flex h-10 min-w-0 flex-1 items-center rounded-full p-0.5">
          <button
            className="btn btn-ghost btn-circle size-8 min-h-0 shrink-0"
            onClick={() => setDate(shiftDate(data.date, -1))}
            aria-label="前一天"
          >
            <ChevronLeft className="size-4" />
          </button>
          <input
            type="date"
            aria-label="选择日期"
            className="input input-ghost h-8 min-w-0 flex-1 bg-transparent px-1 text-center font-digits text-[13px] font-bold focus:bg-base-200/60"
            value={data.date}
            max={data.today}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
          <button
            className="btn btn-ghost btn-circle size-8 min-h-0 shrink-0"
            disabled={isToday}
            onClick={() => setDate(shiftDate(data.date, 1))}
            aria-label="后一天"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        {!isToday && (
          <button
            className="tile h-10 shrink-0 rounded-full bg-primary/20 px-3 text-xs font-bold text-ink-primary"
            onClick={() => setDate(data.today)}
          >
            今天
          </button>
        )}
      </div>

      {/* 概览：一行四格，不随筛选变化 */}
      <section
        aria-label={isToday ? "今日概览" : "当日概览"}
        className="surface mb-2 grid shrink-0 grid-cols-4 divide-x divide-line-soft rounded-2xl py-1"
      >
        <StatCell
          icon={<Baby className="size-3" strokeWidth={2.4} />}
          label="母乳"
          value={<CountUp value={data.stats.breastCount} />}
          unit="次"
          detail={`共 ${fmtDurationMin(data.stats.breastSeconds)}`}
          tone="primary"
        />
        <StatCell
          icon={<Milk className="size-3" strokeWidth={2.4} />}
          label="奶瓶"
          value={<CountUp value={data.stats.bottleCount} />}
          unit="次"
          detail={`共 ${data.stats.bottleMl}ml`}
          tone="secondary"
        />
        <StatCell
          icon={<Moon className="size-3" strokeWidth={2.4} />}
          label="睡眠"
          value={fmtDurationMin(data.stats.sleepSeconds)}
          detail="累计"
          tone="info"
        />
        <StatCell
          icon={<Toilet className="size-3" strokeWidth={2.4} />}
          label="便便"
          value={<CountUp value={data.stats.stoolCount} />}
          unit="次"
          detail={isToday ? "今日" : "当日"}
          tone="accent"
        />
      </section>

      {/* 四个固定入口：与上方统计四列对齐，顺序一致 */}
      <div className="mb-2 grid shrink-0 grid-cols-4 px-[1.5px]">
        <ActionTile
          label="母乳"
          icon={<Baby className="size-4" strokeWidth={2.4} />}
          tone="primary"
          disabled={busy || !!active?.exists}
          onClick={() => setModal({ type: "startFeeding" })}
        />
        <ActionTile
          label="奶瓶"
          icon={<Milk className="size-4" strokeWidth={2.4} />}
          tone="secondary"
          onClick={() => setModal({ type: "bottle" })}
        />
        <ActionTile
          label="睡眠"
          icon={<Moon className="size-4" strokeWidth={2.4} />}
          tone="info"
          disabled={busy || !!activeSleep?.exists}
          onClick={() => setModal({ type: "startSleep" })}
        />
        <ActionTile
          label="便便"
          icon={<Toilet className="size-4" strokeWidth={2.4} />}
          tone="accent"
          onClick={() => setModal({ type: "stool" })}
        />
      </div>

      {/* 类型筛选：默认全部，单选 */}
      <div className="mb-2 shrink-0">
        <SegmentedControl<Filter>
          ariaLabel="按类型筛选"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "全部" },
            { value: "breast", label: "母乳" },
            { value: "bottle", label: "奶瓶" },
            { value: "stool", label: "便便" },
            { value: "sleep", label: "睡眠" },
          ]}
        />
      </div>

      {/* 时间线：页面固定，只有这一块上下滚动 */}
      <section className="flex min-h-0 flex-1 flex-col">
        <div
          ref={timelineRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          {filteredEntries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
              <span className="mb-3 grid size-11 place-items-center rounded-full border-[1.5px] border-line bg-primary/20 text-ink-primary">
                <Sparkles className="size-5" strokeWidth={2.2} />
              </span>
              <p className="text-sm font-bold">
                {entries.length === 0
                  ? isToday
                    ? "今天还没有记录"
                    : "这一天还没有记录"
                  : "这个分类还没有记录"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {entries.length === 0
                  ? "从上面的按钮开始，第一条记录会出现在这里。"
                  : "换个分类，或者从上面的按钮添加一条。"}
              </p>
            </div>
          ) : (
            <ul className="py-1">
              {filteredEntries.map((e) => e.node)}
            </ul>
          )}
        </div>
      </section>

      {/* 常驻计时条：放在底部正常流里，页面不滚动也不会互相遮挡 */}
      {(activeSleep?.exists || active?.exists) && (
        <div className="shrink-0 space-y-1.5 pt-2">
          {activeSleep?.exists && (
            <SleepBar
              activeSleep={activeSleep}
              liveElapsed={sleepLiveElapsed}
              onWake={handleSleepWake}
              busy={busy}
            />
          )}
          {active?.exists && (
            <ActiveBar active={active} nowMs={nowMs} anchor={anchor} onAction={handleActive} busy={busy} />
          )}
        </div>
      )}

      {/* 错误提示 */}
      {toast && (
        <div className="toast toast-top toast-center z-50">
          <div
            role="alert"
            className={`alert rounded-2xl text-sm shadow-lg ${toast.kind === "error" ? "alert-error" : "alert-warning"}`}
          >
            {toast.kind === "error" ? (
              <AlertCircle className="size-4" />
            ) : (
              <AlertTriangle className="size-4" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* 弹窗 */}
      {modal?.type === "startFeeding" && (
        <StartFeedingModal
          busy={busy}
          onClose={() => setModal(null)}
          onStart={(side) => {
            setModal(null);
            run(() => api("/api/active", { method: "POST", body: JSON.stringify({ action: "start", side }) }));
          }}
          onManual={() => setModal({ type: "manualFeeding" })}
        />
      )}
      {modal?.type === "bottle" && (
        <BottleModal onClose={() => setModal(null)} onSaved={refresh} />
      )}
      {modal?.type === "editBottle" && editingBottle && (
        <BottleModal initial={editingBottle} onClose={() => setModal(null)} onSaved={refresh} />
      )}
      {modal?.type === "stool" && (
        <StoolModal onClose={() => setModal(null)} onSaved={refresh} />
      )}
      {modal?.type === "editStool" && editingStool && (
        <StoolModal initial={editingStool} onClose={() => setModal(null)} onSaved={refresh} />
      )}
      {modal?.type === "manualFeeding" && (
        <ManualFeedingModal onClose={() => setModal(null)} onSaved={refresh} />
      )}
      {modal?.type === "editFeeding" && editingFeeding && (
        <ManualFeedingModal initial={editingFeeding} onClose={() => setModal(null)} onSaved={refresh} />
      )}
      {modal?.type === "startSleep" && (
        <StartSleepModal
          busy={busy}
          onClose={() => setModal(null)}
          onStart={() => {
            setModal(null);
            handleSleepStart();
          }}
          onManual={() => setModal({ type: "manualSleep" })}
        />
      )}
      {modal?.type === "manualSleep" && (
        <SleepModal onClose={() => setModal(null)} onSaved={refresh} />
      )}
      {modal?.type === "editSleep" && editingSleep && (
        <SleepModal initial={editingSleep} onClose={() => setModal(null)} onSaved={refresh} />
      )}

      {/* 删除确认 */}
      {confirmDelete && (
        <dialog className="modal modal-open modal-middle">
          <div className="modal-box max-w-sm rounded-3xl">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-warning/20 text-warning-ink">
                <AlertTriangle className="size-4" />
              </span>
              <h3 className="text-lg font-bold">确认删除</h3>
            </div>
            <p className="py-3 text-sm text-base-content/80">
              将删除{confirmDelete.label}，删除后不可恢复。
            </p>
            <div className="modal-action">
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>
                取消
              </button>
              <button className="btn btn-error" onClick={handleDelete}>
                <Trash2 className="size-4" />
                删除
              </button>
            </div>
          </div>
          <button className="modal-backdrop" onClick={() => setConfirmDelete(null)} aria-label="关闭" />
        </dialog>
      )}
    </main>
  );
}
