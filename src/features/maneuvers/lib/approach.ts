import type { FlightEvent, FlightFrame, PortId } from '../../../shared/document';
import { blend, mix } from '../../../shared/geometry';
import { port } from '../../orbits/model/ports';
import { corridorRect, toStationFrame, type StationSample } from '../../orbits/lib/dock';

export interface ApproachSample extends StationSample {
  time: number;
  inside: boolean;
  /** ok=廊内合规 warn=廊内已超限 outside=廊外 breach=穿壁/硬闯 locked=已锁定 */
  status: 'outside' | 'ok' | 'warn' | 'breach' | 'locked';
}

export interface ApproachOutcome {
  events: FlightEvent[];
  /** 首次有效锁住：给出精确到穿越锁点端面的帧与时刻 */
  lock?: { frame: FlightFrame; time: number };
  /** 进站不合规（穿壁或未由入口硬闯锁点），航程终止 */
  rejected?: { frame: FlightFrame; time: number; label: string };
  sample: ApproachSample;
}

type Edge = 'entrance' | 'lock' | 'top' | 'bottom';

const EPS = 1e-6;

function crossEdges(target: PortId, a: StationSample, b: StationSample) {
  const { lock, entrance, halfWidth } = corridorRect(target);
  const hits: { at: number; edge: Edge }[] = [];
  const da = b.axial - a.axial;
  const dl = b.lateral - a.lateral;
  if (Math.abs(da) > EPS) {
    for (const [plane, edge] of [[entrance, 'entrance'], [lock, 'lock']] as [number, Edge][]) {
      const at = (plane - a.axial) / da;
      if (at < -EPS || at > 1 + EPS) continue;
      const lat = a.lateral + dl * at;
      if (Math.abs(lat) <= halfWidth + EPS) hits.push({ at, edge });
    }
  }
  if (Math.abs(dl) > EPS) {
    for (const [plane, edge] of [[halfWidth, 'top'], [-halfWidth, 'bottom']] as [number, Edge][]) {
      const at = (plane - a.lateral) / dl;
      if (at < -EPS || at > 1 + EPS) continue;
      const axial = a.axial + da * at;
      if (axial >= lock - EPS && axial <= entrance + EPS) hits.push({ at, edge });
    }
  }
  return hits.sort((p, q) => p.at - q.at);
}

const insideRect = (target: PortId, s: StationSample) => {
  const { lock, entrance, halfWidth } = corridorRect(target);
  return s.axial >= lock - EPS && s.axial <= entrance + EPS && Math.abs(s.lateral) <= halfWidth + EPS;
};

const interpolate = (a: FlightFrame, b: FlightFrame, at: number): FlightFrame => ({
  time: mix(a.time, b.time, at),
  position: blend(a.position, b.position, at),
  velocity: blend(a.velocity, b.velocity, at),
  fuel: mix(a.fuel, b.fuel, at),
  mass: mix(a.mass, b.mass, at),
});

/**
 * 捕获廊入站校验器。逐段（而非单帧）判定：
 * 必须由入口端面进入，廊内不穿侧壁、保持相对速度与相对朝向，
 * 首次合规穿越锁点端面才算有效锁住。
 */
export function createApproachTracker(target: PortId) {
  const spec = port(target).dock!;
  let entered = false;
  let spoiled = false;
  let warnedSpeed = false;
  let warnedHeading = false;

  return {
    update(prev: FlightFrame, frame: FlightFrame): ApproachOutcome {
      const events: FlightEvent[] = [];
      const before = toStationFrame(target, prev.time, prev.position, prev.velocity);
      const after = toStationFrame(target, frame.time, frame.position, frame.velocity);
      let inside = insideRect(target, before);
      const status = (): ApproachSample['status'] => inside ? (spoiled ? 'warn' : 'ok') : 'outside';

      for (const hit of crossEdges(target, before, after)) {
        const at = Math.min(1, Math.max(0, hit.at));
        const moment = mix(prev.time, frame.time, at);
        if (!inside) {
          // 由廊外进入廊道：只有入口端面是合法通道
          if (hit.edge === 'entrance') {
            entered = true;
            spoiled = false;
            warnedSpeed = false;
            warnedHeading = false;
            events.push({ time: moment, kind: 'approach', label: '进入捕获廊' });
          } else {
            const label = hit.edge === 'lock' ? '未由入口入廊 · 硬闯锁点' : '穿越侧壁 · 进站终止';
            events.push({ time: moment, kind: 'miss', label });
            return {
              events, sample: { time: frame.time, ...after, inside: true, status: 'breach' },
              rejected: { frame: interpolate(prev, frame, at), time: moment, label },
            };
          }
        } else if (hit.edge === 'lock') {
          // 穿越锁点端面：首次合规才算有效锁住
          if (entered && !spoiled && after.relSpeed <= spec.maxLockSpeed) {
            return {
              events, sample: { time: frame.time, ...after, inside: false, status: 'locked' },
              lock: { frame: interpolate(prev, frame, at), time: moment },
            };
          }
          const label = entered ? '锁点硬闯 · 相对状态超限' : '未由入口入廊 · 硬闯锁点';
          events.push({ time: moment, kind: 'miss', label });
          return {
            events, sample: { time: frame.time, ...after, inside: false, status: 'breach' },
            rejected: { frame: interpolate(prev, frame, at), time: moment, label },
          };
        } else if (hit.edge === 'entrance') {
          // 由入口端面退出廊道：本次进近作废，可再次尝试
          entered = false;
          spoiled = false;
        } else {
          const label = '穿越侧壁 · 进站终止';
          events.push({ time: moment, kind: 'miss', label });
          return {
            events, sample: { time: frame.time, ...after, inside: false, status: 'breach' },
            rejected: { frame: interpolate(prev, frame, at), time: moment, label },
          };
        }
        inside = !inside;
      }

      if (inside && !entered) {
        // 未登记入口穿越却已在廊内（异常路径），按硬闯处理
        const label = '未由入口入廊 · 硬闯锁点';
        events.push({ time: frame.time, kind: 'miss', label });
        return {
          events, sample: { time: frame.time, ...after, inside: true, status: 'breach' },
          rejected: { frame, time: frame.time, label },
        };
      }

      if (inside && entered) {
        // 廊内全程约束：相对速度与相对朝向
        if (after.relSpeed > spec.maxRelativeSpeed) {
          spoiled = true;
          if (!warnedSpeed) {
            warnedSpeed = true;
            events.push({ time: frame.time, kind: 'approach', label: '廊内超速 · 进近作废' });
          }
        }
        if (after.relSpeed > .6 && after.headingError > spec.maxHeadingError) {
          spoiled = true;
          if (!warnedHeading) {
            warnedHeading = true;
            events.push({ time: frame.time, kind: 'approach', label: '朝向超限 · 进近作废' });
          }
        }
      }

      return { events, sample: { time: frame.time, ...after, inside, status: status() } };
    },
  };
}

/** 把一段航程的帧逐帧过一遍校验器，得到站体系入站段采样（供预演/回放绘制） */
export function analyzeApproach(frames: readonly FlightFrame[], target: PortId) {
  if (!port(target).dock || frames.length < 2) return null;
  const tracker = createApproachTracker(target);
  const samples: ApproachSample[] = [];
  const events: FlightEvent[] = [];
  let lockTime: number | null = null;
  let rejectedLabel: string | null = null;
  for (let i = 1; i < frames.length; i++) {
    const outcome = tracker.update(frames[i - 1], frames[i]);
    samples.push(outcome.sample);
    events.push(...outcome.events);
    if (outcome.lock) lockTime = outcome.lock.time;
    if (outcome.rejected) rejectedLabel = outcome.rejected.label;
  }
  return { samples, events, lockTime, rejectedLabel };
}
