import { randomUUID } from "node:crypto";
import { Prisma, type ActiveFeeding } from "@prisma/client";
import { activeState, autoEndExpiredSide } from "@/lib/active-feeding";
import { prisma } from "@/lib/prisma";
import { nowDt } from "@/lib/time";
import { MAX_SIDE_SECONDS, type Side } from "@/lib/types";
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const SIDES: Side[] = ["left", "right"];

async function getActive() {
  return prisma.activeFeeding.findUnique({ where: { id: 1 } });
}

function err(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

function text(message: string, status = 200) {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function conflict() {
  return err("喂奶状态已变化，请根据最新状态重试", 409);
}

function createActiveFeeding(side: Side) {
  // 由唯一主键保证全局只有一条记录，避免先检查再创建的并发窗口。
  return prisma.activeFeeding.create({
    data: {
      id: 1,
      version: randomUUID(),
      startedAt: nowDt(),
      activeSide: side,
      activeSideStartedAt: new Date(),
      leftDone: side === "left",
      rightDone: side === "right",
    },
  });
}

type FinishResult =
  | { kind: "ok"; id: number }
  | { kind: "conflict" }
  | { kind: "empty" };

/** 结束整次喂奶并保存；供页面 finish 与快捷指令 toggle 共用 */
async function finishActiveFeeding(row: ActiveFeeding): Promise<FinishResult> {
  const where = { id: 1, version: row.version };
  // 若仍在计时，先把当前侧收尾
  let leftSeconds = row.leftSeconds;
  let rightSeconds = row.rightSeconds;
  if (row.activeSide && row.activeSideStartedAt) {
    const base = row.activeSide === "left" ? (row.leftSeconds ?? 0) : (row.rightSeconds ?? 0);
    const segment = Math.max(
      0,
      Math.floor((Date.now() - row.activeSideStartedAt.getTime()) / 1000),
    );
    const secs = Math.min(Math.max(0, MAX_SIDE_SECONDS - base), segment);
    // resume 后再次结束：在已累计时长上叠加本次
    if (row.activeSide === "left") leftSeconds = (row.leftSeconds ?? 0) + secs;
    else rightSeconds = (row.rightSeconds ?? 0) + secs;
  }
  if (!leftSeconds && !rightSeconds) {
    return { kind: "empty" };
  }
  const feeding = await prisma.$transaction(async (tx) => {
    // 先按版本消费计时记录，再保存结果；保存失败时删除也会回滚。
    // 新一轮喂奶有不同版本，即使仍使用 id=1，旧请求也无法将它删除。
    const removed = await tx.activeFeeding.deleteMany({ where });
    if (removed.count !== 1) return null;
    return tx.feeding.create({
      data: {
        startedAt: row.startedAt,
        leftSeconds: leftSeconds || null,
        rightSeconds: rightSeconds || null,
      },
    });
  });
  return feeding ? { kind: "ok", id: feeding.id } : { kind: "conflict" };
}

export async function GET() {
  const { row } = await autoEndExpiredSide(await getActive());
  return Response.json(activeState(row));
}

/**
 * action:
 * - start  {side}            开始喂奶（某侧开始计时）
 * - endSide                    结束本侧（进入「继续/切换/结束」待选择状态）
 * - resume {side}            反悔：继续喂已结束的那侧（时长累计）
 * - switch {side}            切换到另一侧并计时
 * - finish                     结束喂奶，保存整条母乳记录
 * - toggle {side}            快捷指令用：目标侧计时中则结束并保存；未开始则开始该侧；
 *                             另一侧计时中则收尾并切到该侧（左右对称）
 * 除 start/toggle 外均需提交查询到的 version；条件写入保证同一版本只有一次操作成功。
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    side?: string;
    version?: unknown;
  } | null;
  if (!body?.action) return err("缺少 action");
  const side = body.side as Side | undefined;

  if (body.action === "start") {
    if (!side || !SIDES.includes(side)) return err("side 必须为 left 或 right");
    try {
      const row = await createActiveFeeding(side);
      return Response.json({ ok: true, startedAt: row.startedAt });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return err("已有一条进行中的喂奶记录", 409);
      }
      throw error;
    }
  }

  if (body.action === "toggle") {
    if (!side || !SIDES.includes(side)) return text("side 必须为 left 或 right", 400);
    const sideName = side === "left" ? "左侧" : "右侧";
    const existing = await getActive();
    if (!existing) {
      try {
        await createActiveFeeding(side);
        return text(`${sideName}母乳开始计时`);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          return text("已有一条进行中的喂奶记录", 409);
        }
        throw error;
      }
    }
    // 目标侧正在计时：结束整次并保存
    if (existing.activeSide === side) {
      const result = await finishActiveFeeding(existing);
      if (result.kind === "conflict") return text("喂奶状态已变化，请重试", 409);
      if (result.kind === "empty") return text("至少要有一侧的时长才能保存", 400);
      return text("母乳记录已保存");
    }
    const targetSeconds = side === "left" ? (existing.leftSeconds ?? 0) : (existing.rightSeconds ?? 0);
    if (targetSeconds >= MAX_SIDE_SECONDS) return text(`${sideName}已满 30 分钟，不能再切换`, 400);
    let leftSeconds = existing.leftSeconds;
    let rightSeconds = existing.rightSeconds;
    let leftDone = existing.leftDone;
    let rightDone = existing.rightDone;
    // 把正在计时的另一侧收尾（封顶 30 分钟）
    if (existing.activeSide && existing.activeSideStartedAt) {
      const base = existing.activeSide === "left" ? (existing.leftSeconds ?? 0) : (existing.rightSeconds ?? 0);
      const segment = Math.max(
        0,
        Math.floor((Date.now() - existing.activeSideStartedAt.getTime()) / 1000),
      );
      const secs = Math.min(Math.max(0, MAX_SIDE_SECONDS - base), segment);
      if (existing.activeSide === "left") {
        leftSeconds = (existing.leftSeconds ?? 0) + secs;
        leftDone = true;
      } else {
        rightSeconds = (existing.rightSeconds ?? 0) + secs;
        rightDone = true;
      }
    }
    const result = await prisma.activeFeeding.updateMany({
      where: { id: 1, version: existing.version },
      data: {
        leftSeconds,
        rightSeconds,
        leftDone,
        rightDone,
        activeSide: side,
        activeSideStartedAt: new Date(),
        version: randomUUID(),
      },
    });
    return result.count === 1
      ? text(`已切换到${sideName}母乳，开始计时`)
      : text("喂奶状态已变化，请重试", 409);
  }

  if (!["endSide", "resume", "switch", "finish"].includes(body.action)) return err("未知 action");
  if (body.version === undefined) return err("页面已更新，请刷新页面后操作", 409);
  if (body.version !== null && typeof body.version !== "string") return err("无效的计时版本");

  const row = await getActive();
  if (!row || row.version !== body.version) return conflict();

  // 单侧累计满 30 分钟：先自动结束，再处理本次操作。
  // 自动结束会换版本，所以除 endSide 外的请求需要让客户端刷新后重试。
  const auto = await autoEndExpiredSide(row, { notify: false });
  if (auto.autoEnded) {
    if (body.action === "endSide") return Response.json({ ok: true, autoEnded: true });
    return err("单侧已满 30 分钟，已自动结束", 409);
  }
  if (!auto.row || auto.row.version !== row.version) return conflict();

  const where = { id: 1, version: row.version };

  if (body.action === "endSide") {
    if (!row.activeSide || !row.activeSideStartedAt) {
      return err("当前没有正在计时的侧");
    }
    const base = row.activeSide === "left" ? (row.leftSeconds ?? 0) : (row.rightSeconds ?? 0);
    const segment = Math.max(
      0,
      Math.floor((Date.now() - row.activeSideStartedAt.getTime()) / 1000),
    );
    // 检查与写入之间也可能刚好跨过 30 分钟，按剩余额度封顶
    const secs = Math.min(Math.max(0, MAX_SIDE_SECONDS - base), segment);
    const data =
      row.activeSide === "left"
        ? { leftSeconds: (row.leftSeconds ?? 0) + secs, leftDone: true, activeSide: null, activeSideStartedAt: null }
        : { rightSeconds: (row.rightSeconds ?? 0) + secs, rightDone: true, activeSide: null, activeSideStartedAt: null };
    const result = await prisma.activeFeeding.updateMany({ where, data: { ...data, version: randomUUID() } });
    return result.count === 1 ? Response.json({ ok: true }) : conflict();
  }

  if (body.action === "resume") {
    if (!side || !SIDES.includes(side)) return err("side 必须为 left 或 right");
    if (row.activeSide) return err("另一侧正在计时，请先结束本侧");
    const done = side === "left" ? row.leftDone : row.rightDone;
    if (!done) return err("该侧尚未计时过");
    const doneSeconds = side === "left" ? (row.leftSeconds ?? 0) : (row.rightSeconds ?? 0);
    if (doneSeconds >= MAX_SIDE_SECONDS) return err("该侧已满 30 分钟，不能再继续");
    const result = await prisma.activeFeeding.updateMany({
      where,
      data: { activeSide: side, activeSideStartedAt: new Date(), version: randomUUID() },
    });
    return result.count === 1 ? Response.json({ ok: true }) : conflict();
  }

  if (body.action === "switch") {
    if (!side || !SIDES.includes(side)) return err("side 必须为 left 或 right");
    if (row.activeSide) return err("另一侧正在计时，请先结束本侧");
    const targetDone = side === "left" ? row.leftDone : row.rightDone;
    if (targetDone) return err("该侧已计时过，不能再切换");
    const result = await prisma.activeFeeding.updateMany({
      where,
      data: { activeSide: side, activeSideStartedAt: new Date(), version: randomUUID() },
    });
    return result.count === 1 ? Response.json({ ok: true }) : conflict();
  }

  if (body.action === "finish") {
    const result = await finishActiveFeeding(row);
    if (result.kind === "conflict") return conflict();
    if (result.kind === "empty") return err("至少要有一侧的时长才能保存");
    return Response.json({ ok: true, id: result.id });
  }

  return err("未知 action");
}
