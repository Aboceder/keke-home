"use client";

import { GrowthModal } from "@/components/RecordModals";
import { LineChart } from "@/components/LineChart";
import type { LinePoint } from "@/components/LineChart";
import { PullToRefreshIndicator, usePullToRefresh } from "@/components/PullToRefresh";
import { api } from "@/lib/client";
import { ageTextAt, fmtDelta, fmtNum } from "@/lib/growth";
import type { GrowthRecord } from "@/lib/types";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Plus,
  Ruler,
  Scale,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

interface GrowthData {
  birthDate: string | null;
  rows: GrowthRecord[];
}

function fetchGrowth(): Promise<GrowthData> {
  return api<GrowthData>("/api/growth");
}

type Field = "weightJin" | "heightCm";

/** 某条记录相对「上一次有该字段数值的记录」的增量；没有上一次时返回 null */
function deltaAt(rows: GrowthRecord[], index: number, field: Field): number | null {
  const current = rows[index][field];
  if (current == null) return null;
  for (let i = index + 1; i < rows.length; i++) {
    const prev = rows[i][field];
    if (prev != null) return current - prev;
  }
  return null;
}

/** 最近一次有该字段数值的记录（rows 按日期倒序，所以就是第一个有值的） */
function latestWith(rows: GrowthRecord[], field: Field): { value: number; delta: number | null } | null {
  const i = rows.findIndex((r) => r[field] != null);
  if (i < 0) return null;
  return { value: rows[i][field]!, delta: deltaAt(rows, i, field) };
}

function fmtDate(d: string): string {
  return `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日`;
}

/** 图表点：按日期升序，跳过缺测的记录 */
function pointsFor(rows: GrowthRecord[], field: Field, unit: string): LinePoint[] {
  return [...rows]
    .reverse()
    .filter((r) => r[field] != null)
    .map((r) => ({
      date: r.date,
      value: r[field]!,
      tip: `${fmtDate(r.date)}：${fmtNum(r[field]!)} ${unit}`,
    }));
}

/** 图表卡片：标题 + 最新值/增量 + 折线图 */
function ChartCard({
  title,
  subtitle,
  icon,
  tone,
  unit,
  colorVar,
  points,
  latest,
  domain,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  tone: string;
  unit: string;
  colorVar: string;
  points: LinePoint[];
  latest: { value: number; delta: number | null } | null;
  domain?: { start: string; end: string };
}) {
  return (
    <section className="surface rounded-3xl p-4">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`grid size-8 shrink-0 place-items-center rounded-xl ${tone}`}>{icon}</span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">{title}</h2>
            <p className="truncate text-[11px] text-muted">{subtitle}</p>
          </div>
        </div>
        {latest && (
          <div className="shrink-0 text-right">
            <p className="font-digits text-lg leading-none font-bold">
              {fmtNum(latest.value)}{" "}
              <span className="text-xs font-normal text-muted">{unit}</span>
            </p>
            {latest.delta != null && (
              <p className="mt-1 text-[11px] text-muted">较上次 {fmtDelta(latest.delta)}</p>
            )}
          </div>
        )}
      </div>
      {points.length > 0 ? (
        <LineChart points={points} unit={unit} colorVar={colorVar} domain={domain} />
      ) : (
        <p className="py-10 text-center text-sm text-muted">还没有{title}记录</p>
      )}
    </section>
  );
}

export default function GrowthPage() {
  const [data, setData] = useState<GrowthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ id: number } | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<GrowthRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const confirmRef = useRef<HTMLDialogElement>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await fetchGrowth());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    }
  }, []);

  const pull = usePullToRefresh(refresh);

  // 成长数据变化少：进入页面、窗口聚焦/可见或下拉刷新时读取，不做高频轮询
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirmDelete) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [confirmDelete]);

  useEffect(() => {
    let alive = true;
    fetchGrowth()
      .then((d) => {
        if (alive) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "加载失败");
      });
    return () => {
      alive = false;
    };
  }, []);

  async function handleDelete() {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setConfirmDelete(null);
    setBusy(true);
    try {
      await api(`/api/growth/${target.id}`, { method: "DELETE" });
      await refresh();
    } catch (e) {
      setToast(e instanceof Error ? e.message : "删除失败");
      setTimeout(() => setToast(null), 3500);
    } finally {
      setBusy(false);
    }
  }

  const rows = data?.rows ?? [];
  const editing = modal && modal !== "new" ? rows.find((r) => r.id === modal.id) : undefined;
  const weightPoints = pointsFor(rows, "weightJin", "斤");
  const heightPoints = pointsFor(rows, "heightCm", "cm");
  // 两张图共用完整记录日期范围，缺测日期也会保留在横轴上
  const domain =
    rows.length > 0 ? { start: rows.at(-1)!.date, end: rows[0].date } : undefined;

  return (
    <main className="mx-auto max-w-xl px-4 pt-5 pb-10 sm:pt-6">
      <PullToRefreshIndicator distance={pull.distance} refreshing={pull.refreshing} />

      <header className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Link
          href="/"
          className="btn btn-ghost btn-circle size-9 min-h-0 justify-self-start sm:size-10"
          aria-label="返回首页"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 text-center">
          <h1 className="text-lg font-bold tracking-tight">成长记录</h1>
          <p className="text-[11px] text-muted">身高与体重的成长曲线</p>
        </div>
        <button
          className="btn btn-primary btn-sm shrink-0 justify-self-end rounded-full pr-3 pl-2.5"
          onClick={() => setModal("new")}
        >
          <Plus className="size-4" />
          记录
        </button>
      </header>

      {error && (
        <div role="alert" className="alert alert-error mb-4 rounded-2xl">
          <AlertCircle className="size-5" />
          <span>{error}</span>
          <button className="btn btn-sm" onClick={() => void refresh()}>
            重试
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-60 animate-pulse rounded-3xl bg-base-200/70" />
          ))}
        </div>
      )}

      {data && (
        <div className="space-y-3">
          {/* 两张图共用真实日期横轴，上下对齐可直接对照 */}
          <ChartCard
            title="体重"
            subtitle="最近一次测量"
            icon={<Scale className="size-4" />}
            tone="bg-secondary/14 text-ink-secondary"
            unit="斤"
            colorVar="var(--color-secondary)"
            points={weightPoints}
            latest={latestWith(rows, "weightJin")}
            domain={domain}
          />
          <ChartCard
            title="身高"
            subtitle="最近一次测量"
            icon={<Ruler className="size-4" />}
            tone="bg-info/14 text-ink-info"
            unit="cm"
            colorVar="var(--color-info)"
            points={heightPoints}
            latest={latestWith(rows, "heightCm")}
            domain={domain}
          />

          {/* 记录列表：默认收起，避免长历史压住页面；展开后按日期倒序 */}
          {rows.length === 0 ? (
            <div className="surface rounded-3xl px-6 py-10 text-center">
              <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-primary/12 text-ink-primary">
                <Sparkles className="size-5" />
              </span>
              <p className="text-sm font-medium">还没有成长记录</p>
              <p className="mt-1 text-xs text-muted">点右上角「记录」，记下第一次身高体重。</p>
            </div>
          ) : (
            <section className="surface overflow-hidden rounded-3xl">
              <button
                type="button"
                className="flex w-full items-center justify-between px-4 py-3.5 text-left transition-colors hover:bg-base-200/50"
                aria-expanded={listOpen}
                aria-controls="growth-record-list"
                onClick={() => setListOpen((open) => !open)}
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  全部记录
                  <span className="badge badge-xs badge-soft badge-primary font-digits">
                    {rows.length}
                  </span>
                </span>
                {listOpen ? (
                  <ChevronUp className="size-4 text-muted" />
                ) : (
                  <ChevronDown className="size-4 text-muted" />
                )}
              </button>
              {listOpen && (
                <ul
                  id="growth-record-list"
                  className="divide-y divide-base-300/40 border-t border-base-300/40"
                >
                  {rows.map((r, i) => {
                    const weightDelta = deltaAt(rows, i, "weightJin");
                    const heightDelta = deltaAt(rows, i, "heightCm");
                    const age = data.birthDate ? ageTextAt(data.birthDate, r.date) : null;
                    return (
                      <li
                        key={r.id}
                        className="flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors hover:bg-base-200/60"
                        onClick={() => setModal({ id: r.id })}
                      >
                        <div className="w-16 shrink-0">
                          <p className="font-digits text-sm font-semibold">{fmtDate(r.date)}</p>
                          {age && <p className="mt-0.5 text-[11px] text-muted">{age}</p>}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            {r.weightJin != null && (
                              <span className="font-digits text-sm">
                                {fmtNum(r.weightJin)}
                                <span className="text-[11px] text-muted"> 斤</span>
                                {weightDelta != null && (
                                  <span className="ml-1 text-[11px] text-muted">
                                    {fmtDelta(weightDelta)}
                                  </span>
                                )}
                              </span>
                            )}
                            {r.heightCm != null && (
                              <span className="font-digits text-sm">
                                {fmtNum(r.heightCm)}
                                <span className="text-[11px] text-muted"> cm</span>
                                {heightDelta != null && (
                                  <span className="ml-1 text-[11px] text-muted">
                                    {fmtDelta(heightDelta)}
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                          {r.note && <p className="truncate text-xs text-muted">{r.note}</p>}
                        </div>
                        <button
                          className="btn btn-ghost btn-circle btn-sm -mr-1 shrink-0 text-base-content/40 transition hover:text-error"
                          aria-label="删除"
                          title="删除"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDelete(r);
                          }}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>
      )}

      {toast && (
        <div className="toast toast-top toast-center z-50">
          <div role="alert" className="alert alert-error rounded-2xl text-sm shadow-lg">
            <AlertCircle className="size-4" />
            <span>{toast}</span>
          </div>
        </div>
      )}

      {modal === "new" && <GrowthModal onClose={() => setModal(null)} onSaved={refresh} />}
      {editing && <GrowthModal initial={editing} onClose={() => setModal(null)} onSaved={refresh} />}

      {confirmDelete && (
        <dialog
          ref={confirmRef}
          className="modal modal-bottom sm:modal-middle"
          onClose={() => setConfirmDelete(null)}
        >
          <div className="modal-box max-w-sm rounded-t-3xl sm:rounded-3xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-base-300 sm:hidden" aria-hidden />
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-warning/20 text-warning-ink">
                <AlertTriangle className="size-4" />
              </span>
              <h3 className="text-lg font-bold">确认删除</h3>
            </div>
            <p className="py-3 text-sm text-base-content/80">
              将删除 {fmtDate(confirmDelete.date)} 的成长记录
              {confirmDelete.weightJin != null && `（${fmtNum(confirmDelete.weightJin)} 斤）`}
              ，删除后不可恢复。
            </p>
            <div className="modal-action">
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>
                取消
              </button>
              <button className="btn btn-error" disabled={busy} onClick={handleDelete}>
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
