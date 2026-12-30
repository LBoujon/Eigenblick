import {
  evaluateElfGrid,
  evaluateEspOnExactDensityGrid,
  evaluateMoGrid,
} from '../chemistry/moEvaluator';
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
    }
  | {
      id: number;
      type: 'mo';
      basis: OrbitalBasis;
      atoms: Atom[];
      moIndex: number;
      gridSize: number;
    }
  | {
      id: number;
      type: 'esp-exact';
      basis: OrbitalBasis;
      atoms: Atom[];
      gridSize: number;
    };

export type ComputeWorkerResponse =
  | { id: number; type: 'uff'; ok: true; result: OptimizeResult }
  | { id: number; type: 'iso'; ok: true; result: IsosurfaceMeshData }
  | { id: number; type: 'elf'; ok: true; result: CubeVolume }
  | { id: number; type: 'mo'; ok: true; result: CubeVolume }
  | { id: number; type: 'esp-exact'; ok: true; result: CubeVolume }
  | { id: number; type: 'uff' | 'iso' | 'elf' | 'mo' | 'esp-exact'; ok: false; error: string };

interface WorkerLikeScope {
  onmessage: ((ev: MessageEvent<ComputeWorkerRequest>) => void) | null;
  postMessage: (message: ComputeWorkerResponse, transfer?: Transferable[]) => void;
}

const ctx = self as unknown as WorkerLikeScope;

function collectCubeTransfers(result: CubeVolume): Transferable[] {
  const transfers: Transferable[] = [];
  const seen = new Set<ArrayBuffer>();
  const addBuf = (arr?: Float32Array | Uint8Array) => {
    if (arr && arr.buffer instanceof ArrayBuffer && !seen.has(arr.buffer)) {
      seen.add(arr.buffer);
      transfers.push(arr.buffer);
    }
  };
  addBuf(result.data);
  addBuf(result.espColorData);
  addBuf(result.elfBasinData);
  addBuf(result.elfDensityData);
  return transfers;
}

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
      ctx.postMessage(reply, collectCubeTransfers(result));
      return;
    }

    if (msg.type === 'mo') {
      const result = evaluateMoGrid(msg.basis, msg.atoms, msg.moIndex, msg.gridSize);
      const reply: ComputeWorkerResponse = { id: msg.id, type: 'mo', ok: true, result };
      ctx.postMessage(reply, collectCubeTransfers(result));
      return;
    }

    if (msg.type === 'esp-exact') {
      const result = evaluateEspOnExactDensityGrid(msg.basis, msg.atoms, msg.gridSize);
      const reply: ComputeWorkerResponse = { id: msg.id, type: 'esp-exact', ok: true, result };
      ctx.postMessage(reply, collectCubeTransfers(result));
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
