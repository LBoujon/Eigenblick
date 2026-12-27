import type { ChemDataset, DrawerTab, EnergyUnit, Lang } from '../types';

export function BottomDrawer(_props: {
  lang: Lang;
  dataset: ChemDataset;
  open: boolean;
  onToggleOpen: () => void;
  tab: DrawerTab;
  onChangeTab: (tab: DrawerTab) => void;
  frameIndex: number;
  onSelectFrame: (idx: number) => void;
  trajPlaying: boolean;
  onToggleTrajPlay: () => void;
  energyUnit: EnergyUnit;
  onChangeEnergyUnit: (u: EnergyUnit) => void;
  onSelectMode: (idx: number | null) => void;
}) {
  return null;
}
