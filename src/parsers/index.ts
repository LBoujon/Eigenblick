import type { ChemDataset } from '../types';
import { parseCube } from './cubeParser';
import { parseGaussianLog } from './gaussianParser';
import { parseOrcaOut } from './orcaParser';
import { parseXyz } from './xyzParser';

export { parseCube, parseCubeVolume } from './cubeParser';
export { parseGaussianLog } from './gaussianParser';
export { parseOrcaOut } from './orcaParser';
export { parseXyz } from './xyzParser';

export function parseQuantumFile(fileName: string, content: string): ChemDataset {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.cube') || lower.endsWith('.cub')) {
    return parseCube(content, fileName);
  }
  if (lower.endsWith('.xyz')) {
    return parseXyz(content, fileName);
  }
  if (lower.endsWith('.log') || lower.endsWith('.g16') || lower.endsWith('.g09')) {
    if (content.includes('O   R   C   A')) return parseOrcaOut(content, fileName);
    return parseGaussianLog(content, fileName);
  }
  if (lower.endsWith('.out')) {
    if (content.includes('O   R   C   A') || content.includes('CARTESIAN COORDINATES (ANGSTROEM)')) {
      return parseOrcaOut(content, fileName);
    }
    if (content.includes('Standard orientation:') || content.includes('Input orientation:')) {
      return parseGaussianLog(content, fileName);
    }
    return parseOrcaOut(content, fileName);
  }

  // Fallback content sniffing
  if (content.includes('O   R   C   A') || content.includes('CARTESIAN COORDINATES (ANGSTROEM)')) {
    return parseOrcaOut(content, fileName);
  }
  if (content.includes('Standard orientation:') || content.includes('SCF Done:')) {
    return parseGaussianLog(content, fileName);
  }
  return parseXyz(content, fileName);
}
