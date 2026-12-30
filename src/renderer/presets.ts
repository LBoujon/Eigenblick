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
  labelKey:
    | 'bgDark'
    | 'bgCharcoal'
    | 'bgDeepTeal'
    | 'bgMidSlate'
    | 'bgWhite'
    | 'bgWarmPaper'
    | 'bgLavender'
    | 'bgSage';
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
    | 'outClassicStudio'
    | 'outOrbitals';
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
    canvasBgId: 'white',
    renderPreset: 'glossy-ball-stick',
    atomScale: 0.44,
    bondScale: 0.10,
    outlineWidth: 0,
    ambientIntensity: 0.62,
    lightIntensity: 1.08,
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
    bondScale: 0.092,
    outlineWidth: 0.038,
    ambientIntensity: 0.85,
    lightIntensity: 0.85,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 4,
  },
  presentation: {
    id: 'presentation',
    labelKey: 'outPresentation',
    canvasBgId: 'lavender-blue',
    renderPreset: 'glossy-ball-stick',
    atomScale: 0.48,
    bondScale: 0.12,
    outlineWidth: 0,
    ambientIntensity: 0.64,
    lightIntensity: 1.15,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 3,
  },
  'dark-presentation': {
    id: 'dark-presentation',
    labelKey: 'outDarkPresentation',
    canvasBgId: 'charcoal',
    renderPreset: 'glossy-ball-stick',
    atomScale: 0.49,
    bondScale: 0.12,
    outlineWidth: 0,
    ambientIntensity: 0.64,
    lightIntensity: 1.25,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 3,
  },
  poster: {
    id: 'poster',
    labelKey: 'outPoster',
    canvasBgId: 'warm-paper',
    renderPreset: 'ceramic',
    atomScale: 0.50,
    bondScale: 0.12,
    outlineWidth: 0,
    ambientIntensity: 0.62,
    lightIntensity: 1.18,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 4,
  },
  thesis: {
    id: 'thesis',
    labelKey: 'outThesis',
    canvasBgId: 'white',
    renderPreset: 'matte-studio',
    atomScale: 0.43,
    bondScale: 0.095,
    outlineWidth: 0,
    ambientIntensity: 0.66,
    lightIntensity: 1.02,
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
    ambientIntensity: 0.64,
    lightIntensity: 1.12,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 3,
  },
  orbitals: {
    id: 'orbitals',
    labelKey: 'outOrbitals',
    canvasBgId: 'deep-teal',
    renderPreset: 'glossy-ball-stick',
    atomScale: 0.36,
    bondScale: 0.085,
    outlineWidth: 0,
    ambientIntensity: 0.58,
    lightIntensity: 1.22,
    showLabels: false,
    sphereQuality: 'high',
    recommendedPngScale: 4,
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
  'orbitals',
];

export const CANVAS_BGS: Record<Exclude<CanvasBgId, 'custom'>, CanvasBgConfig> = {
  white: { id: 'white', labelKey: 'bgWhite', hex: '#ffffff', isLight: true },
  'warm-paper': { id: 'warm-paper', labelKey: 'bgWarmPaper', hex: '#f5f1e8', isLight: true },
  'lavender-blue': { id: 'lavender-blue', labelKey: 'bgLavender', hex: '#c6c8e8', isLight: true },
  sage: { id: 'sage', labelKey: 'bgSage', hex: '#eaf2ee', isLight: true },
  'mid-slate': { id: 'mid-slate', labelKey: 'bgMidSlate', hex: '#2c3648', isLight: false },
  charcoal: { id: 'charcoal', labelKey: 'bgCharcoal', hex: '#1f242d', isLight: false },
  'deep-teal': { id: 'deep-teal', labelKey: 'bgDeepTeal', hex: '#0f1f24', isLight: false },
  dark: { id: 'dark', labelKey: 'bgDark', hex: '#090b10', isLight: false },
};

export const CANVAS_BG_ORDER: Exclude<CanvasBgId, 'custom'>[] = [
  'white',
  'warm-paper',
  'lavender-blue',
  'sage',
  'mid-slate',
  'charcoal',
  'deep-teal',
  'dark',
];

export function resolveCanvasBgHex(canvasBgId: CanvasBgId, override: string | null): string {
  if (canvasBgId === 'custom' && override) return override;
  const preset = canvasBgId !== 'custom' ? CANVAS_BGS[canvasBgId] : null;
  return preset ? preset.hex : override || '#ffffff';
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
    bondColorLight: '#6e7787',
    bondColorDark: '#7a8496',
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
    bondColorLight: '#7a8599',
    bondColorDark: '#8792a6',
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
    bondColorLight: '#6e7787',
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
    bondColorLight: '#7c8698',
    bondColorDark: '#8e98aa',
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
    bondColorLight: '#6f798a',
    bondColorDark: '#929bad',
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
    bondColorLight: '#6b778c',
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
    bondColorLight: '#6a7486',
    bondColorDark: '#7a8498',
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
    bondColorLight: '#566073',
    bondColorDark: '#9aa6bd',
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
    bondColorLight: '#7a8599',
    bondColorDark: '#8792a6',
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
  H: '#e2e7ef',
  C: '#5f6878',
  N: '#3050f8',
  O: '#e62e2e',
  F: '#4fc95f',
  P: '#f07800',
  S: '#d4be1c',
  Cl: '#1eb838',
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
