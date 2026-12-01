import type { ActiveOrder, FlightEvent, FlightFrame, FlightPlan, FlightResult, Voyage } from '../../../shared/document';
import { add, scale } from '../../../shared/geometry';
import { HULL_MASS, loadMass, shipMass } from '../../cargo';
import { portState } from '../../orbits';
import { port } from '../../orbits/model/ports';
import { settleDock } from '../../orders';
import { fuelFor, makeBurns } from '../lib/burns';
import { canDock } from '../lib/capture';
import { createApproachTracker } from '../lib/approach';
import { ARRIVAL_TAIL, FINE_STEP, STEP } from './constants';

interface Input {
  id: number;
  order: ActiveOrder;
  plan: FlightPlan;
  cargoIds: readonly string[];
  time: number;
  fuel: number;
}

export function simulateVoyage({ id, order, plan, cargoIds, time, fuel }: Input): Voyage {
  const burns = makeBurns(order, plan, time);
  const launch = burns[0].time;
  const limit = launch + plan.coast + ARRIVAL_TAIL;
  const corridor = port(order.target).dock ? createApproachTracker(order.target) : null;
  let frame: FlightFrame = { time, ...portState(order.origin, time), fuel, mass: shipMass(cargoIds) };
  const frames = [frame];
  const events: FlightEvent[] = [];
  let result: FlightResult = 'missed';
  let reward = 0;

  for (let next = time; next <= limit + STEP; ) {
    const dt = next - frame.time;
    const state = next <= launch ? portState(order.origin, next)
      : { position: add(frame.position, scale(frame.velocity, dt)), velocity: frame.velocity };
    const previous = frame;
    frame = { ...frame, ...state, time: next };
    const burn = burns.find(item => Math.abs(item.time - next) < 1e-7);
    if (burn) {
      const cost = fuelFor(burn, frame.mass);
      if (cost > frame.fuel + 1e-7) {
        result = 'outOfFuel';
        events.push({ time: next, kind: 'miss', label: '点火失败 · 燃料不足' });
        frames.push(frame);
        break;
      }
      frame = { ...frame, fuel: Math.max(0, frame.fuel - cost), velocity: add(frame.velocity, burn.delta) };
      events.push({ time: next, kind: burn === burns[0] ? 'launch' : 'burn', label: burn.label });
    }
    if (corridor && next > launch) {
      // 捕获廊港口：整段校验，首次有效锁住才成交
      const outcome = corridor.update(previous, frame);
      events.push(...outcome.events);
      if (outcome.lock) {
        frame = outcome.lock.frame;
        ({ result, reward } = settleDock(order, cargoIds, outcome.lock.time));
        const delivered = result === 'delivered';
        if (delivered) frame = { ...frame, mass: Math.max(HULL_MASS, frame.mass - loadMass(order.cargoIds)) };
        events.push({ time: outcome.lock.time, kind: 'dock', label: delivered ? '锁点捕获 · 已卸货' : '锁点捕获 · 未交付' });
        frames.push(frame);
        break;
      }
      if (outcome.rejected) {
        result = 'rejected';
        frame = outcome.rejected.frame;
        frames.push(frame);
        break;
      }
    } else if (!corridor && next > launch && canDock(frame, order.target)) {
      ({ result, reward } = settleDock(order, cargoIds, next));
      const delivered = result === 'delivered';
      if (delivered) frame = { ...frame, mass: Math.max(HULL_MASS, frame.mass - loadMass(order.cargoIds)) };
      events.push({ time: next, kind: 'dock', label: delivered ? '交会 · 已卸货' : '交会 · 未交付' });
      frames.push(frame);
      break;
    }
    if (next >= limit) {
      events.push({ time: next, kind: 'miss', label: '错过交会 · 拖船返航' });
      frames.push(frame);
      break;
    }
    frames.push(frame);
    const upcoming = burns.find(item => item.time > next + 1e-7);
    // 靠近目标港时加密步长，保证廊道段级校验与绘制的精度
    let stride = STEP;
    if (corridor) {
      const targetNow = portState(order.target, next).position;
      if (Math.hypot(frame.position.x - targetNow.x, frame.position.y - targetNow.y) < 64) stride = FINE_STEP;
    }
    next = Math.min(next + stride, upcoming?.time ?? Infinity, limit);
  }

  return { id, origin: order.origin, order, frames, events, result, reward };
}
