import type { Atom, Bond, Vec3 } from '../types';

export interface ElementInfo {
  z: number;
  symbol: string;
  name: string;
  nameEs: string;
  mass: number;
  covalentRadius: number; // Å
  vdwRadius: number;      // Å
  cpkColor: string;
  pastelColor: string;
  inkColor: string;
}

type RawEl = [number, string, string, string, number, number, number, string];

// Complete periodic table (Z = 1..118)
const RAW_ELEMENTS: RawEl[] = [
  [1, 'H', 'Hydrogen', 'Hidrógeno', 1.008, 0.31, 1.20, '#dde3ec'],
  [2, 'He', 'Helium', 'Helio', 4.003, 0.28, 1.40, '#d9ffff'],
  [3, 'Li', 'Lithium', 'Litio', 6.941, 1.28, 1.82, '#cc80ff'],
  [4, 'Be', 'Beryllium', 'Berilio', 9.012, 0.96, 1.53, '#c2ff00'],
  [5, 'B', 'Boron', 'Boro', 10.81, 0.84, 1.92, '#ffb5b5'],
  [6, 'C', 'Carbon', 'Carbono', 12.011, 0.76, 1.70, '#626c7d'],
  [7, 'N', 'Nitrogen', 'Nitrógeno', 14.007, 0.71, 1.55, '#4868f5'],
  [8, 'O', 'Oxygen', 'Oxígeno', 15.999, 0.66, 1.52, '#e84545'],
  [9, 'F', 'Fluorine', 'Flúor', 18.998, 0.57, 1.47, '#69db7c'],
  [10, 'Ne', 'Neon', 'Neón', 20.18, 0.58, 1.54, '#b3e3f5'],
  [11, 'Na', 'Sodium', 'Sodio', 22.99, 1.66, 2.27, '#ab5cf2'],
  [12, 'Mg', 'Magnesium', 'Magnesio', 24.305, 1.41, 1.73, '#8aff00'],
  [13, 'Al', 'Aluminum', 'Aluminio', 26.982, 1.21, 1.84, '#bfa6a6'],
  [14, 'Si', 'Silicon', 'Silicio', 28.085, 1.11, 2.10, '#f0c8a0'],
  [15, 'P', 'Phosphorus', 'Fósforo', 30.974, 1.07, 1.80, '#f59f3d'],
  [16, 'S', 'Sulfur', 'Azufre', 32.06, 1.05, 1.80, '#e6c843'],
  [17, 'Cl', 'Chlorine', 'Cloro', 35.45, 1.02, 1.75, '#3ec98c'],
  [18, 'Ar', 'Argon', 'Argón', 39.948, 1.06, 1.88, '#80d1e3'],
  [19, 'K', 'Potassium', 'Potasio', 39.098, 2.03, 2.75, '#8f40d4'],
  [20, 'Ca', 'Calcium', 'Calcio', 40.078, 1.76, 2.31, '#3dff00'],
  [21, 'Sc', 'Scandium', 'Escandio', 44.956, 1.70, 2.11, '#e6e6e6'],
  [22, 'Ti', 'Titanium', 'Titanio', 47.867, 1.60, 2.00, '#bfc2c7'],
  [23, 'V', 'Vanadium', 'Vanadio', 50.942, 1.53, 2.00, '#a6a6ab'],
  [24, 'Cr', 'Chromium', 'Cromo', 51.996, 1.39, 2.00, '#8a99c7'],
  [25, 'Mn', 'Manganese', 'Manganeso', 54.938, 1.39, 2.00, '#9c7ac7'],
  [26, 'Fe', 'Iron', 'Hierro', 55.845, 1.32, 2.00, '#e06633'],
  [27, 'Co', 'Cobalt', 'Cobalto', 58.933, 1.26, 2.00, '#f090a0'],
  [28, 'Ni', 'Nickel', 'Níquel', 58.693, 1.24, 1.63, '#50d050'],
  [29, 'Cu', 'Copper', 'Cobre', 63.546, 1.32, 1.40, '#c88033'],
  [30, 'Zn', 'Zinc', 'Zinc', 65.38, 1.22, 1.39, '#7d80b0'],
  [31, 'Ga', 'Gallium', 'Galio', 69.723, 1.22, 1.87, '#c28f8f'],
  [32, 'Ge', 'Germanium', 'Germanio', 72.63, 1.20, 2.11, '#668f8f'],
  [33, 'As', 'Arsenic', 'Arsénico', 74.922, 1.19, 1.85, '#bd80e3'],
  [34, 'Se', 'Selenium', 'Selenio', 78.971, 1.20, 1.90, '#ffa100'],
  [35, 'Br', 'Bromine', 'Bromo', 79.904, 1.20, 1.85, '#a62929'],
  [36, 'Kr', 'Krypton', 'Kriptón', 83.798, 1.16, 2.02, '#5cb8d1'],
  [37, 'Rb', 'Rubidium', 'Rubidio', 85.468, 2.20, 3.03, '#702eb0'],
  [38, 'Sr', 'Strontium', 'Estroncio', 87.62, 1.95, 2.49, '#00ff00'],
  [39, 'Y', 'Yttrium', 'Itrio', 88.906, 1.90, 2.00, '#94ffff'],
  [40, 'Zr', 'Zirconium', 'Circonio', 91.224, 1.75, 2.00, '#94e0e0'],
  [41, 'Nb', 'Niobium', 'Niobio', 92.906, 1.64, 2.00, '#73c2c9'],
  [42, 'Mo', 'Molybdenum', 'Molibdeno', 95.95, 1.54, 2.00, '#54b5b5'],
  [43, 'Tc', 'Technetium', 'Tecnecio', 98, 1.47, 2.00, '#3b9e9e'],
  [44, 'Ru', 'Ruthenium', 'Rutenio', 101.07, 1.46, 2.00, '#248f8f'],
  [45, 'Rh', 'Rhodium', 'Rodio', 102.91, 1.42, 2.00, '#0a7d8c'],
  [46, 'Pd', 'Palladium', 'Paladio', 106.42, 1.39, 1.63, '#006985'],
  [47, 'Ag', 'Silver', 'Plata', 107.87, 1.45, 1.72, '#c0c0c0'],
  [48, 'Cd', 'Cadmium', 'Cadmio', 112.41, 1.44, 1.58, '#ffd98f'],
  [49, 'In', 'Indium', 'Indio', 114.82, 1.42, 1.93, '#a67573'],
  [50, 'Sn', 'Tin', 'Estaño', 118.71, 1.39, 2.17, '#668080'],
  [51, 'Sb', 'Antimony', 'Antimonio', 121.76, 1.39, 2.06, '#9e63b5'],
  [52, 'Te', 'Tellurium', 'Telurio', 127.60, 1.38, 2.06, '#d47a00'],
  [53, 'I', 'Iodine', 'Yodo', 126.904, 1.39, 1.98, '#940094'],
  [54, 'Xe', 'Xenon', 'Xenón', 131.29, 1.40, 2.16, '#429eb0'],
  [55, 'Cs', 'Cesium', 'Cesio', 132.91, 2.44, 3.43, '#57178f'],
  [56, 'Ba', 'Barium', 'Bario', 137.33, 2.15, 2.68, '#00c900'],
  [57, 'La', 'Lanthanum', 'Lantano', 138.91, 2.07, 2.00, '#70d4ff'],
  [58, 'Ce', 'Cerium', 'Cerio', 140.12, 2.04, 2.00, '#ffffc7'],
  [59, 'Pr', 'Praseodymium', 'Praseodimio', 140.91, 2.03, 2.00, '#d9ffc7'],
  [60, 'Nd', 'Neodymium', 'Neodimio', 144.24, 2.01, 2.00, '#c7ffc7'],
  [61, 'Pm', 'Promethium', 'Prometio', 145, 1.99, 2.00, '#a3ffc7'],
  [62, 'Sm', 'Samarium', 'Samario', 150.36, 1.98, 2.00, '#8fffc7'],
  [63, 'Eu', 'Europium', 'Europio', 151.96, 1.98, 2.00, '#61ffc7'],
  [64, 'Gd', 'Gadolinium', 'Gadolinio', 157.25, 1.96, 2.00, '#45ffc7'],
  [65, 'Tb', 'Terbium', 'Terbio', 158.93, 1.94, 2.00, '#30ffc7'],
  [66, 'Dy', 'Dysprosium', 'Disprosio', 162.50, 1.92, 2.00, '#1fffc7'],
  [67, 'Ho', 'Holmium', 'Holmio', 164.93, 1.92, 2.00, '#00ff9c'],
  [68, 'Er', 'Erbium', 'Erbio', 167.26, 1.89, 2.00, '#00e675'],
  [69, 'Tm', 'Thulium', 'Tulio', 168.93, 1.90, 2.00, '#00d452'],
  [70, 'Yb', 'Ytterbium', 'Iterbio', 173.05, 1.87, 2.00, '#00bf38'],
  [71, 'Lu', 'Lutetium', 'Lutecio', 174.97, 1.87, 2.00, '#00ab24'],
  [72, 'Hf', 'Hafnium', 'Hafnio', 178.49, 1.75, 2.00, '#4dc2ff'],
  [73, 'Ta', 'Tantalum', 'Tántalo', 180.95, 1.70, 2.00, '#4da6ff'],
  [74, 'W', 'Tungsten', 'Wolframio', 183.84, 1.62, 2.00, '#2194d6'],
  [75, 'Re', 'Rhenium', 'Renio', 186.21, 1.51, 2.00, '#267dab'],
  [76, 'Os', 'Osmium', 'Osmio', 190.23, 1.44, 2.00, '#266696'],
  [77, 'Ir', 'Iridium', 'Iridio', 192.22, 1.41, 2.00, '#175487'],
  [78, 'Pt', 'Platinum', 'Platino', 195.084, 1.36, 1.75, '#d0d0e0'],
  [79, 'Au', 'Gold', 'Oro', 196.967, 1.36, 1.66, '#ffd123'],
  [80, 'Hg', 'Mercury', 'Mercurio', 200.59, 1.32, 1.55, '#b8b8d0'],
  [81, 'Tl', 'Thallium', 'Talio', 204.38, 1.45, 1.96, '#a6544d'],
  [82, 'Pb', 'Lead', 'Plomo', 207.2, 1.46, 2.02, '#575961'],
  [83, 'Bi', 'Bismuth', 'Bismuto', 208.98, 1.48, 2.07, '#9e4fb5'],
  [84, 'Po', 'Polonium', 'Polonio', 209, 1.40, 1.97, '#ab5c00'],
  [85, 'At', 'Astatine', 'Astato', 210, 1.50, 2.02, '#754f45'],
  [86, 'Rn', 'Radon', 'Radón', 222, 1.50, 2.20, '#428296'],
  [87, 'Fr', 'Francium', 'Francio', 223, 2.60, 3.48, '#420066'],
  [88, 'Ra', 'Radium', 'Radio', 226, 2.21, 2.83, '#007d00'],
  [89, 'Ac', 'Actinium', 'Actinio', 227, 2.15, 2.00, '#70abfa'],
  [90, 'Th', 'Thorium', 'Torio', 232.04, 2.06, 2.00, '#00baff'],
  [91, 'Pa', 'Protactinium', 'Protactinio', 231.04, 2.00, 2.00, '#00a1ff'],
  [92, 'U', 'Uranium', 'Uranio', 238.03, 1.96, 1.86, '#008fff'],
  [93, 'Np', 'Neptunium', 'Neptunio', 237, 1.90, 2.00, '#0080ff'],
  [94, 'Pu', 'Plutonium', 'Plutonio', 244, 1.87, 2.00, '#006bff'],
  [95, 'Am', 'Americium', 'Americio', 243, 1.80, 2.00, '#545cf2'],
  [96, 'Cm', 'Curium', 'Curio', 247, 1.69, 2.00, '#785ce3'],
  [97, 'Bk', 'Berkelium', 'Berkelio', 247, 1.68, 2.00, '#8a4fe3'],
  [98, 'Cf', 'Californium', 'Californio', 251, 1.68, 2.00, '#a136d4'],
  [99, 'Es', 'Einsteinium', 'Einstenio', 252, 1.65, 2.00, '#b31fd4'],
  [100, 'Fm', 'Fermium', 'Fermio', 257, 1.67, 2.00, '#b31fba'],
  [101, 'Md', 'Mendelevium', 'Mendelevio', 258, 1.73, 2.00, '#b30da6'],
  [102, 'No', 'Nobelium', 'Nobelio', 259, 1.76, 2.00, '#bd0d87'],
  [103, 'Lr', 'Lawrencium', 'Lawrencio', 266, 1.61, 2.00, '#c70066'],
  [104, 'Rf', 'Rutherfordium', 'Rutherfordio', 267, 1.57, 2.00, '#cc0059'],
  [105, 'Db', 'Dubnium', 'Dubnio', 268, 1.49, 2.00, '#d1004f'],
  [106, 'Sg', 'Seaborgium', 'Seaborgio', 269, 1.43, 2.00, '#d90045'],
  [107, 'Bh', 'Bohrium', 'Bohrio', 270, 1.41, 2.00, '#e00038'],
  [108, 'Hs', 'Hassium', 'Hasio', 277, 1.34, 2.00, '#e6002e'],
  [109, 'Mt', 'Meitnerium', 'Meitnerio', 278, 1.29, 2.00, '#eb0026'],
  [110, 'Ds', 'Darmstadtium', 'Darmstatio', 281, 1.28, 2.00, '#eb0026'],
  [111, 'Rg', 'Roentgenium', 'Roentgenio', 282, 1.21, 2.00, '#eb0026'],
  [112, 'Cn', 'Copernicium', 'Copernicio', 285, 1.22, 2.00, '#eb0026'],
  [113, 'Nh', 'Nihonium', 'Nihonio', 286, 1.36, 2.00, '#eb0026'],
  [114, 'Fl', 'Flerovium', 'Flerovio', 289, 1.43, 2.00, '#eb0026'],
  [115, 'Mc', 'Moscovium', 'Moscovio', 290, 1.62, 2.00, '#eb0026'],
  [116, 'Lv', 'Livermorium', 'Livermorio', 293, 1.75, 2.00, '#eb0026'],
  [117, 'Ts', 'Tennessine', 'Teneso', 294, 1.65, 2.00, '#eb0026'],
  [118, 'Og', 'Oganesson', 'Oganesón', 294, 1.57, 2.00, '#eb0026'],
];

function blendHex(hex: string, target: number, amount: number): string {
  const clean = hex.replace('#', '');
  const r = Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount) + target * amount);
  const g = Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount) + target * amount);
  const b = Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount) + target * amount);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const ALL_ELEMENTS: ElementInfo[] = RAW_ELEMENTS.map(
  ([z, symbol, name, nameEs, mass, covalentRadius, vdwRadius, cpkColor]) => {
    const lum = hexLuminance(cpkColor);
    // Keep pastel & ink palettes legible on light canvases (avoid washing bright atoms into white)
    const pastelColor = lum > 0.72 ? blendHex(cpkColor, 130, 0.2) : blendHex(cpkColor, 195, 0.16);
    const inkColor = lum > 0.7 ? blendHex(cpkColor, 95, 0.22) : blendHex(cpkColor, 28, 0.16);
    return {
      z,
      symbol,
      name,
      nameEs,
      mass,
      covalentRadius,
      vdwRadius,
      cpkColor,
      pastelColor,
      inkColor,
    };
  }
);

export const ELEMENTS_BY_SYMBOL: Record<string, ElementInfo> = {};
export const Z_TO_SYMBOL: Record<number, string> = {};

for (const el of ALL_ELEMENTS) {
  ELEMENTS_BY_SYMBOL[el.symbol] = el;
  Z_TO_SYMBOL[el.z] = el.symbol;
}

const FALLBACK_ELEMENT: ElementInfo = {
  z: 0,
  symbol: 'X',
  name: 'Unknown',
  nameEs: 'Desconocido',
  mass: 12,
  covalentRadius: 0.77,
  vdwRadius: 1.7,
  cpkColor: '#9aa3b2',
  pastelColor: '#9aa3b2',
  inkColor: '#9aa3b2',
};

export function normalizeSymbol(raw: string): string {
  const cleaned = raw.trim().replace(/[^A-Za-z]/g, '');
  if (!cleaned) return 'C';
  return cleaned[0].toUpperCase() + cleaned.slice(1).toLowerCase();
}

export function getElement(symbolOrZ: string | number): ElementInfo {
  if (typeof symbolOrZ === 'number') {
    const sym = Z_TO_SYMBOL[Math.trunc(symbolOrZ)];
    return sym ? ELEMENTS_BY_SYMBOL[sym] : FALLBACK_ELEMENT;
  }
  const norm = normalizeSymbol(symbolOrZ);
  return ELEMENTS_BY_SYMBOL[norm] ?? { ...FALLBACK_ELEMENT, symbol: norm };
}

export function searchElements(query: string, limit = 12): ElementInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const exact: ElementInfo[] = [];
  const prefix: ElementInfo[] = [];
  const contains: ElementInfo[] = [];
  for (const el of ALL_ELEMENTS) {
    const sym = el.symbol.toLowerCase();
    const en = el.name.toLowerCase();
    const es = el.nameEs.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const qNorm = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (sym === qNorm || String(el.z) === qNorm) exact.push(el);
    else if (sym.startsWith(qNorm) || en.startsWith(qNorm) || es.startsWith(qNorm)) prefix.push(el);
    else if (en.includes(qNorm) || es.includes(qNorm)) contains.push(el);
  }
  return [...exact, ...prefix, ...contains].slice(0, limit);
}

export function computeFormula(atoms: Atom[]): string {
  const counts: Record<string, number> = {};
  for (const a of atoms) {
    const sym = normalizeSymbol(a.element);
    counts[sym] = (counts[sym] ?? 0) + 1;
  }
  const ordered: string[] = [];
  if (counts.C) {
    ordered.push('C' + (counts.C > 1 ? counts.C : ''));
    delete counts.C;
  }
  if (counts.H) {
    ordered.push('H' + (counts.H > 1 ? counts.H : ''));
    delete counts.H;
  }
  for (const key of Object.keys(counts).sort()) {
    ordered.push(key + (counts[key] > 1 ? counts[key] : ''));
  }
  return ordered.join('');
}

const SUBSCRIPT_DIGITS: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
};

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};

export function formatFormula(formula: string, charge?: number): string {
  const withSubs = formula.replace(/\d/g, (d) => SUBSCRIPT_DIGITS[d] ?? d);
  if (!charge) return withSubs;
  const abs = Math.abs(charge);
  const mag = abs === 1 ? '' : String(abs).replace(/\d/g, (d) => SUPERSCRIPT_DIGITS[d] ?? d);
  const sign = charge > 0 ? '⁺' : '⁻';
  return `${withSubs}${mag}${sign}`;
}

export function inferBonds(atoms: Atom[], tolerance = 1.22, partialTolerance = 1.38): Bond[] {
  const bonds: Bond[] = [];
  const n = atoms.length;
  for (let i = 0; i < n; i += 1) {
    const ei = normalizeSymbol(atoms[i].element);
    const ri = getElement(ei).covalentRadius;
    for (let j = i + 1; j < n; j += 1) {
      const ej = normalizeSymbol(atoms[j].element);
      const rj = getElement(ej).covalentRadius;
      const dx = atoms[i].x - atoms[j].x;
      const dy = atoms[i].y - atoms[j].y;
      const dz = atoms[i].z - atoms[j].z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const minD = 0.4;
      const covSum = ri + rj;
      const covMax = covSum * tolerance;
      const partMax = covSum * partialTolerance;
      if (d >= minD && d <= covMax) {
        let order = 1;
        if (ei !== 'H' && ej !== 'H') {
          if (d < covSum * 0.815) {
            order = 3;
          } else if (d < covSum * 0.905) {
            order = 2;
          }
        }
        bonds.push({ a: i, b: j, order });
      } else if (d > covMax && d <= partMax && !(ei === 'H' && ej === 'H')) {
        bonds.push({ a: i, b: j, order: 0.5, partial: true });
      }
    }
  }

  // Detect planar 5- and 6-membered conjugated/aromatic rings (e.g. benzene, pyridine, pyrrole)
  // so bonds in the ~1.32-1.44 Å range are marked aromatic (order = 1.5) rather than saturated single bonds.
  const solidAdj: Array<Array<{ to: number; bondIdx: number; dist: number; covSum: number }>> =
    Array.from({ length: n }, () => []);
  const aromaticElems = new Set(['C', 'N', 'O', 'S', 'P']);
  bonds.forEach((b, bondIdx) => {
    if (b.partial) return;
    const ea = normalizeSymbol(atoms[b.a].element);
    const eb = normalizeSymbol(atoms[b.b].element);
    if (!aromaticElems.has(ea) || !aromaticElems.has(eb)) return;
    const covSum = getElement(ea).covalentRadius + getElement(eb).covalentRadius;
    const dist = measureDistance(atoms[b.a], atoms[b.b]);
    if (dist <= covSum * 0.965) {
      solidAdj[b.a].push({ to: b.b, bondIdx, dist, covSum });
      solidAdj[b.b].push({ to: b.a, bondIdx, dist, covSum });
    }
  });

  const isRingPlanar = (ring: number[]): boolean => {
    if (ring.length < 5) return false;
    const p0 = atomPos(atoms[ring[0]]);
    const v1 = vecSub(atomPos(atoms[ring[1]]), p0);
    const v2 = vecSub(atomPos(atoms[ring[2]]), p0);
    const normal = vecCross(v1, v2);
    const nLen = vecLen(normal);
    if (nLen < 1e-4) return false;
    const nx = normal[0] / nLen;
    const ny = normal[1] / nLen;
    const nz = normal[2] / nLen;
    for (let k = 3; k < ring.length; k += 1) {
      const pk = vecSub(atomPos(atoms[ring[k]]), p0);
      const planeDist = Math.abs(pk[0] * nx + pk[1] * ny + pk[2] * nz);
      if (planeDist > 0.14) return false;
    }
    return true;
  };

  const aromaticBondIndices = new Set<number>();
  for (let start = 0; start < n; start += 1) {
    if (solidAdj[start].length < 2) continue;
    // Small bounded DFS for simple 5- or 6-cycles anchored at `start` (indices >= start avoids duplicates)
    const stack: Array<{ path: number[]; bondPath: number[] }> = [{ path: [start], bondPath: [] }];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      const last = cur.path[cur.path.length - 1];
      if (cur.path.length > 6) continue;
      for (const edge of solidAdj[last]) {
        if (edge.to === start && (cur.path.length === 5 || cur.path.length === 6)) {
          if (isRingPlanar(cur.path)) {
            for (const bi of cur.bondPath) aromaticBondIndices.add(bi);
            aromaticBondIndices.add(edge.bondIdx);
          }
          continue;
        }
        if (edge.to <= start || cur.path.length === 6) continue;
        if (cur.path.includes(edge.to)) continue;
        stack.push({ path: [...cur.path, edge.to], bondPath: [...cur.bondPath, edge.bondIdx] });
      }
    }
  }

  for (const bi of aromaticBondIndices) {
    if ((bonds[bi].order ?? 1) < 2) {
      bonds[bi].order = 1.5;
    }
  }

  return bonds;
}

export function vecSub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vecDot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vecCross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vecLen(a: Vec3): number {
  return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
}

export function atomPos(a: Atom): Vec3 {
  return [a.x, a.y, a.z];
}

export function measureDistance(a: Atom, b: Atom): number {
  return vecLen(vecSub(atomPos(a), atomPos(b)));
}

export function measureAngle(a: Atom, b: Atom, c: Atom): number {
  const v1 = vecSub(atomPos(a), atomPos(b));
  const v2 = vecSub(atomPos(c), atomPos(b));
  const l1 = vecLen(v1);
  const l2 = vecLen(v2);
  if (l1 < 1e-8 || l2 < 1e-8) return 0;
  const cos = Math.max(-1, Math.min(1, vecDot(v1, v2) / (l1 * l2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function measureDihedral(a: Atom, b: Atom, c: Atom, d: Atom): number {
  const b1 = vecSub(atomPos(b), atomPos(a));
  const b2 = vecSub(atomPos(c), atomPos(b));
  const b3 = vecSub(atomPos(d), atomPos(c));
  const n1 = vecCross(b1, b2);
  const n2 = vecCross(b2, b3);
  const b2Len = vecLen(b2);
  if (vecLen(n1) < 1e-8 || vecLen(n2) < 1e-8 || b2Len < 1e-8) return 0;
  const b2Unit: Vec3 = [b2[0] / b2Len, b2[1] / b2Len, b2[2] / b2Len];
  const m1 = vecCross(n1, b2Unit);
  const x = vecDot(n1, n2);
  const y = vecDot(m1, n2);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

export function computeCentroid(atoms: Atom[]): Vec3 {
  if (atoms.length === 0) return [0, 0, 0];
  let sx = 0, sy = 0, sz = 0;
  for (const a of atoms) {
    sx += a.x; sy += a.y; sz += a.z;
  }
  return [sx / atoms.length, sy / atoms.length, sz / atoms.length];
}

const HBOND_DONOR_ACCEPTOR = new Set(['N', 'O', 'F', 'Cl', 'S']);

/**
 * Detects non-covalent hydrogen bonds D–H···A from 3D coordinates and covalent bonds.
 * Criteria: D, A ∈ {N, O, F, Cl, S}, 1.50 <= d(H···A) <= 2.70 Å, d(D···A) <= 3.50 Å,
 * ∠D–H···A >= 120°, excluding pairs already covalently bonded.
 */
export function detectHydrogenBonds(
  atoms: Atom[],
  inputBonds?: Bond[],
): Array<{
  donor: number;
  hydrogen: number;
  acceptor: number;
  distanceHA: number;
  distanceDA: number;
  angleDHA: number;
}> {
  if (atoms.length < 3) return [];
  const bonds = inputBonds ?? inferBonds(atoms);
  const covalentPairs = new Set<string>();
  const hDonor = new Map<number, number>();

  for (const b of bonds) {
    if (b.partial) continue;
    const key = b.a < b.b ? `${b.a}:${b.b}` : `${b.b}:${b.a}`;
    covalentPairs.add(key);
    const ea = normalizeSymbol(atoms[b.a].element);
    const eb = normalizeSymbol(atoms[b.b].element);
    if (ea === 'H' && HBOND_DONOR_ACCEPTOR.has(eb)) {
      if (!hDonor.has(b.a) || measureDistance(atoms[b.a], atoms[b.b]) < measureDistance(atoms[b.a], atoms[hDonor.get(b.a)!])) {
        hDonor.set(b.a, b.b);
      }
    } else if (eb === 'H' && HBOND_DONOR_ACCEPTOR.has(ea)) {
      if (!hDonor.has(b.b) || measureDistance(atoms[b.b], atoms[b.a]) < measureDistance(atoms[b.b], atoms[hDonor.get(b.b)!])) {
        hDonor.set(b.b, b.a);
      }
    }
  }

  const results: Array<{
    donor: number;
    hydrogen: number;
    acceptor: number;
    distanceHA: number;
    distanceDA: number;
    angleDHA: number;
  }> = [];

  for (const [hIdx, dIdx] of hDonor.entries()) {
    const hAtom = atoms[hIdx];
    const dAtom = atoms[dIdx];
    for (let aIdx = 0; aIdx < atoms.length; aIdx += 1) {
      if (aIdx === hIdx || aIdx === dIdx) continue;
      const aSym = normalizeSymbol(atoms[aIdx].element);
      if (!HBOND_DONOR_ACCEPTOR.has(aSym)) continue;
      const keyHA = hIdx < aIdx ? `${hIdx}:${aIdx}` : `${aIdx}:${hIdx}`;
      const keyDA = dIdx < aIdx ? `${dIdx}:${aIdx}` : `${aIdx}:${dIdx}`;
      if (covalentPairs.has(keyHA) || covalentPairs.has(keyDA)) continue;

      const dHA = measureDistance(hAtom, atoms[aIdx]);
      if (dHA < 1.5 || dHA > 2.7) continue;
      const dDA = measureDistance(dAtom, atoms[aIdx]);
      if (dDA > 3.5) continue;
      const angle = measureAngle(dAtom, hAtom, atoms[aIdx]);
      if (angle < 120) continue;

      results.push({
        donor: dIdx,
        hydrogen: hIdx,
        acceptor: aIdx,
        distanceHA: dHA,
        distanceDA: dDA,
        angleDHA: angle,
      });
    }
  }

  return results;
}

const PAULING_EN: Record<string, number> = {
  H: 2.20, Li: 0.98, Be: 1.57, B: 2.04, C: 2.55, N: 3.04, O: 3.44, F: 3.98,
  Na: 0.93, Mg: 1.31, Al: 1.61, Si: 1.90, P: 2.19, S: 2.58, Cl: 3.16,
  K: 0.82, Ca: 1.00, Ti: 1.54, Cr: 1.66, Mn: 1.55, Fe: 1.83, Co: 1.88,
  Ni: 1.91, Cu: 1.90, Zn: 1.65, Br: 2.96, Pd: 2.20, Ag: 1.93, Sn: 1.96,
  I: 2.66, Pt: 2.28, Au: 2.54,
};

/**
 * Returns Mulliken/log partial charges when available on atoms; otherwise computes a
 * zero-sum electronegativity-based estimate across covalent bonds so 3D charge coloring
 * and charge labels remain informative for plain XYZ / SMILES structures.
 */
export function resolveAtomicCharges(atoms: Atom[], inputBonds?: Bond[]): {
  charges: number[];
  isEstimated: boolean;
} {
  const hasReal = atoms.some((a) => typeof a.charge === 'number' && Number.isFinite(a.charge));
  if (hasReal) {
    return {
      charges: atoms.map((a) => (typeof a.charge === 'number' && Number.isFinite(a.charge) ? a.charge : 0)),
      isEstimated: false,
    };
  }
  const charges = new Array<number>(atoms.length).fill(0);
  const bonds = inputBonds ?? inferBonds(atoms);
  for (const b of bonds) {
    if (b.partial) continue;
    const enA = PAULING_EN[normalizeSymbol(atoms[b.a].element)] ?? 2.2;
    const enB = PAULING_EN[normalizeSymbol(atoms[b.b].element)] ?? 2.2;
    const orderFactor = Math.min(2, b.order ?? 1) * 0.14;
    const delta = (enB - enA) * orderFactor;
    charges[b.a] += delta;
    charges[b.b] -= delta;
  }
  return { charges, isEstimated: true };
}

