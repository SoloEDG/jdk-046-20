import type { Vec } from './geometry';

export type PortId = 'dawn' | 'jade' | 'ember' | 'comet';

export interface Contract {
  id: string;
  title: string;
  origin: PortId;
  target: PortId;
  cargoIds: readonly string[];
  duration: number;
  reward: number;
}

export interface ActiveOrder extends Contract {
  deadline: number;
}

export interface FlightPlan {
  wait: number;
  coast: number;
  correction: Vec;
  guidedBrake: boolean;
  /** 制动时机：在抵达前多少 tick 执行交会制动 */
  brakeLead: number;
  /** 制动方向补量：在制动时刻的站体系（或顺行系）下取值，X 负值指向锁点 */
  brakeTrim: Vec;
}

export interface Burn {
  time: number;
  delta: Vec;
  label: string;
}

export interface FlightFrame {
  time: number;
  position: Vec;
  velocity: Vec;
  fuel: number;
  mass: number;
}

export interface FlightEvent {
  time: number;
  kind: 'launch' | 'burn' | 'dock' | 'miss' | 'approach';
  label: string;
}

export type FlightResult = 'delivered' | 'late' | 'missed' | 'outOfFuel' | 'incomplete' | 'rejected';

export interface Voyage {
  id: number;
  origin: PortId;
  order: ActiveOrder;
  frames: readonly FlightFrame[];
  events: readonly FlightEvent[];
  result: FlightResult;
  reward: number;
}

export interface Ship {
  port: PortId;
  fuel: number;
}
