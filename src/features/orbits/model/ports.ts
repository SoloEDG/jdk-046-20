import type { PortId } from '../../../shared/document';

/** 捕获廊：随站旋转的狭长入口，船必须由入口端进入、不穿侧壁地抵达锁点 */
export interface DockSpec {
  /** 廊道长度（入口端面到锁点） */
  length: number;
  /** 廊道宽度（两侧壁间距） */
  width: number;
  /** 锁点到站心的距离 */
  lockOffset: number;
  /** 站体自旋角速度 rad/tick（廊道入口随之旋转） */
  spin: number;
  /** 初始廊道朝向 rad */
  phase: number;
  /** 廊内允许的最大相对速度 */
  maxRelativeSpeed: number;
  /** 锁点允许的最大相对速度 */
  maxLockSpeed: number;
  /** 廊内允许的相对朝向偏差 rad（相对速度方向与进站轴向的夹角） */
  maxHeadingError: number;
}

export interface Port {
  id: PortId;
  name: string;
  code: string;
  /** 圆轨半径；非圆轨时为半长轴 */
  radius: number;
  period: number;
  phase: number;
  /** 轨道离心率，缺省/0 为圆轨 */
  eccentricity?: number;
  /** 近星点幅角 rad（仅非圆轨） */
  orientation?: number;
  captureRadius: number;
  captureSpeed: number;
  color: string;
  dock?: DockSpec;
}

export const PORTS: readonly Port[] = [
  { id: 'dawn', name: '曙光港', code: 'DAWN', radius: 72, period: 104, phase: 2.8, captureRadius: 4.5, captureSpeed: 2.4, color: '#72c9ed' },
  { id: 'jade', name: '翡翠站', code: 'JADE', radius: 132, period: 162, phase: -1.2, captureRadius: 5, captureSpeed: 2.7, color: '#88e2b8' },
  { id: 'ember', name: '余烬港', code: 'EMBER', radius: 184, period: 229, phase: .25, captureRadius: 6, captureSpeed: 2.8, color: '#f49c86' },
  {
    id: 'comet', name: '彗尾站', code: 'COMET', radius: 150, period: 300, phase: 1.1,
    eccentricity: .4, orientation: .9, captureRadius: 11, captureSpeed: 5.2, color: '#c3aef0',
    dock: {
      length: 16, width: 9, lockOffset: 8.5,
      spin: Math.PI * 2 / 260, phase: .4,
      maxRelativeSpeed: 5, maxLockSpeed: 4.6, maxHeadingError: .5,
    },
  },
];

export const port = (id: PortId) => PORTS.find(item => item.id === id)!;
