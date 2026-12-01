import type { ActiveOrder, Burn, FlightPlan } from '../../../shared/document';
import { add, length, rotate, scale, sub } from '../../../shared/geometry';
import { clamp } from '../../../shared/time';
import { axisPoint, dockAngle, portState } from '../../orbits';
import { port } from '../../orbits/model/ports';

export function makeBurns(order: ActiveOrder, plan: FlightPlan, time: number): Burn[] {
  const launch = time + plan.wait;
  const source = portState(order.origin, launch);
  const lead = clamp(plan.brakeLead, 0, plan.coast - 1);
  const target = port(order.target);

  if (target.dock) {
    // 捕获廊港口：转移段瞄准廊道轴线延长线上的制动点（制动时机越晚、
    // 进站滑速越大，制动点越贴近入口），制动把船速配平到该点共动速度，
    // 再叠加站体系下的方向补量（X 负值滑向锁点）
    const brakeTime = launch + plan.coast - lead;
    const glide = Math.max(0, -plan.brakeTrim.x);
    const aim = axisPoint(order.target, brakeTime, target.dock.lockOffset + glide * lead);
    const transfer = add(scale(sub(aim.position, source.position), 1 / (brakeTime - launch)), plan.correction);
    const initial = { time: launch, delta: sub(transfer, source.velocity), label: '转移点火' };
    if (!plan.guidedBrake) return [initial];
    const trim = rotate(plan.brakeTrim, dockAngle(order.target, brakeTime));
    const brake = { time: brakeTime, delta: add(sub(aim.velocity, transfer), trim), label: '入站制动' };
    return [initial, brake];
  }

  const approach = launch + plan.coast;
  const target0 = portState(order.target, approach);
  const transfer = add(scale(sub(target0.position, source.position), 1 / plan.coast), plan.correction);
  const initial = { time: launch, delta: sub(transfer, source.velocity), label: '转移点火' };
  if (!plan.guidedBrake) return [initial];
  const brakeTime = approach - lead;
  const match = portState(order.target, brakeTime);
  const trim = rotate(plan.brakeTrim, Math.atan2(match.velocity.y, match.velocity.x));
  return [initial, { time: brakeTime, delta: add(sub(match.velocity, transfer), trim), label: '交会制动' }];
}

export const fuelFor = (burn: Burn, mass: number) => length(burn.delta) * mass * .29;

export function choosePlan(order: ActiveOrder, time: number, mass: number): FlightPlan {
  let best: FlightPlan = { wait: 0, coast: 24, correction: { x: 0, y: 0 }, guidedBrake: true, brakeLead: 0, brakeTrim: { x: 0, y: 0 } };
  let minimum = Infinity;
  for (let wait = 0; wait <= 44; wait += 2) {
    for (let coast = 18; coast <= 92; coast += 2) {
      if (time + wait + coast > order.deadline) break;
      const plan = { ...best, wait, coast };
      const cost = makeBurns(order, plan, time).reduce((sum, burn) => sum + fuelFor(burn, mass), 0);
      if (cost >= minimum) continue;
      best = plan;
      minimum = cost;
    }
  }
  return best;
}
