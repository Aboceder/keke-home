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
        className="overflow-hidden rounded-3xl bg-primary text-primary-content shadow-[0_18px_40px_-18px_rgba(53,107,77,0.55)]"
      >
        <div className="flex items-center gap-3 p-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/15">
            <Baby className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-xs font-medium opacity-85">
              <span className="breathing-dot size-2 rounded-full bg-current" />
              母乳 · {SIDE_NAME[active.activeSide]}计时中
              <span className="ml-auto text-[10px] font-normal opacity-75">
                满 {MAX_SIDE_SECONDS / 60} 分钟自动结束
              </span>
            </p>
            <p className="font-digits text-3xl leading-none font-bold">{fmtClock(liveElapsed)}</p>
          </div>
          <button
            className="btn btn-sm shrink-0 border-0 bg-white/15 text-primary-content hover:bg-white/25"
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
      className="overflow-hidden rounded-3xl bg-warning text-warning-content shadow-lg ring-1 ring-warning/40"
    >
      <div className="flex flex-wrap items-center gap-2 p-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/30">
          <AlertTriangle className="size-4" />
        </span>
        <p className="min-w-0 flex-1 text-sm font-bold">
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
                <button className="btn btn-sm" disabled={busy} onClick={() => onAction("resume", "left")}>
                  继续左
                </button>
              )}
              {!rightMaxed && (
                <button className="btn btn-sm" disabled={busy} onClick={() => onAction("resume", "right")}>
                  继续右
                </button>
              )}
            </>
          ) : (
            doneSide &&
            !doneMaxed && (
              <button className="btn btn-sm" disabled={busy} onClick={() => onAction("resume", doneSide)}>
                继续
              </button>
            )
          )}
          {switchTarget && (
            <button
              className="btn btn-sm"
              disabled={busy}
              onClick={() => onAction("switch", switchTarget)}
            >
              切换{SIDE_NAME[switchTarget]}
            </button>
          )}
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => onAction("finish")}>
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
    <div role="alert" className="overflow-hidden rounded-3xl bg-info text-info-content shadow-lg">
      <div className="flex items-center gap-3 p-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/25">
          <Moon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-xs font-medium opacity-85">
            <span className="breathing-dot size-2 rounded-full bg-current" />
            睡眠 · {activeSleep.startedAt.slice(11)} 开始
          </p>
          <p className="font-digits text-3xl leading-none font-bold">{fmtClock(liveElapsed)}</p>
        </div>
        <button
          className="btn btn-sm shrink-0 border-0 bg-white/30 text-info-content hover:bg-white/45"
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
      className="log-row flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-base-200/60"
      onClick={onEdit}
    >
      <span className="font-digits w-10 shrink-0 text-right text-xs font-semibold text-base-content/70">
        {time}
      </span>
      <span aria-hidden className="log-rail">
        <span className={`log-dot ${dotClass}`} />
      </span>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-medium ${labelClass}`}>
          {icon}
          {badge}
        </span>
        <p className="min-w-0 truncate text-sm font-medium">{title}</p>
        {note && (
          <span
            className="min-w-0 max-w-[45%] shrink-0 truncate text-[11px] text-muted"
            title={note}
          >
            · {note}
          </span>
        )}
      </div>
      <button
        className="btn btn-ghost btn-circle btn-sm -mr-1 shrink-0 text-base-content/40 transition hover:text-error"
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
  primary: "bg-primary/12 text-ink-primary ring-primary/20 hover:bg-primary/18",
  secondary: "bg-secondary/14 text-ink-secondary ring-secondary/20 hover:bg-secondary/20",
  accent: "bg-accent/18 text-ink-accent ring-accent/25 hover:bg-accent/25",
  info: "bg-info/14 text-ink-info ring-info/20 hover:bg-info/20",
} as const;

const STAT_TONES = {
  primary: "bg-primary/12 text-ink-primary",
  secondary: "bg-secondary/14 text-ink-secondary",
  accent: "bg-accent/18 text-ink-accent",
  info: "bg-info/14 text-ink-info",
} as const;

type Tone = keyof typeof TONES;

function StatTile({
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
    <div className="surface rounded-2xl px-3 py-3">
      <div className="flex items-center gap-1.5">
        <span className={`grid size-6 place-items-center rounded-lg ${STAT_TONES[tone]}`}>
          {icon}
        </span>
        <span className="text-xs font-medium text-muted">{label}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="font-digits text-2xl leading-none font-bold">{value}</span>
        {unit && <span className="text-[11px] text-muted">{unit}</span>}
      </div>
      <p className="mt-1 truncate text-[11px] text-muted">{detail}</p>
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
      className={`flex h-[78px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl ring-1 ring-inset transition duration-200 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100 ${TONES[tone]}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="grid size-8 place-items-center">{icon}</span>
      <span className="text-xs font-semibold">{label}</span>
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
  });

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
      <main className="mx-auto flex min-h-svh max-w-xl items-center justify-center px-4">
        {loadErrorNotice || <span role="status" aria-label="正在加载记录" className="loading loading-spinner loading-lg" />}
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
          icon={<Baby className="size-3" />}
          badge="母乳"
          labelClass="text-ink-primary"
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
          icon={<Milk className="size-3" />}
          badge="奶瓶"
          labelClass="text-ink-secondary"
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
          icon={<Toilet className="size-3" />}
          badge="便便"
          labelClass="text-ink-accent"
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
          icon={<Moon className="size-3" />}
          badge="睡眠"
          labelClass="text-ink-info"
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
  const bothBars = !!activeSleep?.exists && !!active?.exists;

  return (
    <main className={`mx-auto max-w-xl px-4 pt-5 sm:pt-6 ${bothBars ? "pb-56" : "pb-40"}`}>
      <PullToRefreshIndicator distance={pull.distance} refreshing={pull.refreshing} />
      {loadErrorNotice && <div className="mb-4">{loadErrorNotice}</div>}

      {/* 顶栏：头像 + 标题 + 功能入口 */}
      <header className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/duofu.gif"
            alt="可可"
            className="size-10 shrink-0 rounded-2xl object-cover ring-1 ring-base-300/60 shadow-sm sm:size-11"
          />
          <div className="min-w-0">
            <h1 className="relative inline-block max-w-full text-lg font-bold tracking-tight sm:text-xl">
              <span className="block truncate">可可的喂养台</span>
              <span
                aria-hidden
                className="absolute inset-x-0 -bottom-0.5 h-1 rounded-full bg-gradient-to-r from-primary/35 via-accent/40 to-secondary/35"
              />
            </h1>
            <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
              <Sprout className="size-3 text-ink-primary" />
              {data.ageDays != null ? `第 ${data.ageDays} 天` : "记录每一天"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-base-100/80 p-1 ring-1 ring-base-300/50">
          <Link href="/growth" className="btn btn-ghost btn-circle size-9 min-h-0 sm:size-10" aria-label="成长记录">
            <Scale className="size-5" />
          </Link>
          <Link href="/stats" className="btn btn-ghost btn-circle size-9 min-h-0 sm:size-10" aria-label="统计">
            <BarChart3 className="size-5" />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      {/* 日期导航 */}
      <div className="mb-4 flex items-center gap-1 rounded-2xl bg-base-100/80 p-1.5 ring-1 ring-base-300/50">
        <button
          className="btn btn-ghost btn-circle btn-sm shrink-0"
          onClick={() => setDate(shiftDate(data.date, -1))}
          aria-label="前一天"
        >
          <ChevronLeft className="size-4" />
        </button>
        <input
          type="date"
          aria-label="选择日期"
          className="input input-ghost h-9 min-w-0 flex-1 bg-transparent px-1 text-center font-digits text-sm font-semibold focus:bg-base-200/60"
          value={data.date}
          max={data.today}
          onChange={(e) => e.target.value && setDate(e.target.value)}
        />
        <button
          className="btn btn-ghost btn-circle btn-sm shrink-0"
          disabled={isToday}
          onClick={() => setDate(shiftDate(data.date, 1))}
          aria-label="后一天"
        >
          <ChevronRight className="size-4" />
        </button>
        {!isToday && (
          <button
            className="btn btn-ghost btn-sm shrink-0 rounded-xl px-2 text-xs text-ink-primary"
            onClick={() => setDate(data.today)}
          >
            今天
          </button>
        )}
      </div>

      {/* 今日概览：不随筛选变化 */}
      <section className="mb-4">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold tracking-wide text-muted">今日概览</h2>
          <span className="font-digits text-[11px] text-muted">{data.stats.feedCount} 次喂养</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile
            icon={<Baby className="size-3.5" />}
            label="母乳"
            value={<CountUp value={data.stats.breastCount} />}
            unit="次"
            detail={`共 ${fmtDurationMin(data.stats.breastSeconds)}`}
            tone="primary"
          />
          <StatTile
            icon={<Milk className="size-3.5" />}
            label="奶瓶"
            value={<CountUp value={data.stats.bottleCount} />}
            unit="次"
            detail={`共 ${data.stats.bottleMl} ml`}
            tone="secondary"
          />
          <StatTile
            icon={<Moon className="size-3.5" />}
            label="睡眠"
            value={fmtDurationMin(data.stats.sleepSeconds)}
            detail="按天累计"
            tone="info"
          />
          <StatTile
            icon={<Toilet className="size-3.5" />}
            label="便便"
            value={<CountUp value={data.stats.stoolCount} />}
            unit="次"
            detail="今日记录"
            tone="accent"
          />
        </div>
      </section>

      {/* 四个固定入口：一行摆开，允许睡眠与喂养同时进行，但同类不能重复开 */}
      <div className="mb-4 grid grid-cols-4 gap-2">
        <ActionTile
          label="母乳"
          icon={<Baby className="size-4" />}
          tone="primary"
          disabled={busy || !!active?.exists}
          onClick={() => setModal({ type: "startFeeding" })}
        />
        <ActionTile
          label="奶瓶"
          icon={<Milk className="size-4" />}
          tone="secondary"
          onClick={() => setModal({ type: "bottle" })}
        />
        <ActionTile
          label="便便"
          icon={<Toilet className="size-4" />}
          tone="accent"
          onClick={() => setModal({ type: "stool" })}
        />
        <ActionTile
          label="睡眠"
          icon={<Moon className="size-4" />}
          tone="info"
          disabled={busy || !!activeSleep?.exists}
          onClick={() => setModal({ type: "startSleep" })}
        />
      </div>

      {/* 类型筛选：默认全部，单选 */}
      <div className="mb-3 flex gap-1 rounded-full bg-base-200/70 p-1 ring-1 ring-base-300/40">
        {(
          [
            ["all", "全部"],
            ["breast", "母乳"],
            ["bottle", "奶瓶"],
            ["stool", "便便"],
            ["sleep", "睡眠"],
          ] as [Filter, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            className={`min-h-10 flex-1 rounded-full px-2 text-xs font-medium transition ${
              filter === value
                ? "bg-base-100 text-base-content shadow-sm ring-1 ring-base-300/50"
                : "text-muted hover:text-base-content"
            }`}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 时间线 */}
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold tracking-wide text-muted">时间线</h2>
          <span className="font-digits text-[11px] text-muted">{filteredEntries.length} 条</span>
        </div>
        {filteredEntries.length === 0 ? (
          <div className="surface rounded-3xl px-6 py-10 text-center">
            <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-primary/12 text-ink-primary">
              <Sparkles className="size-5" />
            </span>
            <p className="text-sm font-medium">
              {entries.length === 0 ? "今天还没有记录" : "这个分类还没有记录"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {entries.length === 0
                ? "从上面的按钮开始，第一条记录会出现在这里。"
                : "换个分类，或者从上面的按钮添加一条。"}
            </p>
          </div>
        ) : (
          <ul className="surface overflow-hidden rounded-3xl">
            {filteredEntries.map((e) => e.node)}
          </ul>
        )}
      </section>

      {/* 常驻计时条：睡眠在上、喂养在下，共用一个固定容器，两条同时开着也不会互相遮挡 */}
      {(activeSleep?.exists || active?.exists) && (
        <div
          className="fixed inset-x-0 bottom-0 z-40"
          style={{ paddingBottom: "max(0.875rem, env(safe-area-inset-bottom))" }}
        >
          <div className="mx-auto max-w-xl space-y-2 px-4">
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
        <dialog className="modal modal-open modal-bottom sm:modal-middle">
          <div className="modal-box max-w-sm rounded-t-3xl sm:rounded-3xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-base-300 sm:hidden" aria-hidden />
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
