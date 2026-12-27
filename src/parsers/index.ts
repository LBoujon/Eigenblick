import type { ChemDataset } from '../types';
import { parseCif } from './cifParser';
import { parseCube } from './cubeParser';
import { parseFchk } from './fchkParser';
import { parseGaussianLog } from './gaussianParser';
import { parseMolOrSdf } from './molParser';
import { parseMolden } from './moldenParser';
import { parseOrcaOut } from './orcaParser';
import { parsePdb } from './pdbParser';
import { parseXyz } from './xyzParser';

export { parseCif } from './cifParser';
export { parseCube, parseCubeVolume } from './cubeParser';
export { parseFchk } from './fchkParser';
export { parseGaussianLog } from './gaussianParser';
export { parseMolOrSdf } from './molParser';
export { parseMolden } from './moldenParser';
export { parseOrcaOut } from './orcaParser';
export { parsePdb } from './pdbParser';
export { parseXyz } from './xyzParser';

export function parseQuantumFile(fileName: string, content: string): ChemDataset {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.cube') || lower.endsWith('.cub')) {
    return parseCube(content, fileName);
  }
  if (lower.endsWith('.molden') || lower.endsWith('.molden.input')) {
    return parseMolden(content, fileName);
  }
  if (lower.endsWith('.fchk') || lower.endsWith('.fch')) {
    return parseFchk(content, fileName);
  }
  if (lower.endsWith('.xyz')) {
    return parseXyz(content, fileName);
  }
  if (lower.endsWith('.mol')) {
    return parseMolOrSdf(content, fileName, 'mol');
  }
  if (lower.endsWith('.sdf')) {
    return parseMolOrSdf(content, fileName, 'sdf');
  }
  if (lower.endsWith('.pdb') || lower.endsWith('.ent')) {
    return parsePdb(content, fileName);
  }
  if (lower.endsWith('.cif')) {
    return parseCif(content, fileName);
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
  if (/\[Molden Format\]/i.test(content)) {
    return parseMolden(content, fileName);
  }
  if (content.includes('Current cartesian coordinates') && content.includes('Alpha Orbital Energies')) {
    return parseFchk(content, fileName);
  }
  if (content.includes('O   R   C   A') || content.includes('CARTESIAN COORDINATES (ANGSTROEM)')) {
    return parseOrcaOut(content, fileName);
  }
  if (content.includes('Standard orientation:') || content.includes('SCF Done:')) {
    return parseGaussianLog(content, fileName);
  }
  if (/V2000|V3000/i.test(content)) {
    return parseMolOrSdf(content, fileName, content.includes('$$$$') ? 'sdf' : 'mol');
  }
  if (/^_atom_site_/m.test(content)) {
    return parseCif(content, fileName);
  }
  if (/^(ATOM  |HETATM)/m.test(content)) {
    return parsePdb(content, fileName);
  }
  return parseXyz(content, fileName);
}
