import { evaluateElfGrid } from '../chemistry/moEvaluator';
import { optimizeGeometryUff, type OptimizeResult } from '../chemistry/uffOptimizer';
import { extractIsosurfaceMesh, type IsosurfaceMeshData } from '../renderer/marchingCubes';
import type { Atom, Bond, CubeVolume, ElfColorMode, OrbitalBasis } from '../types';

export type ComputeWorkerRequest =
  | {
      id: number;
      type: 'uff';
      atoms: Atom[];
      bonds?: Bond[];
      maxIterations: number;
      frozenIndices?: number[];
    }
  | {
      id: number;
      type: 'iso';
      cube: CubeVolume;
      isoValue: number;
      sign: 1 | -1;
      elfColorMode?: ElfColorMode;
    }
  | {
      id: number;
      type: 'elf';
      basis: OrbitalBasis;
      atoms: Atom[];
      gridSize: number;
    };

export type ComputeWorkerResponse =
  | { id: number; type: 'uff'; ok: true; result: OptimizeResult }
  | { id: number; type: 'iso'; ok: true; result: IsosurfaceMeshData }
  | { id: number; type: 'elf'; ok: true; result: CubeVolume }
  | { id: number; type: 'uff' | 'iso' | 'elf'; ok: false; error: string };

interface WorkerLikeScope {
  onmessage: ((ev: MessageEvent<ComputeWorkerRequest>) => void) | null;
  postMessage: (message: ComputeWorkerResponse, transfer?: Transferable[]) => void;
}

const ctx = self as unknown as WorkerLikeScope;

ctx.onmessage = (ev: MessageEvent<ComputeWorkerRequest>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'uff') {
      const frozenSet = msg.frozenIndices && msg.frozenIndices.length > 0 ? new Set(msg.frozenIndices) : undefined;
      const result = optimizeGeometryUff(msg.atoms, msg.bonds, msg.maxIterations, frozenSet);
      const reply: ComputeWorkerResponse = { id: msg.id, type: 'uff', ok: true, result };
      ctx.postMessage(reply);
      return;
    }

    if (msg.type === 'iso') {
      const result = extractIsosurfaceMesh(msg.cube, msg.isoValue, msg.sign, msg.elfColorMode);
      const reply: ComputeWorkerResponse = { id: msg.id, type: 'iso', ok: true, result };
      const transfers: Transferable[] = [];
      if (result.positions.buffer instanceof ArrayBuffer) transfers.push(result.positions.buffer);
      if (result.normals.buffer instanceof ArrayBuffer && result.normals.buffer !== result.positions.buffer) {
        transfers.push(result.normals.buffer);
      }
      if (
        result.colors &&
        result.colors.buffer instanceof ArrayBuffer &&
        result.colors.buffer !== result.positions.buffer &&
        result.colors.buffer !== result.normals.buffer
      ) {
        transfers.push(result.colors.buffer);
      }
      ctx.postMessage(reply, transfers);
      return;
    }

    if (msg.type === 'elf') {
      const result = evaluateElfGrid(msg.basis, msg.atoms, msg.gridSize);
      const reply: ComputeWorkerResponse = { id: msg.id, type: 'elf', ok: true, result };
      const transfers: Transferable[] = [];
      if (result.data.buffer instanceof ArrayBuffer) transfers.push(result.data.buffer);
      if (
        result.elfBasinData &&
        result.elfBasinData.buffer instanceof ArrayBuffer &&
        result.elfBasinData.buffer !== result.data.buffer
      ) {
        transfers.push(result.elfBasinData.buffer);
      }
      if (
        result.elfDensityData &&
        result.elfDensityData.buffer instanceof ArrayBuffer &&
        result.elfDensityData.buffer !== result.data.buffer
      ) {
        transfers.push(result.elfDensityData.buffer);
      }
      ctx.postMessage(reply, transfers);
    }
  } catch (err) {
    const reply: ComputeWorkerResponse = {
      id: msg.id,
      type: msg.type,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    ctx.postMessage(reply);
  }
};
