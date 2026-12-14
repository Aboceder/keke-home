import { randomUUID } from "node:crypto";
import type { ActiveFeeding } from "@prisma/client";
import { barkPush } from "@/lib/bark";
import { prisma } from "@/lib/prisma";
import { MAX_SIDE_SECONDS, type ActiveState, type Side } from "@/lib/types";

/** 当前正在计时的一侧已累计的秒数（含 resume 前的累计），封顶 30 分钟 */
export function activeSideElapsed(row: ActiveFeeding): number {
  if (!row.activeSide || !row.activeSideStartedAt) return 0;
  const base = row.activeSide === "left" ? (row.leftSeconds ?? 0) : (row.rightSeconds ?? 0);
  const segment = Math.max(
    0,
    Math.floor((Date.now() - row.activeSideStartedAt.getTime()) / 1000),
  );
  return Math.min(MAX_SIDE_SECONDS, base + segment);
}

/** 两个查询入口使用相同的状态与版本，客户端按服务器秒数建立本地计时锚点。 */
export function activeState(row: ActiveFeeding | null): ActiveState {
  if (!row) {
    return {
      exists: false,
      version: null,
      startedAt: "",
      activeSide: null,
      activeSideStartedAt: null,
      leftSeconds: null,
      rightSeconds: null,
      leftDone: false,
      rightDone: false,
      elapsed: 0,
    };
  }

  return {
    exists: true,
    version: row.version,
    startedAt: row.startedAt,
    activeSide: row.activeSide as Side | null,
    activeSideStartedAt: row.activeSideStartedAt?.toISOString() ?? null,
    leftSeconds: row.leftSeconds,
    rightSeconds: row.rightSeconds,
    leftDone: row.leftDone,
    rightDone: row.rightDone,
    elapsed: activeSideElapsed(row),
  };
}

export interface AutoEndResult {
  row: ActiveFeeding | null;
  /** 本次调用是否真正完成了自动结束；只有 true 的那一次发提醒 */
  autoEnded: boolean;
  side: Side | null;
}

/**
 * 单侧累计满 30 分钟自动结束本侧（进入「切换/结束」待选择状态）。
 * 计时上限按累计秒数算，resume 后继续喂也算在同一侧里。
 * 用版本号条件更新，多个设备/轮询同时触发时只会有一个请求成功。
 */
export async function autoEndExpiredSide(
  row: ActiveFeeding | null,
  options: { notify?: boolean } = {},
): Promise<AutoEndResult> {
  if (!row || !row.activeSide || !row.activeSideStartedAt) {
    return { row, autoEnded: false, side: null };
  }

  const side = row.activeSide as Side;
  const base = side === "left" ? (row.leftSeconds ?? 0) : (row.rightSeconds ?? 0);
  const segment = Math.max(
    0,
    Math.floor((Date.now() - row.activeSideStartedAt.getTime()) / 1000),
  );
  if (base + segment < MAX_SIDE_SECONDS) {
    return { row, autoEnded: false, side: null };
  }

  // 只补到 30 分钟，避免轮询间隔或设备延迟把时长记成 30:0x
  const add = Math.max(0, MAX_SIDE_SECONDS - base);
  const data =
    side === "left"
      ? {
          leftSeconds: base + add,
          leftDone: true,
          activeSide: null,
          activeSideStartedAt: null,
        }
      : {
          rightSeconds: base + add,
          rightDone: true,
          activeSide: null,
          activeSideStartedAt: null,
        };

  const result = await prisma.activeFeeding.updateMany({
    where: { id: 1, version: row.version },
    data: { ...data, version: randomUUID() },
  });

  if (result.count !== 1) {
    // 另一个设备/定时任务已经处理过，不重复提醒
    return {
      row: await prisma.activeFeeding.findUnique({ where: { id: 1 } }),
      autoEnded: false,
      side,
    };
  }

  const updated = await prisma.activeFeeding.findUnique({ where: { id: 1 } });
  if (options.notify !== false) {
    const sideName = side === "left" ? "左侧" : "右侧";
    void barkPush(
      "母乳计时",
      `${sideName}已满 ${MAX_SIDE_SECONDS / 60} 分钟，已自动结束；记得切换另一侧或结束喂奶。`,
      "timeSensitive",
    ).catch((err) => console.error("[active-feeding] 自动结束提醒失败:", err));
  }

  return { row: updated, autoEnded: true, side };
}
