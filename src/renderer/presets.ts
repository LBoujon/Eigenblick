import type { CanvasBgId, OutputPresetId, RenderPresetId, SphereQuality } from '../types';

export type MaterialKind = 'toon' | 'matte' | 'glossy' | 'ceramic' | 'metallic' | 'glass';

export interface PresetConfig {
  id: RenderPresetId;
  labelKey:
    | 'presetPaperInk'
    | 'presetMatte'
    | 'presetGlossy'
    | 'presetSplitClassic'
    | 'presetCeramic'
    | 'presetMetallic'
    | 'presetGlass'
    | 'presetLicorice'
    | 'presetWireframe'
    | 'presetSpacefill';
  defaultAtomScale: number;
  defaultBondScale: number;
  defaultOutlineWidth: number;
  showBonds: boolean;
  splitBonds?: boolean;
  useVdw: boolean;
  uniformLicorice: boolean;
  palette: 'ink' | 'pastel' | 'cpk' | 'classic-split';
  material: MaterialKind;
  bondColorLight: string;
  bondColorDark: string;
}

export interface CanvasBgConfig {
  id: Exclude<CanvasBgId, 'custom'>;
  labelKey: 'bgSlate' | 'bgDark' | 'bgWhite' | 'bgWarmPaper' | 'bgLavender';
  hex: string;
  isLight: boolean;
}

export interface OutputPresetConfig {
  id: OutputPresetId;
  labelKey:
    | 'outStandard'
    | 'outPublication'
    | 'outPresentation'
    | 'outDarkPresentation'
    | 'outPoster'
    | 'outThesis'
    | 'outClassicStudio';
  canvasBgId: Exclude<CanvasBgId, 'custom'>;
  renderPreset: RenderPresetId;
  atomScale: number;
  bondScale: number;
  outlineWidth: number;
  ambientIntensity: number;
  lightIntensity: number;
  showLabels: boolean;
  sphereQuality: SphereQuality;
  recommendedPngScale: 2 | 3 | 4;
}

export const OUTPUT_PRESETS: Record<OutputPresetId, OutputPresetConfig> = {
  standard: {
    id: 'standard',
    labelKey: 'outStandard',
    canvasBgId: 'slate',
    renderPreset: 'glossy-ball-stick',
    atomScale: 0.44,
    bondScale: 0.10,
    outlineWidth: 0,
    ambientIntensity: 0.55,
    lightIntensity: 1.1,
    showLabels: false,
    sphereQuality: 'medium',
    recommendedPngScale: 2,
  },
  publication: {
    id: 'publication',
    labelKey: 'outPublication',
    canvasBgId: 'white',
    renderPreset: 'paper-ink',
    atomScale: 0.42,
    bondScale: 0.09,
    outlineWidth: 0.044,
    ambientIntensity: 0.90,
    lightIntensity: 0.78,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 4,
  },
  presentation: {
    id: 'presentation',
    labelKey: 'outPresentation',
    canvasBgId: 'white',
    renderPreset: 'matte-studio',
    atomScale: 0.50,
    bondScale: 0.12,
    outlineWidth: 0,
    ambientIntensity: 0.68,
    lightIntensity: 1.22,
    showLabels: true,
    sphereQuality: 'high',
    recommendedPngScale: 3,
  },
  'dark-presentation': {
    id: 'dark-presentation',
    labelKey: 'outDarkPresentation',
    canvasBgId: 'dark',
    renderPreset: 'glossy-ball-stick',
    atomScale: 0.50,
    bondScale: 0.12,
    outlineWidth: 0,
    ambientIntensity: 0.60,
    lightIntensity: 1.32,
    showLabels: true,
    sphereQuality: 'high',
    recommendedPngScale: 3,
  },
  poster: {
    id: 'poster',
    labelKey: 'outPoster',
    canvasBgId: 'warm-paper',
    renderPreset: 'ceramic',
    atomScale: 0.54,
    bondScale: 0.13,
    outlineWidth: 0,
    ambientIntensity: 0.72,
    lightIntensity: 1.28,
    showLabels: true,
    sphereQuality: 'high',
    recommendedPngScale: 4,
  },
  thesis: {
    id: 'thesis',
    labelKey: 'outThesis',
    canvasBgId: 'white',
    renderPreset: 'ceramic',
    atomScale: 0.44,
    bondScale: 0.098,
    outlineWidth: 0,
    ambientIntensity: 0.68,
    lightIntensity: 1.05,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 3,
  },
  'classic-studio': {
    id: 'classic-studio',
    labelKey: 'outClassicStudio',
    canvasBgId: 'lavender-blue',
    renderPreset: 'split-ball-stick',
    atomScale: 0.43,
    bondScale: 0.118,
    outlineWidth: 0,
    ambientIntensity: 0.66,
    lightIntensity: 1.24,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 3,
  },
};

export const OUTPUT_PRESET_ORDER: OutputPresetId[] = [
  'standard',
  'publication',
  'presentation',
  'dark-presentation',
  'poster',
  'thesis',
  'classic-studio',
];

export const CANVAS_BGS: Record<Exclude<CanvasBgId, 'custom'>, CanvasBgConfig> = {
  slate: { id: 'slate', labelKey: 'bgSlate', hex: '#12151e', isLight: false },
  dark: { id: 'dark', labelKey: 'bgDark', hex: '#090b10', isLight: false },
  white: { id: 'white', labelKey: 'bgWhite', hex: '#ffffff', isLight: true },
  'warm-paper': { id: 'warm-paper', labelKey: 'bgWarmPaper', hex: '#f5f1e8', isLight: true },
  'lavender-blue': { id: 'lavender-blue', labelKey: 'bgLavender', hex: '#a3adc7', isLight: true },
};

export const CANVAS_BG_ORDER: Exclude<CanvasBgId, 'custom'>[] = [
  'slate',
  'dark',
  'white',
  'warm-paper',
  'lavender-blue',
];

export function resolveCanvasBgHex(canvasBgId: CanvasBgId, override: string | null): string {
  if (canvasBgId === 'custom' && override) return override;
  const preset = canvasBgId !== 'custom' ? CANVAS_BGS[canvasBgId] : null;
  return preset ? preset.hex : override || '#12151e';
}

export const RENDER_PRESETS: Record<RenderPresetId, PresetConfig> = {
  'paper-ink': {
    id: 'paper-ink',
    labelKey: 'presetPaperInk',
    defaultAtomScale: 0.44,
    defaultBondScale: 0.10,
    defaultOutlineWidth: 0.042,
    showBonds: true,
    useVdw: false,
    uniformLicorice: false,
    palette: 'ink',
    material: 'toon',
    bondColorLight: '#2d3340',
    bondColorDark: '#9aa4b8',
  },
  'matte-studio': {
    id: 'matte-studio',
    labelKey: 'presetMatte',
    defaultAtomScale: 0.46,
    defaultBondScale: 0.105,
    defaultOutlineWidth: 0,
    showBonds: true,
    useVdw: false,
    uniformLicorice: false,
    palette: 'pastel',
    material: 'matte',
    bondColorLight: '#aeb6c4',
    bondColorDark: '#5b6476',
  },
  'glossy-ball-stick': {
    id: 'glossy-ball-stick',
    labelKey: 'presetGlossy',
    defaultAtomScale: 0.44,
    defaultBondScale: 0.10,
    defaultOutlineWidth: 0,
    showBonds: true,
    useVdw: false,
    uniformLicorice: false,
    palette: 'cpk',
    material: 'glossy',
    bondColorLight: '#cbd5e1',
    bondColorDark: '#7c8598',
  },
  'split-ball-stick': {
    id: 'split-ball-stick',
    labelKey: 'presetSplitClassic',
    defaultAtomScale: 0.43,
    defaultBondScale: 0.118,
    defaultOutlineWidth: 0,
    showBonds: true,
    splitBonds: true,
    useVdw: false,
    uniformLicorice: false,
    palette: 'classic-split',
    material: 'glossy',
    bondColorLight: '#969696',
    bondColorDark: '#969696',
  },
  ceramic: {
    id: 'ceramic',
    labelKey: 'presetCeramic',
    defaultAtomScale: 0.46,
    defaultBondScale: 0.102,
    defaultOutlineWidth: 0,
    showBonds: true,
    useVdw: false,
    uniformLicorice: false,
    palette: 'pastel',
    material: 'ceramic',
    bondColorLight: '#d8dde6',
    bondColorDark: '#8892a4',
  },
  metallic: {
    id: 'metallic',
    labelKey: 'presetMetallic',
    defaultAtomScale: 0.45,
    defaultBondScale: 0.10,
    defaultOutlineWidth: 0,
    showBonds: true,
    useVdw: false,
    uniformLicorice: false,
    palette: 'cpk',
    material: 'metallic',
    bondColorLight: '#b4bcc9',
    bondColorDark: '#8c95a6',
  },
  glass: {
    id: 'glass',
    labelKey: 'presetGlass',
    defaultAtomScale: 0.48,
    defaultBondScale: 0.09,
    defaultOutlineWidth: 0,
    showBonds: true,
    useVdw: false,
    uniformLicorice: false,
    palette: 'cpk',
    material: 'glass',
    bondColorLight: '#cbd5e1',
    bondColorDark: '#8e9ab0',
  },
  licorice: {
    id: 'licorice',
    labelKey: 'presetLicorice',
    defaultAtomScale: 0.145,
    defaultBondScale: 0.145,
    defaultOutlineWidth: 0,
    showBonds: true,
    useVdw: false,
    uniformLicorice: true,
    palette: 'cpk',
    material: 'matte',
    bondColorLight: '#b9c1cf',
    bondColorDark: '#6f798d',
  },
  wireframe: {
    id: 'wireframe',
    labelKey: 'presetWireframe',
    defaultAtomScale: 0.055,
    defaultBondScale: 0.055,
    defaultOutlineWidth: 0,
    showBonds: true,
    useVdw: false,
    uniformLicorice: true,
    palette: 'cpk',
    material: 'matte',
    bondColorLight: '#7b8496',
    bondColorDark: '#94a0b8',
  },
  spacefill: {
    id: 'spacefill',
    labelKey: 'presetSpacefill',
    defaultAtomScale: 0.95,
    defaultBondScale: 0,
    defaultOutlineWidth: 0,
    showBonds: false,
    useVdw: true,
    uniformLicorice: false,
    palette: 'cpk',
    material: 'glossy',
    bondColorLight: '#cbd5e1',
    bondColorDark: '#7c8598',
  },
};

export const PRESET_ORDER: RenderPresetId[] = [
  'paper-ink',
  'matte-studio',
  'glossy-ball-stick',
  'split-ball-stick',
  'ceramic',
  'metallic',
  'glass',
  'licorice',
  'wireframe',
  'spacefill',
];

export const CLASSIC_SPLIT_COLORS: Record<string, string> = {
  H: '#efefef',
  C: '#8c8c8c',
  N: '#3050f8',
  O: '#ff1f1f',
  F: '#90e050',
  P: '#ff8000',
  S: '#e6d226',
  Cl: '#1fd63d',
  Br: '#a62929',
  I: '#940094',
  Si: '#e6be8a',
  B: '#ffb5b5',
  Fe: '#e06633',
  Cu: '#c88033',
  Pd: '#006985',
  Pt: '#d0d0e0',
  Au: '#ffd123',
};
