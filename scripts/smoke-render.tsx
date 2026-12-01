/** SSR 冒烟测试：渲染 App 与入站段面板的各标签路径，捕捉渲染期异常 */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from '../src/app/App';
import { ApproachPanel } from '../src/features/maneuvers/ui/ApproachPanel';
import { paintApproach, type ApproachScene } from '../src/features/maneuvers/ui/ApproachCanvas';
import { simulateVoyage } from '../src/features/maneuvers/model/voyage';
import { chooseApproachPlan } from '../src/features/maneuvers/lib/guidance';
import { analyzeApproach } from '../src/features/maneuvers/lib/approach';
import { getComparison } from '../src/features/maneuvers/model/comparison';
import { acceptOrder } from '../src/features/orders/model/settlement';
import { CONTRACTS } from '../src/features/orders/model/contracts';
import { FUEL_CAPACITY } from '../src/features/maneuvers/model/constants';

let failures = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    console.log('PASS  ' + name);
  } catch (error) {
    failures++;
    console.log('FAIL  ' + name + '  — ' + String(error));
  }
};

/** 记录型 2D 上下文：校验所有坐标参数有限 */
function mockContext() {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, prop: string) => target[prop] ?? ((...args: unknown[]) => {
      calls.push(prop);
      for (const arg of args) {
        if (typeof arg === 'number' && !Number.isFinite(arg)) {
          throw new Error(`非法坐标 ${prop}(${args.join(', ')})`);
        }
      }
    }),
    set: (target, prop: string, value) => {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

check('App 初始渲染（自动落到合规对照）', () => {
  const html = renderToString(createElement(App));
  if (!html.includes('入站段') || !html.includes('合规对照')) throw new Error('缺少入站段面板');
  if (!html.includes('彗尾站')) throw new Error('图例缺少彗尾站');
});

check('入站段面板 · 实时预演（彗尾订单航迹）', () => {
  const contract = CONTRACTS.find(c => c.id === 'ice')!;
  const order = acceptOrder(contract, 0);
  const plan = chooseApproachPlan(order, 0);
  const voyage = simulateVoyage({ id: 7, order, plan, cargoIds: contract.cargoIds, time: 0, fuel: FUEL_CAPACITY });
  const html = renderToString(createElement(ApproachPanel, { voyage, time: 50, mode: '预演' }));
  if (!html.includes('站体速度') || !html.includes('首次锁住')) throw new Error('缺少实时指标');
});

check('入站段面板 · 圆轨订单提示', () => {
  const contract = CONTRACTS.find(c => c.id === 'med')!;
  const order = acceptOrder(contract, 0);
  const voyage = simulateVoyage({
    id: 8, order, time: 0, fuel: FUEL_CAPACITY, cargoIds: contract.cargoIds,
    plan: { wait: 0, coast: 40, correction: { x: 0, y: 0 }, guidedBrake: true, brakeLead: 0, brakeTrim: { x: 0, y: 0 } },
  });
  const html = renderToString(createElement(ApproachPanel, { voyage, time: 10, mode: '预演' }));
  if (!html.includes('没有捕获廊道')) throw new Error('缺少无廊道提示');
});

check('画布绘制 · 对照场景坐标全部有限', () => {
  const demo = getComparison();
  const demoA = analyzeApproach(demo.a.frames, demo.a.order.target)!;
  const demoB = analyzeApproach(demo.b.frames, demo.b.order.target)!;
  const scene: ApproachScene = {
    target: demo.a.order.target,
    tracks: [
      { samples: demoA.samples.filter(s => s.axial <= 70), color: '#8edaaf' },
      { samples: demoB.samples.filter(s => s.axial <= 70), color: '#f49c86', dash: true },
    ],
    cursor: { axial: 20, lateral: 1 },
    endpoints: [{ axial: 8.5, lateral: 0, label: '共同末端', color: '#edc476' }],
  };
  const { ctx, calls } = mockContext();
  paintApproach(ctx, scene);
  if (!calls.includes('lineTo') || !calls.includes('fillText') || !calls.includes('arc')) {
    throw new Error('绘制调用不完整');
  }
});

console.log(failures === 0 ? '\n渲染冒烟全部通过' : `\n${failures} 项未通过`);
process.exit(failures === 0 ? 0 : 1);
