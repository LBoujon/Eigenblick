import type { ChemDataset } from '../types';
import { createButaneScanDemo } from './butaneScan';
import { createEthenePiCubeDemo } from './ethenePiCube';
import { createPnaTheodoreDemo } from './pnaTheodore';
import { createSn2Demo } from './sn2TransitionState';
import { createWaterElfDemo } from './waterElf';

export interface DemoEntry {
  id: 'sn2' | 'scan' | 'cube' | 'elf' | 'pna';
  labelKey: 'demoSn2' | 'demoScan' | 'demoCube' | 'demoElf' | 'demoPna';
  initialFrameIndex?: number;
  load: () => ChemDataset;
}

export const DEMOS: DemoEntry[] = [
  { id: 'sn2', labelKey: 'demoSn2', initialFrameIndex: 4, load: createSn2Demo },
  { id: 'scan', labelKey: 'demoScan', initialFrameIndex: 9, load: createButaneScanDemo },
  { id: 'cube', labelKey: 'demoCube', initialFrameIndex: 0, load: createEthenePiCubeDemo },
  { id: 'elf', labelKey: 'demoElf', initialFrameIndex: 0, load: createWaterElfDemo },
  { id: 'pna', labelKey: 'demoPna', initialFrameIndex: 0, load: createPnaTheodoreDemo },
];
