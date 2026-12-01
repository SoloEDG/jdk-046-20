import { useEffect, useRef } from 'react';
import type { PortId } from '../../../shared/document';
import { corridorRect } from '../../orbits/lib/dock';
import { port } from '../../orbits/model/ports';
import type { ApproachSample } from '../lib/approach';

export interface ApproachTrack {
  samples: readonly ApproachSample[];
  color: string;
  dash?: boolean;
}

export interface ApproachScene {
  target: PortId;
  tracks: readonly ApproachTrack[];
  cursor?: { axial: number; lateral: number } | null;
  endpoints?: readonly { axial: number; lateral: number; label: string; color: string }[];
}

const WIDTH = 670;
const HEIGHT = 250;
const PAD = 26;

const STATUS_COLOR: Record<ApproachSample['status'], string | null> = {
  outside: null, ok: null, warn: '#e9b868', breach: '#f26d6d', locked: null,
};

export function paintApproach(ctx: CanvasRenderingContext2D, { target, tracks, cursor, endpoints = [] }: ApproachScene) {
  const spec = port(target).dock!;
  const rect = corridorRect(target);

  let axMin = -spec.lockOffset * .7;
  let axMax = rect.entrance + 6;
  let latMin = -rect.halfWidth - 4;
  let latMax = rect.halfWidth + 4;
  for (const track of tracks) {
    for (const s of track.samples) {
      axMin = Math.min(axMin, s.axial);
      axMax = Math.max(axMax, s.axial);
      latMin = Math.min(latMin, s.lateral);
      latMax = Math.max(latMax, s.lateral);
    }
  }
  const scale = Math.min((WIDTH - PAD * 2) / (axMax - axMin), (HEIGHT - PAD * 2) / (latMax - latMin));
  const ox = PAD - axMin * scale;
  const oy = HEIGHT / 2 + ((latMin + latMax) / 2) * scale;
  const X = (axial: number) => ox + axial * scale;
  const Y = (lateral: number) => oy - lateral * scale;

  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.fillStyle = '#0b1317';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 参考网格：锁点端面与入口端面的延长线
  ctx.strokeStyle = '#1d2b30';
  ctx.setLineDash([2, 5]);
  for (const plane of [rect.lock, rect.entrance]) {
    ctx.beginPath();
    ctx.moveTo(X(plane), 8);
    ctx.lineTo(X(plane), HEIGHT - 8);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 站体
  ctx.fillStyle = '#24333a';
  ctx.strokeStyle = '#3c525a';
  ctx.beginPath();
  ctx.arc(X(0), Y(0), spec.lockOffset * .62 * scale, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#9fb2b0';
  ctx.font = '11px system-ui';
  ctx.fillText('站体', X(0) - 11, Y(0) + 3);

  // 廊道侧壁
  ctx.strokeStyle = '#7d95a8';
  ctx.lineWidth = 1.6;
  for (const side of [rect.halfWidth, -rect.halfWidth]) {
    ctx.beginPath();
    ctx.moveTo(X(rect.lock), Y(side));
    ctx.lineTo(X(rect.entrance), Y(side));
    ctx.stroke();
  }
  ctx.lineWidth = 1;

  // 锁点端面与锁点
  ctx.strokeStyle = '#edc476';
  ctx.beginPath();
  ctx.moveTo(X(rect.lock), Y(rect.halfWidth));
  ctx.lineTo(X(rect.lock), Y(-rect.halfWidth));
  ctx.stroke();
  ctx.fillStyle = '#edc476';
  ctx.beginPath();
  ctx.arc(X(rect.lock), Y(0), 3.4, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillText('锁点', X(rect.lock) - 10, Y(0) + 16);

  // 入口端面（闸门）
  ctx.strokeStyle = '#8edaaf';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(X(rect.entrance), Y(rect.halfWidth));
  ctx.lineTo(X(rect.entrance), Y(-rect.halfWidth));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#8edaaf';
  ctx.fillText('入口', X(rect.entrance) - 10, Y(-rect.halfWidth) - 7);
  // 进站方向箭头
  const arrowY = Y(0);
  ctx.beginPath();
  ctx.moveTo(X(rect.entrance) + 16, arrowY);
  ctx.lineTo(X(rect.entrance) + 5, arrowY - 4);
  ctx.moveTo(X(rect.entrance) + 16, arrowY);
  ctx.lineTo(X(rect.entrance) + 5, arrowY + 4);
  ctx.stroke();

  // 航迹（按每段末端的合规状态着色）
  for (const track of tracks) {
    ctx.lineWidth = 1.6;
    if (track.dash) ctx.setLineDash([6, 4]);
    for (let i = 1; i < track.samples.length; i++) {
      const prev = track.samples[i - 1];
      const curr = track.samples[i];
      ctx.strokeStyle = STATUS_COLOR[curr.status] ?? track.color;
      ctx.beginPath();
      ctx.moveTo(X(prev.axial), Y(prev.lateral));
      ctx.lineTo(X(curr.axial), Y(curr.lateral));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
  }

  // 末端标记（对照案例的共同末端等）
  for (const end of endpoints) {
    ctx.strokeStyle = end.color;
    ctx.beginPath();
    ctx.arc(X(end.axial), Y(end.lateral), 5, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = end.color;
    ctx.fillText(end.label, X(end.axial) + 8, Y(end.lateral) - 7);
  }

  // 飞船当前位置
  if (cursor && cursor.axial >= axMin && cursor.axial <= axMax) {
    ctx.fillStyle = '#fff3d8';
    ctx.beginPath();
    ctx.arc(X(cursor.axial), Y(cursor.lateral), 3.2, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = '#fff3d8';
    ctx.beginPath();
    ctx.arc(X(cursor.axial), Y(cursor.lateral), 6.5, 0, 2 * Math.PI);
    ctx.stroke();
  }

  ctx.fillStyle = '#5f7472';
  ctx.font = '10px system-ui';
  ctx.fillText('站体坐标系 · 廊道固定，航迹为惯性飞行在站体系下的投影', PAD, HEIGHT - 8);
}

export function ApproachCanvas(props: ApproachScene) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d');
    if (ctx) paintApproach(ctx, props);
  }, [props.target, props.tracks, props.cursor, props.endpoints]);
  return <canvas ref={canvas} width={WIDTH * 2} height={HEIGHT * 2} role="img" aria-label="站体坐标下的入站段航迹" />;
}
