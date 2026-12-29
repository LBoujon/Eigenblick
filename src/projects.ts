import type { Atom, Bond, ChemDataset, Measurement } from './types';

export interface HistoryEntry {
  atoms: Atom[];
  customBonds: Bond[] | null;
}

export interface ProjectDoc {
  id: string;
  name: string;
  dataset: ChemDataset;
  frameIndex: number;
  customBonds: Bond[] | null;
  selectedAtoms: number[];
  frozenAtoms: number[];
  measurements: Measurement[];
  activeModeIndex: number | null;
  undo: HistoryEntry[];
  redo: HistoryEntry[];
  dirty: boolean;
}

export interface ProjectMeta {
  id: string;
  name: string;
  dirty: boolean;
}

export const PROJECTS_KEY = 'eigenblick:projects:v1';

export function makeProjectId(): string {
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function docFromDataset(dataset: ChemDataset, frameIndex = 0): ProjectDoc {
  return {
    id: makeProjectId(),
    name: dataset.name || 'Project',
    dataset,
    frameIndex: Math.min(Math.max(0, frameIndex), Math.max(0, dataset.frames.length - 1)),
    customBonds: null,
    selectedAtoms: [],
    frozenAtoms: [],
    measurements: [],
    activeModeIndex: dataset.modes.length > 0 ? 0 : null,
    undo: [],
    redo: [],
    dirty: false,
  };
}

function float32ToB64(f32: Float32Array): string {
  const bytes = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64ToFloat32(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

function uint8ToB64(u8: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function serializeProjectDoc(doc: ProjectDoc, stripCube = false): Record<string, unknown> {
  const ds = doc.dataset;
  const { rawText: _raw, cube, ...restDs } = ds;
  const serDs: Record<string, unknown> = { ...restDs };
  if (cube && !stripCube) {
    const { data, espColorData, elfBasinData, elfDensityData: _rho, ...restCube } = cube;
    serDs.cube = {
      ...restCube,
      dataB64: float32ToB64(data),
      ...(espColorData ? { espColorDataB64: float32ToB64(espColorData) } : {}),
      ...(elfBasinData ? { elfBasinDataB64: uint8ToB64(elfBasinData) } : {}),
    };
  }
  return {
    id: doc.id,
    name: doc.name,
    dataset: serDs,
    frameIndex: doc.frameIndex,
    customBonds: doc.customBonds,
    selectedAtoms: doc.selectedAtoms,
    frozenAtoms: doc.frozenAtoms,
    measurements: doc.measurements,
    activeModeIndex: doc.activeModeIndex,
    dirty: doc.dirty,
  };
}

export function reviveProjectDoc(raw: unknown): ProjectDoc | null {
  try {
    const r = raw as Record<string, any> | null;
    const ds = r?.dataset as (ChemDataset & { cube?: Record<string, any> }) | undefined;
    if (!r || !ds || !Array.isArray(ds.frames) || ds.frames.length === 0) return null;

    let cube = ds.cube;
    if (cube && typeof cube.dataB64 === 'string') {
      const { dataB64, espColorDataB64, elfBasinDataB64, ...rest } = cube;
      cube = {
        ...rest,
        data: b64ToFloat32(dataB64),
        ...(typeof espColorDataB64 === 'string' ? { espColorData: b64ToFloat32(espColorDataB64) } : {}),
        ...(typeof elfBasinDataB64 === 'string' ? { elfBasinData: b64ToUint8(elfBasinDataB64) } : {}),
      } as typeof cube;
    } else if (cube) {
      cube = undefined;
    }

    const asArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
    return {
      id: typeof r.id === 'string' && r.id ? r.id : makeProjectId(),
      name: typeof r.name === 'string' && r.name ? r.name : String(ds.name ?? 'Project'),
      dataset: { ...ds, cube } as ChemDataset,
      frameIndex: Number.isFinite(r.frameIndex) ? Math.max(0, Math.trunc(r.frameIndex)) : 0,
      customBonds: (r.customBonds ?? null) as Bond[] | null,
      selectedAtoms: asArray<number>(r.selectedAtoms),
      frozenAtoms: asArray<number>(r.frozenAtoms),
      measurements: asArray<Measurement>(r.measurements),
      activeModeIndex: Number.isFinite(r.activeModeIndex) ? Number(r.activeModeIndex) : null,
      undo: [],
      redo: [],
      dirty: false,
    };
  } catch {
    return null;
  }
}

export function loadPersistedProjects(): ProjectDoc[] {
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr.map(reviveProjectDoc).filter((d): d is ProjectDoc => d !== null);
  } catch {
    return [];
  }
}
