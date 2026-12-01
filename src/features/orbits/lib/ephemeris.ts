import type { PortId } from '../../../shared/document';
import { vec } from '../../../shared/geometry';
import { port } from '../model/ports';

export function portState(id: PortId, time: number) {
  const item = port(id);
  const angularSpeed = Math.PI * 2 / item.period;
  if (!item.eccentricity) {
    const angle = item.phase + time * angularSpeed;
    const x = Math.cos(angle) * item.radius;
    const y = Math.sin(angle) * item.radius;
    return { position: vec(x, y), velocity: vec(-angularSpeed * y, angularSpeed * x) };
  }
  // 非圆轨：解开普勒方程 E - e·sinE = M，恒星位于焦点
  const e = item.eccentricity;
  const a = item.radius;
  const b = a * Math.sqrt(1 - e * e);
  const mean = item.phase + time * angularSpeed;
  let anomaly = mean;
  for (let i = 0; i < 12; i++) {
    anomaly -= (anomaly - e * Math.sin(anomaly) - mean) / (1 - e * Math.cos(anomaly));
  }
  const rate = angularSpeed / (1 - e * Math.cos(anomaly));
  const x = a * (Math.cos(anomaly) - e);
  const y = b * Math.sin(anomaly);
  const vx = -a * Math.sin(anomaly) * rate;
  const vy = b * Math.cos(anomaly) * rate;
  const tilt = item.orientation ?? 0;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return {
    position: vec(x * cos - y * sin, x * sin + y * cos),
    velocity: vec(vx * cos - vy * sin, vx * sin + vy * cos),
  };
}
