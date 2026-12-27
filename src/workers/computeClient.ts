import { optimizeGeometryUff, type OptimizeResult } from '../chemistry/uffOptimizer';
import { extractIsosurfaceMesh, type IsosurfaceMeshData } from '../renderer/marchingCubes';
import type { Atom, Bond, CubeVolume } from '../types';
import type { ComputeWorkerRequest, ComputeWorkerResponse } from './computeWorker';

type PendingEntry = {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
};

let workerInstance: Worker | null = null;
let workerDisabled = false;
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
): Promise<IsosurfaceMeshData> {
  const w = getWorker();
  if (!w) {
    return extractIsosurfaceMesh(cube, isoValue, sign);
  }
  const id = nextRequestId++;
  const req: ComputeWorkerRequest = { id, type: 'iso', cube, isoValue, sign };
  return new Promise<IsosurfaceMeshData>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
    });
    w.postMessage(req);
  }).catch(() => extractIsosurfaceMesh(cube, isoValue, sign));
}
