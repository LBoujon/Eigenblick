import {
  buildHermiteDensityPairs,
  type HermitePairData,
} from '../chemistry/gtoIntegrals';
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

export interface EspExactIsoContext {
  basis: OrbitalBasis;
  atoms: Atom[];
  cacheKey: string;
}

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
      espExactContext?: EspExactIsoContext;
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
      targetIso?: number;
    }
  | {
      id: number;
      type: 'theodore';
      cacheKey: string;
      basis: OrbitalBasis;
      atoms: Atom[];
      fragmentIds: number[];
      fragmentLabels?: string[];
      transitions: FragmentTransitionInput[];
    };

export type ComputeWorkerResponse =
  | { id: number; type: 'uff'; ok: true; result: OptimizeResult }
  | { id: number; type: 'iso'; ok: true; result: IsosurfaceMeshData }
  | { id: number; type: 'elf'; ok: true; result: CubeVolume }
  | { id: number; type: 'mo'; ok: true; result: CubeVolume }
  | { id: number; type: 'esp-exact'; ok: true; result: CubeVolume }
  | { id: number; type: 'theodore'; ok: true; result: TheodoreBasisAnalysisResult }
  | { id: number; type: 'uff' | 'iso' | 'elf' | 'mo' | 'esp-exact' | 'theodore'; ok: false; error: string };

interface WorkerLikeScope {
  onmessage: ((ev: MessageEvent<ComputeWorkerRequest>) => void) | null;
  postMessage: (message: ComputeWorkerResponse, transfer?: Transferable[]) => void;
}

const ctx = self as unknown as WorkerLikeScope;
const THEODORE_CACHE_MAX = 4;
const theodoreCache = new Map<string, PreparedTheodoreMoVectors>();
const HERMITE_CACHE_MAX = 3;
const hermitePairsCache = new Map<string, HermitePairData[] | null>();

function getOrPrepareTheodore(
  cacheKey: string,
  basis: OrbitalBasis,
  atoms: Atom[],
): PreparedTheodoreMoVectors {
  const hit = theodoreCache.get(cacheKey);
  if (hit) {
    // Refresh LRU order
    theodoreCache.delete(cacheKey);
    theodoreCache.set(cacheKey, hit);
    return hit;
  }
  const prepared = prepareTheodoreMoVectors(basis, atoms);
  if (theodoreCache.size >= THEODORE_CACHE_MAX) {
    const oldest = theodoreCache.keys().next().value;
    if (oldest !== undefined) theodoreCache.delete(oldest);
  }
  theodoreCache.set(cacheKey, prepared);
  return prepared;
}

function getOrBuildHermitePairs(
  cacheKey: string,
  basis: OrbitalBasis,
  atoms: Atom[],
): HermitePairData[] | null {
  if (hermitePairsCache.has(cacheKey)) {
    const hit = hermitePairsCache.get(cacheKey) ?? null;
    hermitePairsCache.delete(cacheKey);
    hermitePairsCache.set(cacheKey, hit);
    return hit;
  }
  const pairs = buildHermiteDensityPairs(basis, atoms, 60000);
  if (hermitePairsCache.size >= HERMITE_CACHE_MAX) {
    const oldest = hermitePairsCache.keys().next().value;
    if (oldest !== undefined) hermitePairsCache.delete(oldest);
  }
  hermitePairsCache.set(cacheKey, pairs);
  return pairs;
}

function needsMeshExactEsp(cube: CubeVolume, isoValue: number): boolean {
  if (cube.kind !== 'esp-mapped' || cube.espSource !== 'qm-exact') return false;
  if (!cube.espColorData || !cube.espBandRange) return true;
  const iso = Math.abs(isoValue);
  const [bandMin, bandMax] = cube.espBandRange;
  // Re-evaluate directly on mesh vertices whenever iso approaches or exits the precomputed volumetric band
  return iso < bandMin * 1.15 || iso > bandMax * 0.85;
}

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
      if (
        msg.sign === 1 &&
        result.vertexCount > 0 &&
        msg.espExactContext &&
        needsMeshExactEsp(msg.cube, msg.isoValue)
      ) {
        const { basis, atoms, cacheKey } = msg.espExactContext;
        const pairs = getOrBuildHermitePairs(cacheKey, basis, atoms);
        if (pairs && pairs.length > 0) {
          const meshEsp = evaluateExactQmEspOnMeshVertices(basis, atoms, result.positions, pairs);
          if (meshEsp) {
            result.colors = meshEsp.colors;
            result.espSpan = meshEsp.span;
          }
        }
      }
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
      const result = evaluateEspOnExactDensityGrid(msg.basis, msg.atoms, msg.gridSize, true, msg.targetIso);
      const reply: ComputeWorkerResponse = { id: msg.id, type: 'esp-exact', ok: true, result };
      ctx.postMessage(reply, collectCubeTransfers(result));
      return;
    }

    if (msg.type === 'theodore') {
      const prepared = getOrPrepareTheodore(msg.cacheKey, msg.basis, msg.atoms);
      const result = analyzeTheodoreWithBasis(
        msg.basis,
        msg.fragmentIds,
        msg.transitions,
        msg.atoms,
        prepared,
        msg.fragmentLabels,
      );
      const reply: ComputeWorkerResponse = { id: msg.id, type: 'theodore', ok: true, result };
      ctx.postMessage(reply);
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
