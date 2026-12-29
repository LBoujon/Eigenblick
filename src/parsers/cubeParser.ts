import { computeFormula, getElement } from '../chemistry/elements';
import { classifyElfBasinsAuto } from '../chemistry/moEvaluator';
import type { Atom, ChemDataset, CubeVolume, Vec3 } from '../types';

const BOHR_TO_ANGSTROM = 0.529177210903;

function isLikelyElfCube(
  title: string,
  fileName: string | undefined,
  hasNegative: boolean,
  maxAbs: number,
  hasMoHeader: boolean,
): boolean {
  if (hasMoHeader) return false;
  const label = `${title} ${fileName ?? ''}`;
  if (/\belf\b|electron[\s_-]+localization/i.test(label) && !hasNegative && maxAbs <= 1.15) {
    return true;
  }
  // Unlabelled ELF cubes strictly lie in [0, 1] with peak close to 0.75-1.0
  if (!hasNegative && maxAbs >= 0.65 && maxAbs <= 1.03 && !/density|rho|esp|potential|basin/i.test(label)) {
    return true;
  }
  return false;
}

export function parseCubeVolume(text: string, fileName?: string): CubeVolume {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 7) throw new Error('Cube file is too short.');

  const title = (lines[0]?.trim() || lines[1]?.trim() || 'Molecular Orbital').slice(0, 120);
  const hdr = lines[2].trim().split(/\s+/).map(Number);
  if (hdr.length < 4 || !hdr.slice(0, 4).every(Number.isFinite)) {
    throw new Error('Invalid atom/origin header in .cube file.');
  }
  const rawNAtoms = Math.trunc(hdr[0]);
  const hasMoHeader = rawNAtoms < 0;
  const nAtoms = Math.abs(rawNAtoms);

  const parseAxis = (line: string): { count: number; vec: Vec3; scale: number } => {
    const p = line.trim().split(/\s+/).map(Number);
    if (p.length < 4 || !p.slice(0, 4).every(Number.isFinite)) {
      throw new Error('Invalid volumetric grid axis line in .cube file.');
    }
    const rawCount = Math.trunc(p[0]);
    const scale = rawCount > 0 ? BOHR_TO_ANGSTROM : 1;
    return {
      count: Math.abs(rawCount),
      vec: [p[1] * scale, p[2] * scale, p[3] * scale],
      scale,
    };
  };

  const xAxis = parseAxis(lines[3]);
  const yAxis = parseAxis(lines[4]);
  const zAxis = parseAxis(lines[5]);
  const coordScale = xAxis.scale;
  const origin: Vec3 = [hdr[1] * coordScale, hdr[2] * coordScale, hdr[3] * coordScale];

  const atoms: Atom[] = [];
  for (let i = 0; i < nAtoms; i += 1) {
    const row = lines[6 + i];
    if (!row) throw new Error('Truncated atom block in .cube file.');
    const p = row.trim().split(/\s+/).map(Number);
    if (p.length < 5) continue;
    atoms.push({
      element: getElement(Math.trunc(p[0])).symbol,
      x: p[2] * coordScale,
      y: p[3] * coordScale,
      z: p[4] * coordScale,
    });
  }

  const totalVoxels = xAxis.count * yAxis.count * zAxis.count;
  const data = new Float32Array(totalVoxels);

  let nMos = 1;
  let skipTokens = 0;
  let moHeaderHandled = !hasMoHeader;
  let streamIdx = 0;
  let cursor = 0;
  let maxAbs = 0;
  let hasNegative = false;

  for (let li = 6 + nAtoms; li < lines.length && cursor < totalVoxels; li += 1) {
    const trimmed = lines[li].trim();
    if (!trimmed) continue;
    const toks = trimmed.split(/\s+/);
    for (let ti = 0; ti < toks.length && cursor < totalVoxels; ti += 1) {
      const val = Number(toks[ti]);
      if (!Number.isFinite(val)) continue;
      if (!moHeaderHandled) {
        nMos = Math.max(1, Math.trunc(val));
        skipTokens = nMos; // skip the nMos orbital index integers
        moHeaderHandled = true;
        continue;
      }
      if (skipTokens > 0) {
        skipTokens -= 1;
        continue;
      }
      // In multi-MO Gaussian cube files (nAtoms < 0, nMos > 1), values are interleaved per voxel
      const isSelectedMo = nMos === 1 || streamIdx % nMos === 0;
      streamIdx += 1;
      if (!isSelectedMo) continue;

      data[cursor] = val;
      const av = Math.abs(val);
      if (av > maxAbs) maxAbs = av;
      if (val < -1e-4) hasNegative = true;
      cursor += 1;
    }
  }

  if (cursor < Math.min(8, totalVoxels)) {
    throw new Error('No valid volumetric data found in .cube file.');
  }

  const isElf = isLikelyElfCube(title, fileName, hasNegative, maxAbs, hasMoHeader);
  const volume: CubeVolume = {
    title,
    atoms,
    nx: xAxis.count,
    ny: yAxis.count,
    nz: zAxis.count,
    origin,
    ax: xAxis.vec,
    ay: yAxis.vec,
    az: zAxis.vec,
    data,
    maxAbs: maxAbs || 0.05,
    hasNegative: isElf ? false : hasNegative,
    kind: isElf ? 'elf' : 'cube',
  };

  if (isElf && atoms.length > 0) {
    volume.elfBasinData = classifyElfBasinsAuto(atoms, volume);
    volume.elfBasinSource = 'auto';
  }
  return volume;
}

export function parseCube(text: string, fileName = 'orbital.cube'): ChemDataset {
  const cube = parseCubeVolume(text, fileName);
  return {
    id: `cube-${Date.now()}`,
    name: fileName,
    source: 'cube',
    description: cube.title,
    frames: [{ label: cube.title, atoms: cube.atoms }],
    modes: [],
    excitedStates: [],
    cube,
    summary: {
      formula: computeFormula(cube.atoms),
      method: cube.kind === 'elf'
        ? `ELF ${cube.nx}×${cube.ny}×${cube.nz}`
        : `Volumetric ${cube.nx}×${cube.ny}×${cube.nz}`,
    },
  };
}
