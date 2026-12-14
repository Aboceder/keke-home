import { activeState, autoEndExpiredSide } from "@/lib/active-feeding";
import { activeSleepState, wakeState } from "@/lib/active-sleep";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const [activeRow, activeSleep, lastSleep] = await Promise.all([
    prisma.activeFeeding.findUnique({ where: { id: 1 } }),
    prisma.activeSleep.findUnique({ where: { id: 1 } }),
    prisma.sleep.findFirst({ orderBy: { endedAt: "desc" }, select: { endedAt: true } }),
  ]);

  // 轮询时顺手检查单侧是否已满 30 分钟：有客户端在线时最多延迟 2 秒
  const { row: active } = await autoEndExpiredSide(activeRow);

  return Response.json({
    active: activeState(active),
    activeSleep: activeSleepState(activeSleep),
    wake: wakeState(activeSleep, lastSleep),
  });
}
