import type { FlightPlan } from '../../../shared/document';
import { vec } from '../../../shared/geometry';

export const FUEL_CAPACITY = 95;
export const STEP = 2;
/** 靠近捕获廊时的加密步长 */
export const FINE_STEP = .5;
export const ARRIVAL_TAIL = 12;

export const INITIAL_PLAN: FlightPlan = {
  wait: 10, coast: 38, correction: vec(0, 0), guidedBrake: true,
  brakeLead: 0, brakeTrim: vec(0, 0),
};
