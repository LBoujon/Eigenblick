import type { ChemDataset } from '../types';
import { createButaneScanDemo } from './butaneScan';
import { createEthenePiCubeDemo } from './ethenePiCube';
import { createSn2Demo } from './sn2TransitionState';

export interface DemoEntry {
  id: 'sn2' | 'scan' | 'cube';
  labelKey: 'demoSn2' | 'demoScan' | 'demoCube';
  initialFrameIndex?: number;
  load: () => ChemDataset;
}

export const DEMOS: DemoEntry[] = [
  { id: 'sn2', labelKey: 'demoSn2', initialFrameIndex: 4, load: createSn2Demo },
  { id: 'scan', labelKey: 'demoScan', initialFrameIndex: 9, load: createButaneScanDemo },
  { id: 'cube', labelKey: 'demoCube', initialFrameIndex: 0, load: createEthenePiCubeDemo },
];
