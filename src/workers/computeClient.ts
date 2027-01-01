import {
  evaluateElfGrid,
  evaluateEspOnExactDensityGrid,
  evaluateExactQmEspOnMeshVertices,
  evaluateMoGrid,
} from '../chemistry/moEvaluator';
import {
  analyzeTheodoreWithBasis,
  prepareTheodoreMoVectors,
  type FragmentTransitionInput,
  type PreparedTheodoreMoVectors,
  type TheodoreBasisAnalysisResult,
} from '../chemistry/theodore';
import { optimizeGeometryUff, type OptimizeResult } from '../chemistry/uffOptimizer';
import { extractIsosurfaceMesh, type IsosurfaceMeshData } from '../renderer/marchingCubes';
import type { Atom, Bond, CubeVolume, ElfColorMode, OrbitalBasis } from '../types';
import type { ComputeWorkerRequest, ComputeWorkerResponse, EspExactIsoContext } from './computeWorker';

type PendingEntry = {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
};

let workerInstance: Worker | null = null;
let workerDisabled = false;
let espWorkerInstance: Worker | null = null;
let espWorkerDisabled = false;
let espPending: { id: number; resolve: (v: CubeVolume) => void; reject: (e: unknown) => void } | null = null;
let nextRequestId = 1;
const pending = new Map<number, PendingEntry>();
const fallbackTheodoreCache = new Map<string, PreparedTheodoreMoVectors>();

function runTheodoreLocalFallback(
  cacheKey: string,
  basis: OrbitalBasis,
  atoms: Atom[],
  fragmentIds: number[],
  transitions: FragmentTransitionInput[],
  fragmentLabels?: string[],
): TheodoreBasisAnalysisResult {
  let prepared = fallbackTheodoreCache.get(cacheKey);
  if (!prepared) {
    prepared = prepareTheodoreMoVectors(basis, atoms);
    if (fallbackTheodoreCache.size >= 4) {
      const oldest = fallbackTheodoreCache.keys().next().value;
      if (oldest !== undefined) fallbackTheodoreCache.delete(oldest);
    }
    fallbackTheodoreCache.set(cacheKey, prepared);
  }
  return analyzeTheodoreWithBasis(basis, fragmentIds, transitions, atoms, prepared, fragmentLabels);
}

function getWorker(): Worker | null {
  if (workerDisabled || typeof Worker === 'undefined') return null;
  if (workerInstance) return workerInstance;
  try {
    const w = new Worker(new URL('./computeWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<ComputeWorkerResponse>) => {
      const msg = ev.data;
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(msg.result);
      } else {
        entry.reject(new Error(msg.error));
      }
    };
    w.onerror = (ev) => {
      const err = new Error(ev.message || 'Compute worker failed');
      for (const entry of pending.values()) {
        entry.reject(err);
      }
      pending.clear();
      workerInstance = null;
      workerDisabled = true;
    };
    workerInstance = w;
    return w;
  } catch {
    workerDisabled = true;
    return null;
  }
}

export async function runUffInWorker(
  atoms: Atom[],
  bonds?: Bond[],
  maxIterations = 100,
  frozenIndices?: number[],
): Promise<OptimizeResult> {
  const w = getWorker();
  if (!w) {
    const frozenSet = frozenIndices && frozenIndices.length > 0 ? new Set(frozenIndices) : undefined;
    return optimizeGeometryUff(atoms, bonds, maxIterations, frozenSet);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = { id, type: 'uff', atoms, bonds, maxIterations, frozenIndices };
  return new Promise<OptimizeResult>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage(req);
  }).catch(() => {
    const frozenSet = frozenIndices && frozenIndices.length > 0 ? new Set(frozenIndices) : undefined;
    return optimizeGeometryUff(atoms, bonds, maxIterations, frozenSet);
  });
}

function extractIsosurfaceLocalFallback(
  cube: CubeVolume,
  isoValue: number,
  sign: 1 | -1,
  elfColorMode?: ElfColorMode,
  espExactContext?: EspExactIsoContext,
): IsosurfaceMeshData {
  const result = extractIsosurfaceMesh(cube, isoValue, sign, elfColorMode);
  if (
    sign === 1 &&
    result.vertexCount > 0 &&
    espExactContext &&
    cube.kind === 'esp-mapped' &&
    cube.espSource === 'qm-exact'
  ) {
    const iso = Math.abs(isoValue);
    const outOfBand =
      !cube.espColorData ||
      !cube.espBandRange ||
      iso < cube.espBandRange[0] * 1.15 ||
      iso > cube.espBandRange[1] * 0.85;
    if (outOfBand) {
      const meshEsp = evaluateExactQmEspOnMeshVertices(
        espExactContext.basis,
        espExactContext.atoms,
        result.positions,
      );
      if (meshEsp) {
        result.colors = meshEsp.colors;
        result.espSpan = meshEsp.span;
      }
    }
  }
  return result;
}

export async function runIsosurfaceInWorker(
  cube: CubeVolume,
  isoValue: number,
  sign: 1 | -1,
  elfColorMode?: ElfColorMode,
  espExactContext?: EspExactIsoContext,
): Promise<IsosurfaceMeshData> {
  const w = getWorker();
  if (!w) {
    return extractIsosurfaceLocalFallback(cube, isoValue, sign, elfColorMode, espExactContext);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = {
    id,
    type: 'iso',
    cube,
    isoValue,
    sign,
    elfColorMode,
    espExactContext,
  };
  return new Promise<IsosurfaceMeshData>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage(req);
  }).catch(() => extractIsosurfaceLocalFallback(cube, isoValue, sign, elfColorMode, espExactContext));
}

export async function runElfInWorker(
  basis: OrbitalBasis,
  atoms: Atom[],
  gridSize = 28,
): Promise<CubeVolume> {
  const w = getWorker();
  if (!w) {
    return evaluateElfGrid(basis, atoms, gridSize);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = { id, type: 'elf', basis, atoms, gridSize };
  return new Promise<CubeVolume>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage(req);
  }).catch(() => evaluateElfGrid(basis, atoms, gridSize));
}

export async function runMoInWorker(
  basis: OrbitalBasis,
  atoms: Atom[],
  moIndex: number,
  gridSize = 28,
): Promise<CubeVolume> {
  const w = getWorker();
  if (!w) {
    return evaluateMoGrid(basis, atoms, moIndex, gridSize);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = { id, type: 'mo', basis, atoms, moIndex, gridSize };
  return new Promise<CubeVolume>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage(req);
  }).catch(() => evaluateMoGrid(basis, atoms, moIndex, gridSize));
}

export async function runTheodoreInWorker(
  cacheKey: string,
  basis: OrbitalBasis,
  atoms: Atom[],
  fragmentIds: number[],
  transitions: FragmentTransitionInput[],
  fragmentLabels?: string[],
): Promise<TheodoreBasisAnalysisResult> {
  const w = getWorker();
  if (!w) {
    return runTheodoreLocalFallback(cacheKey, basis, atoms, fragmentIds, transitions, fragmentLabels);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = {
    id,
    type: 'theodore',
    cacheKey,
    basis,
    atoms,
    fragmentIds,
    fragmentLabels,
    transitions,
  };
  return new Promise<TheodoreBasisAnalysisResult>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage(req);
  }).catch(() => runTheodoreLocalFallback(cacheKey, basis, atoms, fragmentIds, transitions, fragmentLabels));
}

function getEspWorker(): Worker | null {
  if (espWorkerDisabled || typeof Worker === 'undefined') return null;
  if (espWorkerInstance) return espWorkerInstance;
  try {
    const w = new Worker(new URL('./computeWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<ComputeWorkerResponse>) => {
      const msg = ev.data;
      if (!espPending || espPending.id !== msg.id) return;
      const entry = espPending;
      espPending = null;
      if (msg.ok) {
        entry.resolve(msg.result as CubeVolume);
      } else {
        entry.reject(new Error(msg.error));
      }
    };
    w.onerror = (ev) => {
      const err = new Error(ev.message || 'ESP compute worker failed');
      if (espPending) {
        espPending.reject(err);
        espPending = null;
      }
      espWorkerInstance = null;
      espWorkerDisabled = true;
    };
    espWorkerInstance = w;
    return w;
  } catch {
    espWorkerDisabled = true;
    return null;
  }
}

export async function runEspExactInWorker(
  basis: OrbitalBasis,
  atoms: Atom[],
  gridSize = 26,
  targetIso?: number,
): Promise<CubeVolume> {
  // Abort any in-flight exact ESP job so CPU is freed immediately for the latest request
  if (espPending && espWorkerInstance) {
    const stale = espPending;
    espPending = null;
    espWorkerInstance.terminate();
    espWorkerInstance = null;
    stale.reject(new Error('ESP_SUPERSEDED'));
  }

  const w = getEspWorker();
  if (!w) {
    return evaluateEspOnExactDensityGrid(basis, atoms, gridSize, true, targetIso);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = { id, type: 'esp-exact', basis, atoms, gridSize, targetIso };
  return new Promise<CubeVolume>((resolve, reject) => {
    espPending = { id, resolve, reject };
    w.postMessage(req);
  }).catch((err) => {
    if (err instanceof Error && err.message === 'ESP_SUPERSEDED') {
      throw err;
    }
    return evaluateEspOnExactDensityGrid(basis, atoms, gridSize, true, targetIso);
  });
}
