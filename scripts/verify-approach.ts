/**
 * 验证脚本：非圆轨港星历、捕获廊段级校验、首次有效锁住记录、
 * 同末端位置对照案例、圆轨港回归。
 * 运行：npm run verify（esbuild 打包后由 node 执行，见 package.json）
 */
import { port } from '../src/features/orbits/model/ports';
import { portState } from '../src/features/orbits/lib/ephemeris';
import { dockAngle, toStationFrame } from '../src/features/orbits/lib/dock';
import { simulateVoyage } from '../src/features/maneuvers/model/voyage';
import { choosePlan } from '../src/features/maneuvers/lib/burns';
import { chooseApproachPlan } from '../src/features/maneuvers/lib/guidance';
import { getComparison } from '../src/features/maneuvers/model/comparison';
import { analyzeApproach } from '../src/features/maneuvers/lib/approach';
import { acceptOrder } from '../src/features/orders/model/settlement';
import { CONTRACTS } from '../src/features/orders/model/contracts';
import { FUEL_CAPACITY } from '../src/features/maneuvers/model/constants';
import { shipMass } from '../src/features/cargo/lib/manifest';
import { add, length, rotate, sub, vec } from '../src/shared/geometry';
import type { FlightPlan } from '../src/shared/document';

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  console.log((cond ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  — ' + detail : ''));
  if (!cond) failures++;
}
const num = (n: number, p = 2) => n.toFixed(p);

// ---------- 1. 非圆轨星历：近/远星点站速不同 ----------
{
  const item = port('comet');
  const a = item.radius, e = item.eccentricity!;
  let rMin = Infinity, rMax = 0, vAtRMin = 0, vAtRMax = 0;
  for (let t = 0; t < item.period; t += .25) {
    const s = portState('comet', t);
    const r = length(s.position);
    const v = length(s.velocity);
    if (r < rMin) { rMin = r; vAtRMin = v; }
    if (r > rMax) { rMax = r; vAtRMax = v; }
  }
  check('椭圆轨道近星点半径', Math.abs(rMin - a * (1 - e)) < 1, `rMin=${num(rMin)} 期望 ${num(a * (1 - e))}`);
  check('椭圆轨道远星点半径', Math.abs(rMax - a * (1 + e)) < 1, `rMax=${num(rMax)} 期望 ${num(a * (1 + e))}`);
  check('近星点站速更快', vAtRMin > vAtRMax * 1.5, `近星点 ${num(vAtRMin)} u/t vs 远星点 ${num(vAtRMax)} u/t`);
}

// ---------- 2. 捕获廊合规进近：推荐方案可首次有效锁住 ----------
const ice = CONTRACTS.find(c => c.id === 'ice')!;
const order = acceptOrder(ice, 0);
const t0 = 0;
const planA = chooseApproachPlan(order, t0);
const voyageA = simulateVoyage({ id: 1, order, plan: planA, cargoIds: ice.cargoIds, time: t0, fuel: FUEL_CAPACITY });
{
  const dock = voyageA.events.find(e => e.kind === 'dock');
  const last = voyageA.frames.at(-1)!;
  console.log(`  [方案] wait=${planA.wait} coast=${planA.coast} lead=${num(planA.brakeLead, 1)} trim=(${num(planA.brakeTrim.x, 1)},${num(planA.brakeTrim.y, 1)})`);
  console.log(`  [航程] result=${voyageA.result} 耗油=${num(voyageA.frames[0].fuel - last.fuel, 1)}u 事件=${voyageA.events.map(e => e.label).join(' / ')}`);
  check('推荐方案合规锁住', Boolean(dock) && voyageA.result === 'delivered', `result=${voyageA.result}`);
  check('航程记录止于首次有效锁住时刻', Boolean(dock) && Math.abs(last.time - dock!.time) < 1e-9,
    dock ? `锁住 ${num(dock.time, 1)} = 末帧 ${num(last.time, 1)}` : '无锁住事件');
  check('未逾期', Boolean(dock) && dock!.time <= order.deadline, dock ? `${num(dock.time, 1)} ≤ ${num(order.deadline, 1)}` : '');
  const analysis = analyzeApproach(voyageA.frames, 'comet')!;
  const inside = analysis.samples.filter(s => s.inside);
  const spec = port('comet').dock!;
  check('入站段全程相对速度达标', inside.every(s => s.relSpeed <= spec.maxRelativeSpeed + 1e-6),
    `廊内峰值 ${num(Math.max(...inside.map(s => s.relSpeed)))} ≤ ${spec.maxRelativeSpeed}`);
  check('入站段全程朝向达标', inside.every(s => s.relSpeed <= .6 || s.headingError <= spec.maxHeadingError + 1e-6),
    `廊内峰值 ${num(Math.max(...inside.map(s => s.headingError)), 3)} ≤ ${spec.maxHeadingError} rad`);
  check('入站段无超限/穿壁样本', analysis.samples.every(s => s.status === 'outside' || s.status === 'ok' || s.status === 'locked'));
  check('末样本状态为已锁定', analysis.samples.at(-1)!.status === 'locked');
}

// ---------- 3. 对照案例：同末端位置，只有一条进站合规 ----------
{
  const c = getComparison();
  const endA = c.a.frames.at(-1)!;
  const endB = c.b.frames.at(-1)!;
  const gap = length(sub(endA.position, endB.position));
  console.log(`  [对照] A=${c.a.result}@${num(endA.time, 1)} B=${c.b.result}@${num(endB.time, 1)} 末端间距=${num(gap, 3)}`);
  console.log(`  [对照] B 事件=${c.b.events.map(e => e.label).join(' / ')}`);
  check('A 合规交付', c.a.result === 'delivered');
  check('B 被判不合规', c.b.result === 'rejected');
  check('末端位置相同', gap < .8, `间距 ${num(gap, 3)} u`);
  check('末端时刻一致', Math.abs(endA.time - endB.time) < .6, `Δt=${num(Math.abs(endA.time - endB.time), 2)}`);
  check('旧判定（末帧距离+速差）双双放行', c.oldRulePass.a && c.oldRulePass.b,
    `A=${c.oldRulePass.a} B=${c.oldRulePass.b}`);
  check('B 记录含穿壁/硬闯事件', c.b.events.some(e => e.kind === 'miss' && /穿壁|硬闯|未由入口/.test(e.label)));
}

// ---------- 4. 侧壁穿越必判不合规 ----------
{
  const brakeTime = t0 + planA.wait + planA.coast - planA.brakeLead;
  const dt = brakeTime - (t0 + planA.wait);
  // 把入口瞄准点横向偏移到侧壁之外，滑入段必然穿壁
  const shift = rotate(vec(0, 6.5), dockAngle('comet', brakeTime));
  const plan: FlightPlan = {
    ...planA,
    correction: add(planA.correction, vec(shift.x / dt, shift.y / dt)),
  };
  const voyage = simulateVoyage({ id: 2, order, plan, cargoIds: ice.cargoIds, time: t0, fuel: FUEL_CAPACITY });
  console.log(`  [穿壁] result=${voyage.result} 事件=${voyage.events.map(e => e.label).join(' / ')}`);
  check('侧壁穿越判不合规', voyage.result === 'rejected');
  check('穿壁事件被记录', voyage.events.some(e => e.kind === 'miss' && e.label.includes('穿越侧壁')));
}

// ---------- 5. 圆轨港回归：推荐方案照常交付 ----------
{
  const med = CONTRACTS.find(c => c.id === 'med')!;
  const orderMed = acceptOrder(med, 0);
  const plan = choosePlan(orderMed, 0, shipMass(med.cargoIds));
  const voyage = simulateVoyage({ id: 3, order: orderMed, plan, cargoIds: med.cargoIds, time: 0, fuel: FUEL_CAPACITY });
  check('圆轨港推荐方案交付', voyage.result === 'delivered', `result=${voyage.result}`);
  const dock = voyage.events.find(e => e.kind === 'dock');
  check('圆轨港记录止于交会时刻', Boolean(dock) && voyage.frames.at(-1)!.time === dock!.time);
}

// ---------- 6. 彗尾站回程订单（椭圆港发射） ----------
{
  const ore = CONTRACTS.find(c => c.id === 'ore')!;
  const orderOre = acceptOrder(ore, 0);
  const plan = choosePlan(orderOre, 0, shipMass(ore.cargoIds));
  const voyage = simulateVoyage({ id: 4, order: orderOre, plan, cargoIds: ore.cargoIds, time: 0, fuel: FUEL_CAPACITY });
  check('彗尾站回程订单交付', voyage.result === 'delivered', `result=${voyage.result}`);
}

// ---------- 7. 不同轨道相位下推荐方案均可用 ----------
{
  for (const t of [0, 40, 90, 160, 220]) {
    const orderT = acceptOrder(ice, t);
    const plan = chooseApproachPlan(orderT, t);
    const voyage = simulateVoyage({ id: 5, order: orderT, plan, cargoIds: ice.cargoIds, time: t, fuel: FUEL_CAPACITY });
    const docked = voyage.events.some(e => e.kind === 'dock');
    check(`t=${t} 推荐方案可锁住`, docked, `result=${voyage.result} coast=${plan.coast} lead=${plan.brakeLead.toFixed(1)}`);
  }
  const jade2comet = CONTRACTS.find(c => c.id === 'sup')!;
  const orderS = acceptOrder(jade2comet, 30);
  const planS = chooseApproachPlan(orderS, 30);
  const voyageS = simulateVoyage({ id: 6, order: orderS, plan: planS, cargoIds: jade2comet.cargoIds, time: 30, fuel: FUEL_CAPACITY });
  check('翡翠→彗尾订单可锁住', voyageS.events.some(e => e.kind === 'dock'), `result=${voyageS.result}`);
}

console.log(failures === 0 ? '\n全部通过' : `\n${failures} 项未通过`);
process.exit(failures === 0 ? 0 : 1);
