"use client";

import { BarChart } from "@/components/BarChart";
import type { ChartSeries } from "@/components/BarChart";
import { api, fmtDurationMin } from "@/lib/client";
import { ArrowLeft, Baby, Milk, Moon, Toilet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

interface DayStat {
  date: string;
  breastSeconds: number;
  bottleMl: number;
  formulaMl: number;
  breastBottleMl: number;
  stoolCount: number;
  sleepSeconds: number; // 落在当天的实际睡眠时长（跨天按重叠拆分）
}

const RANGES = [7, 14, 30];

function fmtDate(d: string): string {
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
}

/** 统计卡片：标题、合计与图表共用一套间距和层级 */
function ChartSection({
  title,
  subtitle,
  icon,
  tone,
  total,
  legend,
  note,
  children,
}: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  tone: string;
  total: string;
  legend?: ReactNode;
  note?: string;
  children: ReactNode;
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
        <div className="shrink-0 text-right">
          <p className="font-digits text-base leading-none font-bold">{total}</p>
          <p className="mt-1 text-[11px] text-muted">合计</p>
        </div>
      </div>
      {legend}
      {children}
      {note && <p className="mt-1 px-0.5 text-[11px] text-muted">{note}</p>}
    </section>
  );
}

export default function StatsPage() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<DayStat[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ days: number; data: DayStat[] }>(`/api/stats?days=${days}`)
      .then((r) => {
        if (alive) setData(r.data);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "加载失败");
      });
    return () => {
      alive = false;
    };
  }, [days]);

  const breastTotalSeconds = data ? data.reduce((s, d) => s + d.breastSeconds, 0) : 0;
  const bottleTotalMl = data ? data.reduce((s, d) => s + d.bottleMl, 0) : 0;
  const stoolTotal = data ? data.reduce((s, d) => s + d.stoolCount, 0) : 0;
  const sleepTotalSeconds = data ? data.reduce((s, d) => s + d.sleepSeconds, 0) : 0;

  const labels = data ? data.map((d) => fmtDate(d.date)) : [];
  const breastSeries: ChartSeries[] = data
    ? [{ name: "母乳", colorVar: "var(--color-primary)", values: data.map((d) => d.breastSeconds) }]
    : [];
  const bottleSeries: ChartSeries[] = data
    ? [
        { name: "奶粉", colorVar: "var(--color-secondary)", values: data.map((d) => d.formulaMl) },
        { name: "母乳", colorVar: "var(--color-primary)", values: data.map((d) => d.breastBottleMl) },
      ]
    : [];
  const stoolSeries: ChartSeries[] = data
    ? [{ name: "便便", colorVar: "var(--color-accent)", values: data.map((d) => d.stoolCount) }]
    : [];
  const sleepSeries: ChartSeries[] = data
    ? [{ name: "睡眠", colorVar: "var(--color-info)", values: data.map((d) => d.sleepSeconds) }]
    : [];

  return (
    <main className="mx-auto max-w-xl px-4 pt-5 pb-10 sm:pt-6">
      <header className="mb-4 flex items-center justify-between gap-2">
        <Link
          href="/"
          className="btn btn-ghost btn-circle size-9 min-h-0 sm:size-10"
          aria-label="返回首页"
        >
          <ArrowLeft className="size-5" />
        </Link>
        <div className="min-w-0 text-center">
          <h1 className="text-lg font-bold tracking-tight">综合统计</h1>
          <p className="text-[11px] text-muted">喂养、便便与睡眠趋势</p>
        </div>
        <span aria-hidden className="size-9 shrink-0 sm:size-10" />
      </header>

      {/* 范围切换 */}
      <div className="mb-4 flex gap-1 rounded-full bg-base-200/70 p-1 ring-1 ring-base-300/40">
        {RANGES.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={days === n}
            className={`min-h-10 flex-1 rounded-full px-2 text-xs font-medium transition ${
              days === n
                ? "bg-base-100 text-base-content shadow-sm ring-1 ring-base-300/50"
                : "text-muted hover:text-base-content"
            }`}
            onClick={() => setDays(n)}
          >
            近{n}天
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="alert alert-error rounded-2xl mb-4">
          <span>{error}</span>
        </div>
      )}

      {!data && !error && (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-3xl bg-base-200/70" />
          ))}
        </div>
      )}

      {data && (
        <div className="space-y-3">
          <ChartSection
            title="母乳时长"
            subtitle="每天累计时长"
            icon={<Baby className="size-4" />}
            tone="bg-primary/12 text-ink-primary"
            total={fmtDurationMin(breastTotalSeconds)}
          >
            <BarChart labels={labels} series={breastSeries} format={(v) => fmtDurationMin(v)} />
          </ChartSection>

          <ChartSection
            title="奶瓶喂养量"
            subtitle="奶粉与母乳瓶喂"
            icon={<Milk className="size-4" />}
            tone="bg-secondary/14 text-ink-secondary"
            total={`${bottleTotalMl} ml`}
            legend={
              <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-[11px] text-muted">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-secondary" />
                  奶粉
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-primary" />
                  母乳
                </span>
              </div>
            }
          >
            <BarChart labels={labels} series={bottleSeries} format={(v) => `${v} ml`} />
          </ChartSection>

          <ChartSection
            title="便便次数"
            subtitle="每天记录次数"
            icon={<Toilet className="size-4" />}
            tone="bg-accent/18 text-ink-accent"
            total={`${stoolTotal} 次`}
          >
            <BarChart labels={labels} series={stoolSeries} format={(v) => `${v} 次`} />
          </ChartSection>

          <ChartSection
            title="睡眠时长"
            subtitle="按重叠拆分到每天"
            icon={<Moon className="size-4" />}
            tone="bg-info/14 text-ink-info"
            total={fmtDurationMin(sleepTotalSeconds)}
            note="跨天的睡眠按天拆开计入"
          >
            <BarChart
              labels={labels}
              series={sleepSeries}
              format={(v) => fmtDurationMin(v)}
              marginLeft={48}
            />
          </ChartSection>
        </div>
      )}
    </main>
  );
}
