import { computeFormula, ELEMENTS_BY_SYMBOL, getElement, inferBonds, normalizeSymbol } from './elements';
import { parseMolOrSdf } from '../parsers/molParser';
import { parsePdb } from '../parsers/pdbParser';
import { parseXyz } from '../parsers/xyzParser';
import type { Atom, Bond, ChemDataset } from '../types';

export interface ImportedMoleculeResult {
  dataset: ChemDataset;
  bonds: Bond[] | null;
  needsUffRelax?: boolean;
  sourceLabel: string;
}

// Common Spanish & alternate names -> canonical English / IUPAC names for PubChem
const SPANISH_NAME_ALIASES: Record<string, string> = {
  agua: 'water',
  metano: 'methane',
  etano: 'ethane',
  eteno: 'ethene',
  etileno: 'ethylene',
  etino: 'acetylene',
  acetileno: 'acetylene',
  propano: 'propane',
  butano: 'butane',
  benceno: 'benzene',
  tolueno: 'toluene',
  fenol: 'phenol',
  anilina: 'aniline',
  piridina: 'pyridine',
  ciclohexano: 'cyclohexane',
  metanol: 'methanol',
  etanol: 'ethanol',
  propanol: '1-propanol',
  isopropanol: 'isopropanol',
  acetona: 'acetone',
  formaldehido: 'formaldehyde',
  formaldehído: 'formaldehyde',
  acetaldehido: 'acetaldehyde',
  acetaldehído: 'acetaldehyde',
  'acido acetico': 'acetic acid',
  'ácido acético': 'acetic acid',
  'acido formico': 'formic acid',
  'ácido fórmico': 'formic acid',
  'acido benzoico': 'benzoic acid',
  'ácido benzoico': 'benzoic acid',
  amoniaco: 'ammonia',
  amoníaco: 'ammonia',
  cloroformo: 'chloroform',
  diclorometano: 'dichloromethane',
  cafeina: 'caffeine',
  cafeína: 'caffeine',
  aspirina: 'aspirin',
  ibuprofeno: 'ibuprofen',
  paracetamol: 'acetaminophen',
  glucosa: 'glucose',
  sacarosa: 'sucrose',
  urea: 'urea',
  glicina: 'glycine',
  alanina: 'alanine',
  naftaleno: 'naphthalene',
  antraceno: 'anthracene',
  furano: 'furan',
  tiofeno: 'thiophene',
  pirrol: 'pyrrole',
  indol: 'indole',
  dopamina: 'dopamine',
  serotonina: 'serotonin',
  adrenalina: 'epinephrine',
  colesterol: 'cholesterol',
  'dioxido de carbono': 'carbon dioxide',
  'dióxido de carbono': 'carbon dioxide',
};

interface LocalMolEntry {
  name: string;
  aliases: string[];
  atoms: Atom[];
  bonds?: Bond[];
}

export type QueryKind = 'cas' | 'inchi' | 'smiles' | 'name';

const LOCAL_FALLBACK_MOLECULES: LocalMolEntry[] = [
  {
    name: 'Water',
    aliases: ['water', 'agua', 'h2o', 'o', '7732-18-5', 'inchi=1s/h2o/h1h2'],
    atoms: [
      { element: 'O', x: 0.0, y: 0.0, z: 0.1173 },
      { element: 'H', x: 0.0, y: 0.7572, z: -0.4692 },
      { element: 'H', x: 0.0, y: -0.7572, z: -0.4692 },
    ],
    bonds: [{ a: 0, b: 1, order: 1 }, { a: 0, b: 2, order: 1 }],
  },
  {
    name: 'Methane',
    aliases: ['methane', 'metano', 'ch4', 'c', '74-82-8', 'inchi=1s/ch4/h1h4'],
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'H', x: 0.6291, y: 0.6291, z: 0.6291 },
      { element: 'H', x: -0.6291, y: -0.6291, z: 0.6291 },
      { element: 'H', x: -0.6291, y: 0.6291, z: -0.6291 },
      { element: 'H', x: 0.6291, y: -0.6291, z: -0.6291 },
    ],
  },
  {
    name: 'Methanol',
    aliases: ['methanol', 'metanol', 'ch3oh', 'co', '67-56-1', 'inchi=1s/ch4o/c1-2/h2h,1h3'],
    atoms: [
      { element: 'C', x: -0.665, y: 0.0, z: 0.0 },
      { element: 'O', x: 0.756, y: 0.0, z: 0.0 },
      { element: 'H', x: 1.092, y: 0.903, z: 0.0 },
      { element: 'H', x: -1.028, y: 0.514, z: 0.89 },
      { element: 'H', x: -1.028, y: 0.514, z: -0.89 },
      { element: 'H', x: -1.028, y: -1.028, z: 0.0 },
    ],
  },
  {
    name: 'Ethanol',
    aliases: ['ethanol', 'etanol', 'cco', '64-17-5', 'inchi=1s/c2h6o/c1-2-3/h3h,2h2,1h3'],
    atoms: [
      { element: 'C', x: -0.747, y: 0.025, z: 0.0 },
      { element: 'C', x: 0.744, y: -0.233, z: 0.0 },
      { element: 'O', x: 1.416, y: 1.022, z: 0.0 },
      { element: 'H', x: -1.119, y: 0.543, z: 0.89 },
      { element: 'H', x: -1.119, y: 0.543, z: -0.89 },
      { element: 'H', x: -1.179, y: -0.978, z: 0.0 },
      { element: 'H', x: 1.055, y: -0.793, z: 0.889 },
      { element: 'H', x: 1.055, y: -0.793, z: -0.889 },
      { element: 'H', x: 2.369, y: 0.858, z: 0.0 },
    ],
  },
  {
    name: 'Benzene',
    aliases: ['benzene', 'benceno', 'c6h6', 'c1ccccc1', '71-43-2', 'inchi=1s/c6h6/c1-2-4-6-5-3-1/h1-6h'],
    atoms: [
      { element: 'C', x: 1.395, y: 0.0, z: 0.0 },
      { element: 'C', x: 0.6975, y: 1.2081, z: 0.0 },
      { element: 'C', x: -0.6975, y: 1.2081, z: 0.0 },
      { element: 'C', x: -1.395, y: 0.0, z: 0.0 },
      { element: 'C', x: -0.6975, y: -1.2081, z: 0.0 },
      { element: 'C', x: 0.6975, y: -1.2081, z: 0.0 },
      { element: 'H', x: 2.479, y: 0.0, z: 0.0 },
      { element: 'H', x: 1.2395, y: 2.1469, z: 0.0 },
      { element: 'H', x: -1.2395, y: 2.1469, z: 0.0 },
      { element: 'H', x: -2.479, y: 0.0, z: 0.0 },
      { element: 'H', x: -1.2395, y: -2.1469, z: 0.0 },
      { element: 'H', x: 1.2395, y: -2.1469, z: 0.0 },
    ],
    bonds: [
      { a: 0, b: 1, order: 2 },
      { a: 1, b: 2, order: 1 },
      { a: 2, b: 3, order: 2 },
      { a: 3, b: 4, order: 1 },
      { a: 4, b: 5, order: 2 },
      { a: 5, b: 0, order: 1 },
      { a: 0, b: 6, order: 1 },
      { a: 1, b: 7, order: 1 },
      { a: 2, b: 8, order: 1 },
      { a: 3, b: 9, order: 1 },
      { a: 4, b: 10, order: 1 },
      { a: 5, b: 11, order: 1 },
    ],
  },
  {
    name: 'Acetone',
    aliases: ['acetone', 'acetona', 'cc(=o)c', '67-64-1', 'inchi=1s/c3h6o/c1-3(2)4/h1-2h3'],
    atoms: [
      { element: 'C', x: 0.0, y: 0.184, z: 0.0 },
      { element: 'O', x: 0.0, y: 1.404, z: 0.0 },
      { element: 'C', x: -1.287, y: -0.606, z: 0.0 },
      { element: 'C', x: 1.287, y: -0.606, z: 0.0 },
      { element: 'H', x: -2.146, y: 0.064, z: 0.0 },
      { element: 'H', x: -1.325, y: -1.244, z: 0.889 },
      { element: 'H', x: -1.325, y: -1.244, z: -0.889 },
      { element: 'H', x: 2.146, y: 0.064, z: 0.0 },
      { element: 'H', x: 1.325, y: -1.244, z: 0.889 },
      { element: 'H', x: 1.325, y: -1.244, z: -0.889 },
    ],
    bonds: [
      { a: 0, b: 1, order: 2 },
      { a: 0, b: 2, order: 1 },
      { a: 0, b: 3, order: 1 },
      { a: 2, b: 4, order: 1 },
      { a: 2, b: 5, order: 1 },
      { a: 2, b: 6, order: 1 },
      { a: 3, b: 7, order: 1 },
      { a: 3, b: 8, order: 1 },
      { a: 3, b: 9, order: 1 },
    ],
  },
  {
    name: 'Acetic acid',
    aliases: ['acetic acid', 'acido acetico', 'ácido acético', 'cc(=o)o', '64-19-7'],
    atoms: [
      { element: 'C', x: -0.095, y: 0.119, z: 0.0 },
      { element: 'O', x: -0.642, y: 1.201, z: 0.0 },
      { element: 'O', x: 1.242, y: -0.072, z: 0.0 },
      { element: 'C', x: -0.846, y: -1.186, z: 0.0 },
      { element: 'H', x: 1.662, y: 0.805, z: 0.0 },
      { element: 'H', x: -1.918, y: -0.996, z: 0.0 },
      { element: 'H', x: -0.577, y: -1.766, z: 0.888 },
      { element: 'H', x: -0.577, y: -1.766, z: -0.888 },
    ],
    bonds: [
      { a: 0, b: 1, order: 2 },
      { a: 0, b: 2, order: 1 },
      { a: 0, b: 3, order: 1 },
      { a: 2, b: 4, order: 1 },
      { a: 3, b: 5, order: 1 },
      { a: 3, b: 6, order: 1 },
      { a: 3, b: 7, order: 1 },
    ],
  },
  {
    name: 'Acetonitrile',
    aliases: ['acetonitrile', 'acetonitrilo', 'cc#n', '75-05-8'],
    atoms: [
      { element: 'C', x: -1.174, y: 0.0, z: 0.0 },
      { element: 'C', x: 0.285, y: 0.0, z: 0.0 },
      { element: 'N', x: 1.442, y: 0.0, z: 0.0 },
      { element: 'H', x: -1.538, y: 1.028, z: 0.0 },
      { element: 'H', x: -1.538, y: -0.514, z: 0.89 },
      { element: 'H', x: -1.538, y: -0.514, z: -0.89 },
    ],
    bonds: [
      { a: 0, b: 1, order: 1 },
      { a: 1, b: 2, order: 3 },
      { a: 0, b: 3, order: 1 },
      { a: 0, b: 4, order: 1 },
      { a: 0, b: 5, order: 1 },
    ],
  },
  {
    name: 'Dichloromethane',
    aliases: ['dichloromethane', 'diclorometano', 'dcm', 'clcl', 'c(cl)cl', '75-09-2'],
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'Cl', x: 1.466, y: 0.996, z: 0.0 },
      { element: 'Cl', x: -1.466, y: 0.996, z: 0.0 },
      { element: 'H', x: 0.0, y: -0.629, z: 0.89 },
      { element: 'H', x: 0.0, y: -0.629, z: -0.89 },
    ],
  },
  {
    name: 'Ammonia',
    aliases: ['ammonia', 'amoniaco', 'amoníaco', 'nh3', 'n', '7664-41-7'],
    atoms: [
      { element: 'N', x: 0.0, y: 0.0, z: 0.112 },
      { element: 'H', x: 0.0, y: 0.938, z: -0.262 },
      { element: 'H', x: 0.812, y: -0.469, z: -0.262 },
      { element: 'H', x: -0.812, y: -0.469, z: -0.262 },
    ],
  },
  {
    name: 'Carbon dioxide',
    aliases: ['carbon dioxide', 'dioxido de carbono', 'dióxido de carbono', 'co2', 'o=c=o', '124-38-9'],
    atoms: [
      { element: 'C', x: 0.0, y: 0.0, z: 0.0 },
      { element: 'O', x: 1.163, y: 0.0, z: 0.0 },
      { element: 'O', x: -1.163, y: 0.0, z: 0.0 },
    ],
    bonds: [{ a: 0, b: 1, order: 2 }, { a: 0, b: 2, order: 2 }],
  },
  {
    name: 'Pyridine',
    aliases: ['pyridine', 'piridina', 'c1ccncc1', '110-86-1'],
    atoms: [
      { element: 'N', x: 0.0, y: 1.378, z: 0.0 },
      { element: 'C', x: 1.142, y: 0.692, z: 0.0 },
      { element: 'C', x: 1.196, y: -0.699, z: 0.0 },
      { element: 'C', x: 0.0, y: -1.414, z: 0.0 },
      { element: 'C', x: -1.196, y: -0.699, z: 0.0 },
      { element: 'C', x: -1.142, y: 0.692, z: 0.0 },
      { element: 'H', x: 2.055, y: 1.281, z: 0.0 },
      { element: 'H', x: 2.155, y: -1.206, z: 0.0 },
      { element: 'H', x: 0.0, y: -2.499, z: 0.0 },
      { element: 'H', x: -2.155, y: -1.206, z: 0.0 },
      { element: 'H', x: -2.055, y: 1.281, z: 0.0 },
    ],
  },
];

export function looksLikeSmiles(raw: string): boolean {
  const q = raw.trim();
  if (!q || /\s/.test(q)) return false;
  if (/^\d{2,7}-\d{2}-\d$/.test(q)) return false;
  if (/^InChI=/i.test(q)) return false;
  if (/[=#()[\]@\\/+-]/.test(q)) return true;
  // Ring closures like c1ccccc1, C1CCCCC1, c1ccncc1
  if (/[A-Za-z]\d/.test(q) && /^[A-Za-z0-9=#()[\]@\\/+.-]+$/.test(q)) return true;
  // Short uppercase organic SMILES like CCO, CCCO, CCN, CCl
  if (/^(C|N|O|S|P|F|Cl|Br|I)+$/.test(q) && q.length >= 2) return true;
  return false;
}

export function detectQueryKind(raw: string): QueryKind {
  const q = raw.trim();
  if (/^\d{2,7}-\d{2}-\d$/.test(q)) return 'cas';
  if (/^InChI=/i.test(q)) return 'inchi';
  if (looksLikeSmiles(q)) return 'smiles';
  return 'name';
}

export function extractV2000Bonds(sdfText: string): Bond[] | null {
  const lines = sdfText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const countsIdx = lines.findIndex((l) => /V2000/i.test(l));
  if (countsIdx < 0) return null;
  const counts = lines[countsIdx];
  const nAtoms = parseInt(counts.slice(0, 3).trim(), 10);
  const nBonds = parseInt(counts.slice(3, 6).trim(), 10);
  if (!Number.isFinite(nAtoms) || !Number.isFinite(nBonds) || nAtoms <= 0 || nBonds <= 0) {
    return null;
  }
  const bonds: Bond[] = [];
  const startIdx = countsIdx + 1 + nAtoms;
  for (let i = 0; i < nBonds; i += 1) {
    const line = lines[startIdx + i];
    if (!line) break;
    let a = parseInt(line.slice(0, 3).trim(), 10) - 1;
    let b = parseInt(line.slice(3, 6).trim(), 10) - 1;
    let rawOrder = parseInt(line.slice(6, 9).trim(), 10);
    if (![a, b, rawOrder].every(Number.isFinite)) {
      const toks = line.trim().split(/\s+/);
      if (toks.length >= 3) {
        a = parseInt(toks[0], 10) - 1;
        b = parseInt(toks[1], 10) - 1;
        rawOrder = parseInt(toks[2], 10);
      }
    }
    if (a >= 0 && b >= 0 && a < nAtoms && b < nAtoms && a !== b) {
      const order = rawOrder === 4 ? 1.5 : Math.min(3, Math.max(1, rawOrder || 1));
      bonds.push({ a, b, order: order === 1.5 ? 2 : order, partial: rawOrder === 4 });
    }
  }
  return bonds.length > 0 ? bonds : null;
}

async function fetchPubChemSdf(endpoint: string, postBody?: string): Promise<string | null> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(
      endpoint,
      postBody
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: postBody,
            signal: controller.signal,
          }
        : { signal: controller.signal }
    );
    if (!res.ok) return null;
    const text = await res.text();
    if (!/V2000|V3000/i.test(text)) return null;
    return text;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

export async function fetchPubChemAutocomplete(
  rawQuery: string,
  signal?: AbortSignal
): Promise<string[]> {
  const query = rawQuery.trim();
  if (query.length < 3 || detectQueryKind(query) !== 'name') return [];
  const lower = query.toLowerCase();
  const resolved = SPANISH_NAME_ALIASES[lower] ?? query;
  try {
    const res = await fetch(
      `https://pubchem.ncbi.nlm.nih.gov/rest/autocomplete/compound/${encodeURIComponent(resolved)}/json?limit=6`,
      { signal }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as {
      dictionary_terms?: { compound?: string[] };
    };
    const list = json.dictionary_terms?.compound;
    return Array.isArray(list) ? list.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export interface FetchMoleculeOptions {
  offlineMode?: boolean;
}

export async function fetchMoleculeByQuery(
  rawQuery: string,
  options?: FetchMoleculeOptions
): Promise<ImportedMoleculeResult> {
  const query = rawQuery.trim();
  if (!query) {
    throw new Error('Empty query');
  }

  const lower = query.toLowerCase();
  const kind = detectQueryKind(query);
  const resolvedName = kind === 'name' ? (SPANISH_NAME_ALIASES[lower] ?? query) : query;

  // Hard privacy gate: never perform network requests in offline mode
  if (!options?.offlineMode) {
    let sdf: string | null = null;
    let needsUffRelax = false;

    if (kind === 'inchi') {
      const body = `inchi=${encodeURIComponent(query)}`;
      sdf = await fetchPubChemSdf(
        'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/inchi/SDF?record_type=3d',
        body
      );
      if (!sdf) {
        sdf = await fetchPubChemSdf(
          'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/inchi/SDF',
          body
        );
        if (sdf) needsUffRelax = true;
      }
    } else {
      const encoded = encodeURIComponent(resolvedName);
      // PubChem resolves CAS numbers directly under the `name` namespace
      const pathKind = kind === 'smiles' ? 'smiles' : 'name';

      // 1. Try PubChem 3D conformer SDF
      sdf = await fetchPubChemSdf(
        `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${pathKind}/${encoded}/SDF?record_type=3d`
      );

      // 2. Fallback to PubChem 2D SDF (+ UFF relaxation)
      if (!sdf) {
        sdf = await fetchPubChemSdf(
          `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/${pathKind}/${encoded}/SDF`
        );
        if (sdf) needsUffRelax = true;
      }

      // 3. If it looked like SMILES and failed, try as name (e.g. "H2O" or "CO2")
      if (!sdf && kind === 'smiles') {
        const nameFallback = SPANISH_NAME_ALIASES[lower] ?? query;
        sdf = await fetchPubChemSdf(
          `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(nameFallback)}/SDF?record_type=3d`
        );
      }
    }

    if (sdf) {
      const displayName =
        kind === 'smiles' || kind === 'cas'
          ? query
          : kind === 'inchi'
            ? query.split('/')[1] || 'InChI'
            : query.charAt(0).toUpperCase() + query.slice(1);
      const dataset = parseMolOrSdf(sdf, displayName, 'sdf');
      dataset.id = `pubchem-${Date.now()}`;
      dataset.name = displayName;
      dataset.rawText = sdf;
      dataset.summary = {
        ...dataset.summary,
        method: needsUffRelax ? 'PubChem 2D → UFF' : 'PubChem 3D',
      };
      const bonds = extractV2000Bonds(sdf);
      return {
        dataset,
        bonds,
        needsUffRelax,
        sourceLabel: needsUffRelax ? 'PubChem (2D → UFF)' : 'PubChem 3D',
      };
    }
  }

  // 4. Local offline fallback catalog
  const localHit = LOCAL_FALLBACK_MOLECULES.find(
    (entry) =>
      entry.aliases.includes(lower) || entry.aliases.includes(resolvedName.toLowerCase())
  );
  if (localHit) {
    const atoms = localHit.atoms.map((a) => ({ ...a }));
    return {
      dataset: {
        id: `local-${Date.now()}`,
        name: localHit.name,
        source: 'xyz',
        frames: [{ label: localHit.name, atoms }],
        modes: [],
        excitedStates: [],
        summary: {
          formula: computeFormula(atoms),
          method: 'Local 3D template',
          charge: 0,
          multiplicity: 1,
        },
      },
      bonds: localHit.bonds ? localHit.bonds.map((b) => ({ ...b })) : null,
      needsUffRelax: false,
      sourceLabel: 'Local 3D',
    };
  }

  throw new Error(options?.offlineMode ? 'OFFLINE_NOT_FOUND' : 'NOT_FOUND');
}

/**
 * Appends incoming atoms and bonds to an existing structure by translating the
 * incoming molecule along +X clear of the existing bounding box.
 */
export function appendAtomsWithOffset(
  existingAtoms: Atom[],
  existingBonds: Bond[] | null,
  incomingAtoms: Atom[],
  incomingBonds: Bond[] | null,
  clearanceAng = 2.6
): { atoms: Atom[]; bonds: Bond[] | null; addedIndices: number[] } {
  if (existingAtoms.length === 0) {
    return {
      atoms: incomingAtoms.map((a) => ({ ...a })),
      bonds: incomingBonds ? incomingBonds.map((b) => ({ ...b })) : null,
      addedIndices: incomingAtoms.map((_, i) => i),
    };
  }
  if (incomingAtoms.length === 0) {
    return {
      atoms: existingAtoms.map((a) => ({ ...a })),
      bonds: existingBonds ? existingBonds.map((b) => ({ ...b })) : null,
      addedIndices: [],
    };
  }

  let existMaxX = -Infinity;
  let existCy = 0;
  let existCz = 0;
  for (const a of existingAtoms) {
    if (a.x > existMaxX) existMaxX = a.x;
    existCy += a.y;
    existCz += a.z;
  }
  existCy /= existingAtoms.length;
  existCz /= existingAtoms.length;

  let incMinX = Infinity;
  let incCy = 0;
  let incCz = 0;
  for (const a of incomingAtoms) {
    if (a.x < incMinX) incMinX = a.x;
    incCy += a.y;
    incCz += a.z;
  }
  incCy /= incomingAtoms.length;
  incCz /= incomingAtoms.length;

  const dx = existMaxX - incMinX + clearanceAng;
  const dy = existCy - incCy;
  const dz = existCz - incCz;

  const offset = existingAtoms.length;
  const shifted = incomingAtoms.map((a) => ({
    ...a,
    x: a.x + dx,
    y: a.y + dy,
    z: a.z + dz,
  }));

  const mergedAtoms = [...existingAtoms.map((a) => ({ ...a })), ...shifted];
  const addedIndices = shifted.map((_, i) => offset + i);

  let mergedBonds: Bond[] | null = null;
  if (existingBonds || incomingBonds) {
    const baseBonds = existingBonds ? existingBonds.map((b) => ({ ...b })) : inferBonds(existingAtoms);
    const incBonds = incomingBonds ? incomingBonds.map((b) => ({ ...b })) : inferBonds(incomingAtoms);
    mergedBonds = [
      ...baseBonds,
      ...incBonds.map((b) => ({ ...b, a: b.a + offset, b: b.b + offset })),
    ];
  }

  return { atoms: mergedAtoms, bonds: mergedBonds, addedIndices };
}

/**
 * Attempts to parse pasted clipboard text as XYZ (standard or headerless), MOL/SDF, or PDB.
 * Returns null if the text does not look like molecular coordinates.
 */
export function parseClipboardStructure(rawText: string): { dataset: ChemDataset; bonds: Bond[] | null } | null {
  const text = rawText.trim();
  if (!text || text.length < 6) return null;

  // 1. MOL / SDF
  if (/V2000|V3000/i.test(text)) {
    try {
      const kind = text.includes('$$$$') ? 'sdf' : 'mol';
      const ds = parseMolOrSdf(text, 'Pasted Structure', kind);
      ds.rawText = text;
      return { dataset: ds, bonds: extractV2000Bonds(text) };
    } catch {
      return null;
    }
  }

  // 2. PDB
  if (/^(ATOM  |HETATM)/m.test(text)) {
    try {
      const ds = parsePdb(text, 'Pasted PDB');
      ds.rawText = text;
      return { dataset: ds, bonds: null };
    } catch {
      return null;
    }
  }

  // 3. Standard XYZ (first line is atom count)
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (/^\s*\d+\s*$/.test(lines[0]) && lines.length >= 3) {
    try {
      const ds = parseXyz(text, 'Pasted XYZ');
      if (ds.frames[0]?.atoms.length > 0) {
        ds.rawText = text;
        return { dataset: ds, bonds: null };
      }
    } catch {
      // fall through to loose line parser
    }
  }

  // 4. Headerless coordinate lines: "C 0.0 0.0 0.0" or "6 0.0 0.0 0.0"
  const atoms: Atom[] = [];
  let nonEmptyLines = 0;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    nonEmptyLines += 1;
    const toks = trimmed.split(/[\s,;]+/);
    if (toks.length < 4) continue;
    let el = '';
    if (/^[A-Za-z]{1,2}$/.test(toks[0])) {
      const sym = normalizeSymbol(toks[0]);
      if (ELEMENTS_BY_SYMBOL[sym]) el = sym;
    } else if (/^\d{1,3}$/.test(toks[0])) {
      const z = parseInt(toks[0], 10);
      if (z >= 1 && z <= 118) el = getElement(z).symbol;
    }
    if (!el) continue;
    const x = Number(toks[1]);
    const y = Number(toks[2]);
    const z = Number(toks[3]);
    if ([x, y, z].every(Number.isFinite)) {
      atoms.push({ element: el, x, y, z });
    }
  }

  // Require at least 1 valid atom line and majority of lines to be coordinates
  if (atoms.length > 0 && atoms.length >= Math.max(1, Math.floor(nonEmptyLines * 0.6))) {
    return {
      dataset: {
        id: `paste-${Date.now()}`,
        name: computeFormula(atoms) || 'Pasted XYZ',
        source: 'xyz',
        rawText: text,
        frames: [{ label: 'Pasted', atoms }],
        modes: [],
        excitedStates: [],
        summary: {
          formula: computeFormula(atoms),
          charge: 0,
          multiplicity: 1,
        },
      },
      bonds: null,
    };
  }

  return null;
}
