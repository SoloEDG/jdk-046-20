import type { Contract } from '../../../shared/document';

export const CONTRACTS: readonly Contract[] = [
  { id: 'med', title: '翡翠医疗补给', origin: 'dawn', target: 'jade', cargoIds: ['medicine'], duration: 56, reward: 540 },
  { id: 'geo', title: '余烬矿样送检', origin: 'dawn', target: 'ember', cargoIds: ['samples'], duration: 97, reward: 720 },
  { id: 'pwr', title: '边站电芯换装', origin: 'jade', target: 'ember', cargoIds: ['cells'], duration: 78, reward: 680 },
  { id: 'mec', title: '曙光阀组补货', origin: 'ember', target: 'dawn', cargoIds: ['valves'], duration: 74, reward: 640 },
  { id: 'exp', title: '翡翠加急件', origin: 'dawn', target: 'jade', cargoIds: ['medicine', 'samples'], duration: 34, reward: 960 },
  { id: 'ice', title: '彗尾冰芯送检', origin: 'dawn', target: 'comet', cargoIds: ['samples'], duration: 110, reward: 980 },
  { id: 'sup', title: '彗尾值守补给', origin: 'jade', target: 'comet', cargoIds: ['medicine', 'cells'], duration: 130, reward: 1050 },
  { id: 'ore', title: '彗尾矿砂回程', origin: 'comet', target: 'ember', cargoIds: ['samples', 'valves'], duration: 100, reward: 900 },
];
