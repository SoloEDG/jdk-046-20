import { DoorOpen } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Voyage } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import { formatTime } from '../../../shared/time';
import { toStationFrame, corridorRect } from '../../orbits/lib/dock';
import { port, portState } from '../../orbits';
import { sampleVoyage } from '../../replay';
import { analyzeApproach } from '../lib/approach';
import { getComparison } from '../model/comparison';
import { ApproachCanvas, type ApproachTrack } from './ApproachCanvas';

interface Props {
  voyage: Voyage | null;
  time: number;
  /** 预演=计划航迹 实际=航行中 回放=航程回放 */
  mode: string;
}

const STATUS_LABEL: Record<string, string> = {
  outside: '廊外', ok: '廊内 · 合规', warn: '廊内 · 超限', breach: '不合规 · 终止', locked: '已锁定',
};

export function ApproachPanel({ voyage, time, mode }: Props) {
  const target = voyage?.order.target ?? null;
  const corridor = target ? port(target).dock : undefined;
  const [choice, setChoice] = useState<'live' | 'demo' | null>(null);
  const tab = choice ?? (voyage ? 'live' : 'demo');

  const analysis = useMemo(
    () => (tab === 'live' && voyage && corridor ? analyzeApproach(voyage.frames, voyage.order.target) : null),
    [tab, voyage, corridor],
  );
  const demo = useMemo(() => (tab === 'demo' ? getComparison() : null), [tab]);
  const demoA = useMemo(() => (demo ? analyzeApproach(demo.a.frames, demo.a.order.target) : null), [demo]);
  const demoB = useMemo(() => (demo ? analyzeApproach(demo.b.frames, demo.b.order.target) : null), [demo]);

  let tracks: ApproachTrack[] = [];
  let cursor: { axial: number; lateral: number } | null = null;
  let endpoints: { axial: number; lateral: number; label: string; color: string }[] = [];
  let metrics: { label: string; value: string }[] = [];

  if (tab === 'live' && voyage && corridor && analysis) {
    const target0 = voyage.order.target;
    const segment = analysis.samples.filter(s => s.axial <= 70);
    tracks = [{ samples: segment.length > 1 ? segment : analysis.samples.slice(-2), color: '#6dbad6' }];
    const frame = sampleVoyage(voyage, time);
    const now = toStationFrame(target0, time, frame.position, frame.velocity);
    cursor = now.axial <= 72 ? { axial: now.axial, lateral: now.lateral } : null;
    const current = [...analysis.samples].reverse().find(s => s.time <= time + 1e-9);
    const stationSpeed = Math.hypot(portState(target0, time).velocity.x, portState(target0, time).velocity.y);
    metrics = [
      { label: '站体速度', value: round(stationSpeed, 2) + ' u/t' },
      { label: '相对速度', value: round(now.relSpeed, 2) + ' u/t' },
      { label: '横向偏移', value: round(now.lateral, 2) + ' u' },
      { label: '朝向偏差', value: round(now.headingError * 180 / Math.PI, 0) + '°' },
      { label: '状态', value: STATUS_LABEL[current?.status ?? 'outside'] },
    ];
    if (analysis.lockTime !== null) {
      const rect = corridorRect(target0);
      const locked = toStationFrame(target0, analysis.lockTime, voyage.frames.at(-1)!.position, voyage.frames.at(-1)!.velocity);
      endpoints = [{ axial: rect.lock, lateral: locked.lateral, label: '锁', color: '#edc476' }];
    }
  }

  if (tab === 'demo' && demo && demoA && demoB) {
    const target0 = demo.a.order.target;
    const cut = (samples: typeof demoA.samples) => samples.filter(s => s.axial <= 70);
    tracks = [
      { samples: cut(demoA.samples), color: '#8edaaf' },
      { samples: cut(demoB.samples), color: '#f49c86', dash: true },
    ];
    const rect = corridorRect(target0);
    const endA = toStationFrame(target0, demo.lockTime, demo.end, demo.a.frames.at(-1)!.velocity);
    endpoints = [{ axial: rect.lock, lateral: endA.lateral, label: '共同末端', color: '#edc476' }];
  }

  return <section className="panel approach-panel" aria-label="站体坐标入站段">
    <div className="panel-head">
      <h2><DoorOpen size={16} /> 入站段 · 站体坐标</h2>
      <div className="approach-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'live'} className={tab === 'live' ? 'tab active' : 'tab'}
          onClick={() => setChoice('live')}>{mode}</button>
        <button role="tab" aria-selected={tab === 'demo'} className={tab === 'demo' ? 'tab active' : 'tab'}
          onClick={() => setChoice('demo')}>合规对照</button>
      </div>
    </div>
    {tab === 'live' && (!voyage || !corridor || !analysis) && (
      <p className="empty panel-body">当前目标港没有捕获廊道。接下彗尾站订单后，这里会显示站体坐标下的实际入站段；也可以切到「合规对照」查看示例。</p>
    )}
    {tab === 'live' && voyage && corridor && analysis && <>
      <ApproachCanvas target={voyage.order.target} tracks={tracks} cursor={cursor} endpoints={endpoints} />
      <div className="approach-meta">
        {metrics.map(item => <span key={item.label}>{item.label} <strong>{item.value}</strong></span>)}
        {analysis.lockTime !== null && <span>首次锁住 <strong>{formatTime(analysis.lockTime)}</strong></span>}
        {analysis.rejectedLabel && <span className="bad">不合规 <strong>{analysis.rejectedLabel}</strong></span>}
      </div>
    </>}
    {tab === 'demo' && demo && demoA && demoB && <>
      <ApproachCanvas target={demo.a.order.target} tracks={tracks} endpoints={endpoints} />
      <div className="verdicts">
        <div className="verdict ok">
          <strong>A · 顺向入廊</strong>
          <span>由入口端进入，全程未穿侧壁、相对状态达标，{formatTime(demo.lockTime)} 首次有效锁住 · 合规</span>
        </div>
        <div className="verdict bad">
          <strong>B · 侧向探入</strong>
          <span>{demoB.rejectedLabel ?? demo.b.events.find(e => e.kind === 'miss')?.label ?? '未由入口入廊'} · 不合规</span>
        </div>
      </div>
      <p className="demo-note">
        两条航迹于同一时刻抵达同一末端位置（锁点端面），B 的末帧距离与速差同样满足旧式捕获条件
        （距离 ≤ {port(demo.a.order.target).captureRadius} u、速差 ≤ {port(demo.a.order.target).captureSpeed} u/t：
        A {demo.oldRulePass.a ? '通过' : '不通过'} · B {demo.oldRulePass.b ? '通过' : '不通过'}）。
        只看末帧会把侧面探入当作顺向进站；廊道段级校验只放行 A。
      </p>
    </>}
  </section>;
}
