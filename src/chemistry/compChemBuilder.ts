import {
  BASIS_SETS,
  buildCompChemInput as coreBuildCompChemInput,
  buildDefaultFragmentStates,
  computeElectronCheck,
  detect3DFragments,
  isMethodSupportedByEngine,
  METAL_BASIS_SETS,
  METHOD_GROUPS,
  NO_DISP_METHODS,
  ORCA_ONLY_METHODS,
  SOLVENTS,
  type CompChemBuildResult,
  type CompChemOptions,
  type ElectronCheckResult,
  type Engine,
  type FragmentChargeMult,
  type IrcDirection,
  type JobType,
  type MetalBasis,
  type ScanCoordinateConfig,
  type SolventModel,
  type SpinStates,
} from 'chem-core/compChemBuilder';
import { isMetalOrHeavyElement } from 'chem-core/elements';

export type {
  CompChemBuildResult,
  CompChemOptions,
  ElectronCheckResult,
  Engine,
  FragmentChargeMult,
  IrcDirection,
  JobType,
  MetalBasis,
  ScanCoordinateConfig,
  SolventModel,
  SpinStates,
};

export {
  BASIS_SETS,
  buildDefaultFragmentStates,
  computeElectronCheck,
  detect3DFragments,
  isMetalOrHeavyElement,
  isMethodSupportedByEngine,
  METAL_BASIS_SETS,
  METHOD_GROUPS,
  NO_DISP_METHODS,
  ORCA_ONLY_METHODS,
  SOLVENTS,
};

export function buildCompChemInput(opts: CompChemOptions): CompChemBuildResult {
  return coreBuildCompChemInput({ ...opts, generatorName: opts.generatorName ?? 'Eigenblick' });
}
