import {
  evaluateElfGrid,
  evaluateEspOnExactDensityGrid,
  evaluateMoGrid,
} from '../chemistry/moEvaluator';
import { optimizeGeometryUff, type OptimizeResult } from '../chemistry/uffOptimizer';
import { extractIsosurfaceMesh, type IsosurfaceMeshData } from '../renderer/marchingCubes';
import type { Atom, Bond, CubeVolume, ElfColorMode, OrbitalBasis } from '../types';
import type { ComputeWorkerRequest, ComputeWorkerResponse } from './computeWorker';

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

export async function runIsosurfaceInWorker(
  cube: CubeVolume,
  isoValue: number,
  sign: 1 | -1,
  elfColorMode?: ElfColorMode,
): Promise<IsosurfaceMeshData> {
  const w = getWorker();
  if (!w) {
    return extractIsosurfaceMesh(cube, isoValue, sign, elfColorMode);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = { id, type: 'iso', cube, isoValue, sign, elfColorMode };
  return new Promise<IsosurfaceMeshData>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage(req);
  }).catch(() => extractIsosurfaceMesh(cube, isoValue, sign, elfColorMode));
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
    return evaluateEspOnExactDensityGrid(basis, atoms, gridSize);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = { id, type: 'esp-exact', basis, atoms, gridSize };
  return new Promise<CubeVolume>((resolve, reject) => {
    espPending = { id, resolve, reject };
    w.postMessage(req);
  }).catch((err) => {
    if (err instanceof Error && err.message === 'ESP_SUPERSEDED') {
      throw err;
    }
    return evaluateEspOnExactDensityGrid(basis, atoms, gridSize);
  });
}
