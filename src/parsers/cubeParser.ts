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
  hasFractional: boolean,
  cornerMax: number,
): boolean {
  if (hasMoHeader) return false;
  const label = `${title} ${fileName ?? ''}`;
  if (/\belf\b|electron[\s_-]+localization/i.test(label) && !hasNegative && maxAbs <= 1.15) {
    return true;
  }
  // Unlabelled ELF cubes strictly lie in [0, 1] with continuous fractional values,
  // strong localization peaks (>= 0.75), and vacuum decay at grid corners (< 0.15).
  if (
    !hasNegative &&
    hasFractional &&
    maxAbs >= 0.75 &&
    maxAbs <= 1.01 &&
    cornerMax < 0.15 &&
    !/density|rho|esp|potential|basin|spin|fukui|rdg|nci|laplacian|orbital|\bmo\b|homo|lumo/i.test(label)
  ) {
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
    const zInt = Math.trunc(p[0]);
    const nucQ = p[1];
    const effectiveZ =
      Number.isFinite(nucQ) && nucQ > 0 && nucQ < zInt - 1e-3
        ? nucQ
        : undefined;
    atoms.push({
      element: getElement(zInt).symbol,
      x: p[2] * coordScale,
      y: p[3] * coordScale,
      z: p[4] * coordScale,
      ...(effectiveZ !== undefined ? { effectiveZ } : {}),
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
  let hasFractional = false;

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
      if (!hasFractional && Math.abs(val - Math.round(val)) > 1e-3) hasFractional = true;
      cursor += 1;
    }
  }

  if (cursor < Math.min(8, totalVoxels)) {
    throw new Error('No valid volumetric data found in .cube file.');
  }

  const nx = xAxis.count;
  const ny = yAxis.count;
  const nz = zAxis.count;
  const cornerMax = Math.max(
    Math.abs(data[0] ?? 0),
    Math.abs(data[nz - 1] ?? 0),
    Math.abs(data[(ny - 1) * nz] ?? 0),
    Math.abs(data[((nx - 1) * ny + (ny - 1)) * nz + (nz - 1)] ?? 0),
  );

  const isElf = isLikelyElfCube(title, fileName, hasNegative, maxAbs, hasMoHeader, hasFractional, cornerMax);
  if (isElf) {
    for (let i = 0; i < data.length; i += 1) {
      if (data[i] < 0) data[i] = 0;
      else if (data[i] > 1) data[i] = 1;
    }
    if (maxAbs > 1) maxAbs = 1;
  }
  const volume: CubeVolume = {
    title,
    atoms,
    nx,
    ny,
    nz,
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

/**
 * Formats a CubeVolume into a standard Gaussian volumetric .cube file (coordinates & axes in Bohr).
 * Compatible with Multiwfn, ChimeraX, VMD, Avogadro, and Eigenblick's own parseCubeVolume.
 */
export function formatCubeFile(cube: CubeVolume): string {
  const toBohr = 1 / BOHR_TO_ANGSTROM;
  const fmtF = (v: number) => v.toFixed(6).padStart(12, ' ');
  const fmtI = (v: number) => String(v).padStart(5, ' ');
  const lines: string[] = [];

  const titleLine = (cube.title || (cube.kind === 'elf' ? 'ELF (Becke-Edgecombe)' : 'Volumetric Grid'))
    .replace(/[\r\n]+/g, ' ')
    .slice(0, 80);
  lines.push(titleLine);
  lines.push('Generated by Eigenblick (Bohr coordinates)');

  lines.push(
    `${fmtI(cube.atoms.length)}${fmtF(cube.origin[0] * toBohr)}${fmtF(cube.origin[1] * toBohr)}${fmtF(cube.origin[2] * toBohr)}`,
  );
  lines.push(`${fmtI(cube.nx)}${fmtF(cube.ax[0] * toBohr)}${fmtF(cube.ax[1] * toBohr)}${fmtF(cube.ax[2] * toBohr)}`);
  lines.push(`${fmtI(cube.ny)}${fmtF(cube.ay[0] * toBohr)}${fmtF(cube.ay[1] * toBohr)}${fmtF(cube.ay[2] * toBohr)}`);
  lines.push(`${fmtI(cube.nz)}${fmtF(cube.az[0] * toBohr)}${fmtF(cube.az[1] * toBohr)}${fmtF(cube.az[2] * toBohr)}`);

  for (const a of cube.atoms) {
    const zNum = getElement(a.element).z;
    const q = a.effectiveZ !== undefined && Number.isFinite(a.effectiveZ) ? a.effectiveZ : zNum;
    lines.push(`${fmtI(zNum)}${fmtF(q)}${fmtF(a.x * toBohr)}${fmtF(a.y * toBohr)}${fmtF(a.z * toBohr)}`);
  }

  const { nx, ny, nz, data } = cube;
  for (let ix = 0; ix < nx; ix += 1) {
    for (let iy = 0; iy < ny; iy += 1) {
      let row = '';
      for (let iz = 0; iz < nz; iz += 1) {
        const val = data[(ix * ny + iy) * nz + iz] ?? 0;
        row += val.toExponential(5).padStart(13, ' ');
        if (iz % 6 === 5 || iz === nz - 1) {
          lines.push(row);
          row = '';
        }
      }
    }
  }
  return `${lines.join('\n')}\n`;
}
