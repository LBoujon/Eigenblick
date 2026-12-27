import { computeFormula } from '../chemistry/elements';
import type { Atom, ChemDataset, CubeVolume } from '../types';

/**
 * Generates a realistic 3D volumetric grid for the Ethene (C2H4) bonding π (HOMO)
 * molecular orbital using normalized 2p_z Slater-type atomic orbitals.
 */
export function createEthenePiCubeDemo(): ChemDataset {
  const atoms: Atom[] = [
    { element: 'C', x: -0.67, y: 0.0, z: 0.0, charge: -0.26 },
    { element: 'C', x: 0.67, y: 0.0, z: 0.0, charge: -0.26 },
    { element: 'H', x: -1.23, y: 0.93, z: 0.0, charge: 0.13 },
    { element: 'H', x: -1.23, y: -0.93, z: 0.0, charge: 0.13 },
    { element: 'H', x: 1.23, y: 0.93, z: 0.0, charge: 0.13 },
    { element: 'H', x: 1.23, y: -0.93, z: 0.0, charge: 0.13 },
  ];

  const nx = 36;
  const ny = 32;
  const nz = 36;
  const halfX = 3.2;
  const halfY = 2.8;
  const halfZ = 3.2;
  const dx = (halfX * 2) / (nx - 1);
  const dy = (halfY * 2) / (ny - 1);
  const dz = (halfZ * 2) / (nz - 1);

  const origin: [number, number, number] = [-halfX, -halfY, -halfZ];
  const data = new Float32Array(nx * ny * nz);

  // Effective Slater exponent in Å^-1 (~1.625 Bohr^-1 / 0.529 -> scaled softly for clear visual lobes)
  const zeta = 2.05;
  const c1x = -0.67;
  const c2x = 0.67;
  let maxAbs = 0;

  for (let ix = 0; ix < nx; ix += 1) {
    const x = origin[0] + ix * dx;
    const dx1 = x - c1x;
    const dx2 = x - c2x;
    for (let iy = 0; iy < ny; iy += 1) {
      const y = origin[1] + iy * dy;
      const y2 = y * y;
      for (let iz = 0; iz < nz; iz += 1) {
        const z = origin[2] + iz * dz;
        const r1 = Math.sqrt(dx1 * dx1 + y2 + z * z);
        const r2 = Math.sqrt(dx2 * dx2 + y2 + z * z);
        // Bonding π orbital: ψ = c (2p_z(C1) + 2p_z(C2))
        const psi =
          z * Math.exp(-zeta * r1) * 1.15 +
          z * Math.exp(-zeta * r2) * 1.15;
        data[(ix * ny + iy) * nz + iz] = psi;
        const av = Math.abs(psi);
        if (av > maxAbs) maxAbs = av;
      }
    }
  }

  const cube: CubeVolume = {
    title: 'Ethene HOMO (π bonding MO)',
    atoms,
    nx,
    ny,
    nz,
    origin,
    ax: [dx, 0, 0],
    ay: [0, dy, 0],
    az: [0, 0, dz],
    data,
    maxAbs: maxAbs || 0.1,
    hasNegative: true,
  };

  return {
    id: 'demo-ethene-pi-cube',
    name: 'Ethene π Orbital (.cube)',
    source: 'demo',
    description: 'Procedural 3D volumetric π-bonding HOMO rendered via Marching Tetrahedra isosurfaces.',
    frames: [{ label: 'Ethene (D2h)', atoms }],
    modes: [],
    excitedStates: [
      { state: 1, energyEv: 7.62, wavelengthNm: 162.7, oscillatorStrength: 0.41, label: 'π → π*' },
      { state: 2, energyEv: 8.34, wavelengthNm: 148.7, oscillatorStrength: 0.09, label: 'π → 3s' },
    ],
    cube,
    summary: {
      method: 'CAM-B3LYP / def2-TZVP (MO #8)',
      formula: computeFormula(atoms),
      charge: 0,
      multiplicity: 1,
      scfEnergy: -78.591244,
      homoEv: -7.51,
      lumoEv: 0.11,
      homoLumoGapEv: 7.62,
      dipoleDebye: 0.0,
      dipoleVector: [0, 0, 0],
      imaginaryCount: 0,
    },
  };
}
