import type { PortId } from '../../../shared/document';
import { add, rotate, vec, type Vec } from '../../../shared/geometry';
import { port } from '../model/ports';
import { portState } from './ephemeris';

/** 廊道朝向角：随站体自旋 */
export function dockAngle(id: PortId, time: number) {
  const spec = port(id).dock!;
  return spec.phase + spec.spin * time;
}

export interface StationSample {
  /** 沿廊道轴向坐标（站心为 0，锁点在 lockOffset，入口端面在 lockOffset+length） */
  axial: number;
  /** 横向偏移（侧壁在 ±width/2） */
  lateral: number;
  /** 站体系相对速度分量（已含旋转系修正 ω×r） */
  vAxial: number;
  vLateral: number;
  /** 站体系相对速度大小 */
  relSpeed: number;
  /** 相对朝向偏差：相对速度方向与进站轴向（-X）的夹角 rad */
  headingError: number;
}

/** 把惯性系位置/速度变换到站体旋转坐标系 */
export function toStationFrame(id: PortId, time: number, position: Vec, velocity: Vec): StationSample {
  const spec = port(id).dock!;
  const station = portState(id, time);
  const angle = dockAngle(id, time);
  const dx = position.x - station.position.x;
  const dy = position.y - station.position.y;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const axial = dx * cos + dy * sin;
  const lateral = -dx * sin + dy * cos;
  const wx = velocity.x - station.velocity.x;
  const wy = velocity.y - station.velocity.y;
  const vAxial = wx * cos + wy * sin + spec.spin * lateral;
  const vLateral = -wx * sin + wy * cos - spec.spin * axial;
  const relSpeed = Math.hypot(vAxial, vLateral);
  const headingError = Math.atan2(Math.abs(vLateral), -vAxial);
  return { axial, lateral, vAxial, vLateral, relSpeed, headingError };
}

/** 廊道矩形在站体系下的边界 */
export function corridorRect(id: PortId) {
  const spec = port(id).dock!;
  return { lock: spec.lockOffset, entrance: spec.lockOffset + spec.length, halfWidth: spec.width / 2 };
}

/** 廊道轴线上某点的惯性状态（位置 + 随站共动速度），用于转移段瞄准 */
export function axisPoint(id: PortId, time: number, axial: number) {
  const spec = port(id).dock!;
  const station = portState(id, time);
  const offset = rotate(vec(axial, 0), dockAngle(id, time));
  return {
    position: add(station.position, offset),
    velocity: add(station.velocity, vec(-spec.spin * offset.y, spec.spin * offset.x)),
  };
}

/** 入口端面中心的惯性状态 */
export function entranceState(id: PortId, time: number) {
  const spec = port(id).dock!;
  return axisPoint(id, time, spec.lockOffset + spec.length);
}

/** 锁点的惯性位置（用于对照案例构造） */
export function lockPoint(id: PortId, time: number) {
  const spec = port(id).dock!;
  return axisPoint(id, time, spec.lockOffset).position;
}
