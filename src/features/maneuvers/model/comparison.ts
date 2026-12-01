import type { FlightPlan, Voyage } from '../../../shared/document';
import { vec } from '../../../shared/geometry';
import { acceptOrder, CONTRACTS } from '../../orders';
import { canDock } from '../lib/capture';
import { FUEL_CAPACITY } from './constants';
import { simulateVoyage } from './voyage';

export interface Comparison {
  /** 顺向入廊：合规锁住 */
  a: Voyage;
  /** 侧向探入：同一末端位置，旧判定同样放行，廊道判定不合规 */
  b: Voyage;
  /** 两条航迹共同的末端位置（锁点端面） */
  end: { x: number; y: number };
  lockTime: number;
  /** 旧判定（末帧距离+速差）对两者的结论 */
  oldRulePass: { a: boolean; b: boolean };
}

const DEMO_TIME = 0;

/** 对照案例 A 的方案：已由验证脚本固化（t=0 时彗尾站捕获廊合规锁住） */
const DEMO_PLAN_A: FlightPlan = {
  wait: 0, coast: 56, correction: vec(0, 0), guidedBrake: true,
  brakeLead: 5.625, brakeTrim: vec(-3.2, -.5),
};

let cached: Comparison | null = null;

/**
 * 对照案例：两条航迹在同一时刻抵达同一末端位置（锁点端面），
 * A 由入口端顺向滑入合规锁住；B 从廊道侧面探入，末帧距离与速差
 * 同样满足旧式捕获条件，但廊道校验判为不合规。
 */
export function getComparison(): Comparison {
  if (cached) return cached;
  const contract = CONTRACTS.find(item => item.id === 'ice')!;
  const order = acceptOrder(contract, DEMO_TIME);
  const cargoIds = contract.cargoIds;

  const a = simulateVoyage({
    id: 981, order, plan: DEMO_PLAN_A, cargoIds, time: DEMO_TIME, fuel: FUEL_CAPACITY,
  });
  const lockEvent = a.events.find(event => event.kind === 'dock');
  if (!lockEvent) throw new Error('对照案例：顺向航迹未能锁住');
  const lockTime = lockEvent.time;
  const end = a.frames.at(-1)!.position;

  // B：同一发射时刻，转移段直接瞄准 lockTime 时刻的锁点并在抵达瞬间
  // 配平到锁点共动速度——末帧位置与速差与 A 一样满足旧判定，
  // 但它从廊道侧面探入，段级校验判为不合规。
  const planB: FlightPlan = {
    wait: DEMO_PLAN_A.wait,
    coast: lockTime - DEMO_TIME - DEMO_PLAN_A.wait,
    correction: vec(0, 0),
    guidedBrake: true,
    brakeLead: 0,
    brakeTrim: vec(0, 0),
  };
  const b = simulateVoyage({
    id: 982, order, plan: planB, cargoIds, time: DEMO_TIME, fuel: FUEL_CAPACITY,
  });

  cached = {
    a, b, end, lockTime,
    oldRulePass: {
      a: canDock(a.frames.at(-1)!, order.target),
      b: canDock(b.frames.at(-1)!, order.target),
    },
  };
  return cached;
}
