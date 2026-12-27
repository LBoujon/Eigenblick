import { optimizeGeometryUff, type OptimizeResult } from '../chemistry/uffOptimizer';
import { extractIsosurfaceMesh, type IsosurfaceMeshData } from '../renderer/marchingCubes';
import type { Atom, Bond, CubeVolume } from '../types';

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
    };

export type ComputeWorkerResponse =
  | { id: number; type: 'uff'; ok: true; result: OptimizeResult }
  | { id: number; type: 'iso'; ok: true; result: IsosurfaceMeshData }
  | { id: number; type: 'uff' | 'iso'; ok: false; error: string };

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
      const result = extractIsosurfaceMesh(msg.cube, msg.isoValue, msg.sign);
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
