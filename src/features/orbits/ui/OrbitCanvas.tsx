import { useEffect, useRef } from 'react';
import type { FlightFrame, PortId } from '../../../shared/document';
import { FIELD_HEIGHT, FIELD_WIDTH, stars } from '../lib/field';
import { portState } from '../lib/ephemeris';
import { dockAngle } from '../lib/dock';
import { PORTS } from '../model/ports';

interface Props {
  time: number;
  target: PortId | null;
  ship: FlightFrame;
  trail: readonly FlightFrame[];
  forecast: boolean;
}

export function OrbitCanvas({ time, target, ship, trail, forecast }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const ctx = node.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = '#0b1317';
    ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
    for (const star of stars) {
      ctx.fillStyle = 'rgba(183,210,220,' + star.alpha + ')';
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.save();
    ctx.translate(FIELD_WIDTH / 2, FIELD_HEIGHT / 2);
    ctx.strokeStyle = '#203039';
    ctx.setLineDash([3, 6]);
    for (const item of PORTS) {
      ctx.beginPath();
      if (item.eccentricity) {
        // 非圆轨：按星历采样轨道线
        for (let step = 0; step <= 96; step++) {
          const point = portState(item.id, item.period * step / 96).position;
          if (step === 0) ctx.moveTo(point.x, point.y);
          else ctx.lineTo(point.x, point.y);
        }
      } else {
        ctx.arc(0, 0, item.radius, 0, 2 * Math.PI);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = '#e8be78';
    ctx.shadowColor = '#e8be78';
    ctx.shadowBlur = 23;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, 2 * Math.PI);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (trail.length > 1) {
      ctx.strokeStyle = forecast ? '#94e0b8' : '#6dbad6';
      ctx.lineWidth = 1.5;
      ctx.setLineDash(forecast ? [5, 6] : []);
      ctx.beginPath();
      for (const [index, point] of trail.entries()) {
        if (index === 0) ctx.moveTo(point.position.x, point.position.y);
        else ctx.lineTo(point.position.x, point.position.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    }

    for (const item of PORTS) {
      const { position: { x, y } } = portState(item.id, time);
      ctx.fillStyle = item.color;
      ctx.strokeStyle = item.color;
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, 2 * Math.PI);
      ctx.fill();
      if (item.dock) {
        // 捕获廊：随站旋转的狭长入口
        const spec = item.dock;
        const angle = dockAngle(item.id, time);
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const px = (axial: number, lateral: number) => ({
          x: x + axial * cos - lateral * sin,
          y: y + axial * sin + lateral * cos,
        });
        const half = spec.width / 2;
        const entrance = spec.lockOffset + spec.length;
        const corners = [px(spec.lockOffset, half), px(entrance, half), px(entrance, -half), px(spec.lockOffset, -half)];
        ctx.beginPath();
        corners.forEach((point, index) => index === 0 ? ctx.moveTo(point.x, point.y) : ctx.lineTo(point.x, point.y));
        ctx.closePath();
        ctx.stroke();
        // 入口端面高亮
        ctx.beginPath();
        ctx.moveTo(px(entrance, half).x, px(entrance, half).y);
        ctx.lineTo(px(entrance, -half).x, px(entrance, -half).y);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.lineWidth = 1;
      } else if (target === item.id) {
        ctx.beginPath();
        ctx.arc(x, y, item.captureRadius + 6, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.font = '600 12px system-ui';
      ctx.fillText(item.name, x + 12, y - 10);
    }

    const { x, y } = ship.position;
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ship.velocity.y, ship.velocity.x));
    ctx.fillStyle = '#fff3d8';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-6, 5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, -5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [time, target, ship, trail, forecast]);
  return <canvas ref={canvas} width={FIELD_WIDTH * 2} height={FIELD_HEIGHT * 2} role="img" aria-label="实时星图和飞船航迹" />;
}
