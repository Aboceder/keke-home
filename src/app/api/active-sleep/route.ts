import { randomUUID } from "node:crypto";
import { Prisma, type ActiveSleep } from "@prisma/client";
import { activeSleepState } from "@/lib/active-sleep";
import { prisma } from "@/lib/prisma";
import { MAX_SLEEP_SECONDS, sleepSeconds } from "@/lib/sleep";
import { nowDt } from "@/lib/time";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

function err(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

function text(message: string, status = 200) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function conflict() {
  return err("睡眠状态已变化，请根据最新状态重试", 409);
}

type WakeResult =
  | { kind: "ok"; id: number; endedAt: string; warning?: string }
  | { kind: "discarded" }
  | { kind: "conflict" };

/** 结束睡眠并保存；供页面 wake 与快捷指令 toggle 共用 */
async function wakeSleep(row: ActiveSleep): Promise<WakeResult> {
  const where = { id: 1, version: row.version };
  // 用落库后的墙上时间算时长，保证与后续校验、编辑看到的是同一个值
  const endedAt = nowDt();
  const recorded = sleepSeconds(row.startedAt, endedAt);

  // 不足 1 分钟按误触处理：清掉计时但不落记录。
  // 否则会存下 0 秒的记录，而「醒来必须晚于入睡」的校验会让它连编辑都保存不了。
  if (recorded < 60) {
    const removed = await prisma.activeSleep.deleteMany({ where });
    if (removed.count !== 1) return { kind: "conflict" };
    return { kind: "discarded" };
  }

  const sleep = await prisma.$transaction(async (tx) => {
    // 先按版本消费计时记录，再保存结果；保存失败时删除也会回滚。
    const removed = await tx.activeSleep.deleteMany({ where });
    if (removed.count !== 1) return null;
    return tx.sleep.create({ data: { startedAt: row.startedAt, endedAt } });
  });
  if (!sleep) return { kind: "conflict" };

  // 计时路径不拦截超长睡眠（拦了会留下一条无法结束的计时），只回传警告让页面提示核对
  const warning =
    recorded > MAX_SLEEP_SECONDS
      ? `这段睡眠 ${Math.round(recorded / 3600)} 小时，超过 ${MAX_SLEEP_SECONDS / 3600} 小时，请核对是否忘记点醒来`
      : undefined;
  return { kind: "ok", id: sleep.id, endedAt, warning };
}

function createActiveSleep() {
  // 由唯一主键保证全局只有一条记录，避免先检查再创建的并发窗口。
  return prisma.activeSleep.create({
    data: { id: 1, version: randomUUID(), startedAt: nowDt(), startedAtMs: new Date() },
  });
}

export async function GET() {
  return Response.json(activeSleepState(await prisma.activeSleep.findUnique({ where: { id: 1 } })));
}

/**
 * 开始 / 结束睡眠。
 * - start        开始睡觉（无需 version）
 * - wake         结束睡眠并保存一段记录
 * - toggle       快捷指令用：无进行中睡眠则开始，有则结束并保存（无需 version）
 * wake 需提交查询到的 version；条件写入保证同一版本只有一次操作成功。
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    version?: unknown;
  } | null;
  if (!body?.action) return err("缺少 action");

  if (body.action === "start") {
    try {
      const row = await createActiveSleep();
      return Response.json({ ok: true, startedAt: row.startedAt });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return err("已经有一段进行中的睡眠", 409);
      }
      throw error;
    }
  }

  if (body.action === "toggle") {
    const existing = await prisma.activeSleep.findUnique({ where: { id: 1 } });
    if (!existing) {
      try {
        await createActiveSleep();
        return text("开始记录睡眠");
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          return text("已经有一段进行中的睡眠", 409);
        }
        throw error;
      }
    }
    const result = await wakeSleep(existing);
    if (result.kind === "conflict") return text("睡眠状态已变化，请重试", 409);
    if (result.kind === "discarded") return text("睡眠不足 1 分钟，未保存");
    return text(result.warning ? `睡眠记录已保存（${result.warning}）` : "睡眠记录已保存");
  }

  if (body.action !== "wake") return err("未知 action");
  if (body.version === undefined) return err("页面已更新，请刷新页面后操作", 409);
  if (body.version !== null && typeof body.version !== "string") return err("无效的计时版本");

  const row = await prisma.activeSleep.findUnique({ where: { id: 1 } });
  if (!row || row.version !== body.version) return conflict();

  const result = await wakeSleep(row);
  if (result.kind === "conflict") return conflict();
  if (result.kind === "discarded") return Response.json({ ok: true, discarded: true });
  return Response.json({ ok: true, id: result.id, endedAt: result.endedAt, warning: result.warning });
}