import type { ActiveOrder, FlightPlan } from '../../../shared/document';
import { vec } from '../../../shared/geometry';
import { toStationFrame } from '../../orbits/lib/dock';
import { port } from '../../orbits/model/ports';
import { FUEL_CAPACITY } from '../model/constants';
import { simulateVoyage } from '../model/voyage';

/**
 * 捕获廊港口的方案推荐：搜索等待/转移时长与制动参数——
 * 制动时机 =（廊外余量 + 廊长）/ 滑速，制动方向 = 进站滑速 + 横向补偿。
 * 每条候选都用完整仿真验证（入口进入、不穿壁、廊内相对状态达标），
 * 能首次有效锁住者按耗油择优。
 */
export function chooseApproachPlan(order: ActiveOrder, time: number): FlightPlan {
  const spec = port(order.target).dock!;
  const backoffs = [2, 8, 14];
  const glides = [3.2, 4];
  const trimYs = [-1.5, -1, -.5, 0, .5, 1, 1.5];
  let best: { plan: FlightPlan; cost: number } | null = null;
  let onTimeBest: { plan: FlightPlan; cost: number } | null = null;

  for (let wait = 0; wait <= 44; wait += 2) {
    for (let coast = 24; coast <= 92; coast += 4) {
      const onTime = time + wait + coast <= order.deadline;
      for (const backoff of backoffs) {
        for (const glide of glides) {
          const brakeLead = (backoff + spec.length) / glide;
          if (brakeLead > coast - 2) continue;
          for (const trimY of trimYs) {
            const plan: FlightPlan = {
              wait, coast, correction: vec(0, 0), guidedBrake: true,
              brakeLead, brakeTrim: vec(-glide, trimY),
            };
            const voyage = simulateVoyage({
              id: 0, order, plan, cargoIds: order.cargoIds, time, fuel: FUEL_CAPACITY,
            });
            const docked = voyage.events.some(event => event.kind === 'dock');
            if (!docked) continue;
            const last = voyage.frames.at(-1)!;
            const fuel = voyage.frames[0].fuel - last.fuel;
            // 锁住点尽量贴近锁点中心，且优先按时交付
            const lateness = Math.max(0, last.time - order.deadline);
            const cost = fuel + Math.abs(toStationFrame(order.target, last.time, last.position, last.velocity).lateral) * 3
              + lateness * 40;
            if (!best || cost < best.cost) best = { plan, cost };
            if (onTime && voyage.result === 'delivered' && (!onTimeBest || cost < onTimeBest.cost)) {
              onTimeBest = { plan, cost };
            }
          }
        }
      }
    }
  }
  return (onTimeBest ?? best)?.plan ?? {
    wait: 0, coast: 48, correction: vec(0, 0), guidedBrake: true,
    brakeLead: (8 + spec.length) / 3.2, brakeTrim: vec(-3.2, 0),
  };
}
