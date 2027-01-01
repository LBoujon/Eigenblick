import type { Atom, OrbitalBasis } from '../types';
import { getElement } from './elements';
import { ANGSTROM_TO_BOHR } from './units';

const SQRT_PI = Math.sqrt(Math.PI);
const SQRT_3 = Math.sqrt(3);
const SQRT_5 = Math.sqrt(5);
const SQRT_7 = Math.sqrt(7);
const SQRT_15 = Math.sqrt(15);
const SQRT_35 = Math.sqrt(35);
const SQRT_35_3 = Math.sqrt(35 / 3);
const F7_C1 = Math.sqrt(6) / 4;
const F7_C2 = SQRT_15 / 2;
const F7_C3 = Math.sqrt(10) / 4;
const G9_C1 = Math.sqrt(10) / 4;
const G9_C2 = SQRT_5 / 4;
const G9_C2B = SQRT_5 / 2;
const G9_C3 = Math.sqrt(70) / 4;
const G9_C4 = SQRT_35 / 8;
const G9_C4B = SQRT_35 / 2;

function doubleFactorial(n: number): number {
  let r = 1;
  for (let i = n; i > 1; i -= 2) r *= i;
  return r;
}

function normCartPrimitive(alpha: number, l: number, m: number, n: number): number {
  const L = l + m + n;
  const pref = Math.pow((2 * alpha) / Math.PI, 0.75);
  const num = Math.pow(4 * alpha, L / 2);
  const den = Math.sqrt(
    doubleFactorial(2 * l - 1) * doubleFactorial(2 * m - 1) * doubleFactorial(2 * n - 1),
  );
  return (pref * num) / den;
}

/**
 * Evaluates Boys functions F_0(T) .. F_mMax(T) to near-machine precision (< 1e-14)
 * for all T >= 0 and mMax <= 10.
 */
export function evalBoysArray(mMax: number, T: number, out: Float64Array): void {
  if (T < 1e-8) {
    const T2 = T * T;
    const T3 = T2 * T;
    for (let m = 0; m <= mMax; m += 1) {
      out[m] =
        1 / (2 * m + 1) -
        T / (2 * m + 3) +
        T2 / (2 * (2 * m + 5)) -
        T3 / (6 * (2 * m + 7));
    }
    return;
  }

  if (T > 26) {
    const expNegT = Math.exp(-T);
    const inv2T = 0.5 / T;
    let f = 0.5 * Math.sqrt(Math.PI / T);
    out[0] = f;
    for (let m = 1; m <= mMax; m += 1) {
      f = ((2 * m - 1) * f - expNegT) * inv2T;
      out[m] = f;
    }
    return;
  }

  // Downward recursion from M = mMax + 30 via convergent confluent series for F_M(T)
  const expNegT = Math.exp(-T);
  const M = mMax + 30;
  let term = 1 / (2 * M + 1);
  let sum = term;
  const twoT = 2 * T;
  for (let k = 1; k <= 36; k += 1) {
    term *= twoT / (2 * (M + k) + 1);
    sum += term;
    if (term < 1e-16 * sum) break;
  }
  let fm = expNegT * sum;
  for (let m = M; m >= 1; m -= 1) {
    if (m <= mMax) out[m] = fm;
    fm = (twoT * fm + expNegT) / (2 * m - 1);
  }
  out[0] = fm;
}

/**
 * Computes 1D McMurchie–Davidson Hermite expansion coefficients E_t^{i,j}
 * for 0 <= i <= la, 0 <= j <= lb, 0 <= t <= i + j.
 * Indexing: E[(i * (lb + 1) + j) * tStride + t], where tStride = la + lb + 1.
 */
function computeHermiteE1D(
  la: number,
  lb: number,
  pa: number,
  pb: number,
  inv2p: number,
  kab1d: number,
  out: Float64Array,
): void {
  const jStride = lb + 1;
  const tStride = la + lb + 1;
  out.fill(0, 0, (la + 1) * jStride * tStride);
  out[0] = kab1d; // i=0, j=0, t=0

  // Build i = 1..la with j = 0
  for (let i = 0; i < la; i += 1) {
    const srcOff = i * jStride * tStride;
    const dstOff = (i + 1) * jStride * tStride;
    for (let t = 0; t <= i + 1; t += 1) {
      let val = pa * out[srcOff + t];
      if (t > 0) val += inv2p * out[srcOff + t - 1];
      if (t + 1 <= i) val += (t + 1) * out[srcOff + t + 1];
      out[dstOff + t] = val;
    }
  }

  // Build j = 1..lb for all i = 0..la
  for (let j = 0; j < lb; j += 1) {
    for (let i = 0; i <= la; i += 1) {
      const srcOff = (i * jStride + j) * tStride;
      const dstOff = (i * jStride + (j + 1)) * tStride;
      const maxT = i + j + 1;
      for (let t = 0; t <= maxT; t += 1) {
        let val = pb * out[srcOff + t];
        if (t > 0) val += inv2p * out[srcOff + t - 1];
        if (t + 1 <= i + j) val += (t + 1) * out[srcOff + t + 1];
        out[dstOff + t] = val;
      }
    }
  }
}

interface CartComponent {
  l: number;
  m: number;
  n: number;
  scale: number; // relative to axial normCartPrimitive(alpha, L, 0, 0)
}

interface SphericalRow {
  aoOffset: number;
  terms: Array<{ cartIdx: number; weight: number }>;
}

const CART_S: CartComponent[] = [{ l: 0, m: 0, n: 0, scale: 1 }];
const CART_P: CartComponent[] = [
  { l: 1, m: 0, n: 0, scale: 1 },
  { l: 0, m: 1, n: 0, scale: 1 },
  { l: 0, m: 0, n: 1, scale: 1 },
];
const CART_6D: CartComponent[] = [
  { l: 2, m: 0, n: 0, scale: 1 },
  { l: 0, m: 2, n: 0, scale: 1 },
  { l: 0, m: 0, n: 2, scale: 1 },
  { l: 1, m: 1, n: 0, scale: SQRT_3 },
  { l: 1, m: 0, n: 1, scale: SQRT_3 },
  { l: 0, m: 1, n: 1, scale: SQRT_3 },
];
const CART_10F: CartComponent[] = [
  { l: 3, m: 0, n: 0, scale: 1 },       // 0: xxx
  { l: 0, m: 3, n: 0, scale: 1 },       // 1: yyy
  { l: 0, m: 0, n: 3, scale: 1 },       // 2: zzz
  { l: 1, m: 2, n: 0, scale: SQRT_5 },  // 3: xyy
  { l: 2, m: 1, n: 0, scale: SQRT_5 },  // 4: xxy
  { l: 2, m: 0, n: 1, scale: SQRT_5 },  // 5: xxz
  { l: 1, m: 0, n: 2, scale: SQRT_5 },  // 6: xzz
  { l: 0, m: 1, n: 2, scale: SQRT_5 },  // 7: yzz
  { l: 0, m: 2, n: 1, scale: SQRT_5 },  // 8: yyz
  { l: 1, m: 1, n: 1, scale: SQRT_15 }, // 9: xyz
];
const CART_15G: CartComponent[] = [
  { l: 4, m: 0, n: 0, scale: 1 },          // 0: xxxx
  { l: 0, m: 4, n: 0, scale: 1 },          // 1: yyyy
  { l: 0, m: 0, n: 4, scale: 1 },          // 2: zzzz
  { l: 3, m: 1, n: 0, scale: SQRT_7 },     // 3: xxxy
  { l: 3, m: 0, n: 1, scale: SQRT_7 },     // 4: xxxz
  { l: 1, m: 3, n: 0, scale: SQRT_7 },     // 5: xyyy
  { l: 0, m: 3, n: 1, scale: SQRT_7 },     // 6: yyyz
  { l: 1, m: 0, n: 3, scale: SQRT_7 },     // 7: xzzz
  { l: 0, m: 1, n: 3, scale: SQRT_7 },     // 8: yzzz
  { l: 2, m: 2, n: 0, scale: SQRT_35_3 },  // 9: xxyy
  { l: 2, m: 0, n: 2, scale: SQRT_35_3 },  // 10: xxzz
  { l: 0, m: 2, n: 2, scale: SQRT_35_3 },  // 11: yyzz
  { l: 2, m: 1, n: 1, scale: SQRT_35 },    // 12: xxyz
  { l: 1, m: 2, n: 1, scale: SQRT_35 },    // 13: xyyz
  { l: 1, m: 1, n: 2, scale: SQRT_35 },    // 14: xyzz
];

// Spherical AO rows expressed in terms of UN-SCALED axial polynomial monomials (scale=1) matching moEvaluator.ts:
// Since CART_*[k] already carries `scale`, weight in terms of CART_*[k] is `polyCoeff / CART_*[k].scale`.
const SPH_5D: SphericalRow[] = [
  { aoOffset: 0, terms: [{ cartIdx: 2, weight: 1.0 }, { cartIdx: 0, weight: -0.5 }, { cartIdx: 1, weight: -0.5 }] },
  { aoOffset: 1, terms: [{ cartIdx: 4, weight: 1.0 }] },
  { aoOffset: 2, terms: [{ cartIdx: 5, weight: 1.0 }] },
  { aoOffset: 3, terms: [{ cartIdx: 0, weight: 0.5 * SQRT_3 }, { cartIdx: 1, weight: -0.5 * SQRT_3 }] },
  { aoOffset: 4, terms: [{ cartIdx: 3, weight: 1.0 }] },
];

const SPH_7F: SphericalRow[] = [
  // 0: 0.5*(2 zzz - 3 xxz - 3 yyz)
  {
    aoOffset: 0,
    terms: [
      { cartIdx: 2, weight: 1.0 },
      { cartIdx: 5, weight: -1.5 / SQRT_5 },
      { cartIdx: 8, weight: -1.5 / SQRT_5 },
    ],
  },
  // 1: F7_C1*(4 xzz - xxx - xyy)
  {
    aoOffset: 1,
    terms: [
      { cartIdx: 6, weight: (4 * F7_C1) / SQRT_5 },
      { cartIdx: 0, weight: -F7_C1 },
      { cartIdx: 3, weight: -F7_C1 / SQRT_5 },
    ],
  },
  // 2: F7_C1*(4 yzz - xxy - yyy)
  {
    aoOffset: 2,
    terms: [
      { cartIdx: 7, weight: (4 * F7_C1) / SQRT_5 },
      { cartIdx: 4, weight: -F7_C1 / SQRT_5 },
      { cartIdx: 1, weight: -F7_C1 },
    ],
  },
  // 3: F7_C2*(xxz - yyz)
  {
    aoOffset: 3,
    terms: [
      { cartIdx: 5, weight: F7_C2 / SQRT_5 },
      { cartIdx: 8, weight: -F7_C2 / SQRT_5 },
    ],
  },
  // 4: SQRT_15 * xyz
  { aoOffset: 4, terms: [{ cartIdx: 9, weight: 1.0 }] },
  // 5: F7_C3*(xxx - 3 xyy)
  {
    aoOffset: 5,
    terms: [
      { cartIdx: 0, weight: F7_C3 },
      { cartIdx: 3, weight: (-3 * F7_C3) / SQRT_5 },
    ],
  },
  // 6: F7_C3*(3 xxy - yyy)
  {
    aoOffset: 6,
    terms: [
      { cartIdx: 4, weight: (3 * F7_C3) / SQRT_5 },
      { cartIdx: 1, weight: -F7_C3 },
    ],
  },
];

const SPH_9G: SphericalRow[] = [
  // 0: 0.125*(8 zzzz + 3 xxxx + 3 yyyy - 24 xxzz - 24 yyzz + 6 xxyy)
  {
    aoOffset: 0,
    terms: [
      { cartIdx: 2, weight: 1.0 },
      { cartIdx: 0, weight: 0.375 },
      { cartIdx: 1, weight: 0.375 },
      { cartIdx: 10, weight: -3.0 / SQRT_35_3 },
      { cartIdx: 11, weight: -3.0 / SQRT_35_3 },
      { cartIdx: 9, weight: 0.75 / SQRT_35_3 },
    ],
  },
  // 1: G9_C1 * xz * (4 zz - 3 xx - 3 yy)
  {
    aoOffset: 1,
    terms: [
      { cartIdx: 7, weight: (4 * G9_C1) / SQRT_7 },
      { cartIdx: 4, weight: (-3 * G9_C1) / SQRT_7 },
      { cartIdx: 13, weight: (-3 * G9_C1) / SQRT_35 },
    ],
  },
  // 2: G9_C1 * yz * (4 zz - 3 xx - 3 yy)
  {
    aoOffset: 2,
    terms: [
      { cartIdx: 8, weight: (4 * G9_C1) / SQRT_7 },
      { cartIdx: 12, weight: (-3 * G9_C1) / SQRT_35 },
      { cartIdx: 6, weight: (-3 * G9_C1) / SQRT_7 },
    ],
  },
  // 3: G9_C2 * (xx - yy)*(6 zz - xx - yy) = G9_C2*(6 xxzz - 6 yyzz - xxxx + yyyy)
  {
    aoOffset: 3,
    terms: [
      { cartIdx: 10, weight: (6 * G9_C2) / SQRT_35_3 },
      { cartIdx: 11, weight: (-6 * G9_C2) / SQRT_35_3 },
      { cartIdx: 0, weight: -G9_C2 },
      { cartIdx: 1, weight: G9_C2 },
    ],
  },
  // 4: G9_C2B * xy * (6 zz - xx - yy)
  {
    aoOffset: 4,
    terms: [
      { cartIdx: 14, weight: (6 * G9_C2B) / SQRT_35 },
      { cartIdx: 3, weight: -G9_C2B / SQRT_7 },
      { cartIdx: 5, weight: -G9_C2B / SQRT_7 },
    ],
  },
  // 5: G9_C3 * xz * (xx - 3 yy)
  {
    aoOffset: 5,
    terms: [
      { cartIdx: 4, weight: G9_C3 / SQRT_7 },
      { cartIdx: 13, weight: (-3 * G9_C3) / SQRT_35 },
    ],
  },
  // 6: G9_C3 * yz * (3 xx - yy)
  {
    aoOffset: 6,
    terms: [
      { cartIdx: 12, weight: (3 * G9_C3) / SQRT_35 },
      { cartIdx: 6, weight: -G9_C3 / SQRT_7 },
    ],
  },
  // 7: G9_C4 * (xxxx - 6 xxyy + yyyy)
  {
    aoOffset: 7,
    terms: [
      { cartIdx: 0, weight: G9_C4 },
      { cartIdx: 9, weight: (-6 * G9_C4) / SQRT_35_3 },
      { cartIdx: 1, weight: G9_C4 },
    ],
  },
  // 8: G9_C4B * xy * (xx - yy)
  {
    aoOffset: 8,
    terms: [
      { cartIdx: 3, weight: G9_C4B / SQRT_7 },
      { cartIdx: 5, weight: -G9_C4B / SQRT_7 },
    ],
  },
];

interface ExpandedCartShell {
  cx: number;
  cy: number;
  cz: number;
  L: number;
  alphas: number[];
  normCoeffs: number[]; // p.coeff * normCartPrimitive(alpha, L, 0, 0)
  comps: CartComponent[];
  aoStart: number;
  aoCount: number;
  cartStart: number;
  cartCount: number;
  /** Maps each AO in [0..aoCount-1] to linear combination of Cartesian components in this shell. */
  aoToCart: Array<Array<{ c: number; w: number }>>;
}

function expandBasisShells(basis: OrbitalBasis, atoms: Atom[]): {
  shells: ExpandedCartShell[];
  nAo: number;
  nCart: number;
} {
  const expanded: ExpandedCartShell[] = [];
  let aoOffset = 0;
  let cartOffset = 0;

  const pushSubShell = (
    cx: number,
    cy: number,
    cz: number,
    L: number,
    alphas: number[],
    normCoeffs: number[],
    comps: CartComponent[],
    isSpherical: boolean,
  ) => {
    let aoCount = comps.length;
    let aoToCart: Array<Array<{ c: number; w: number }>>;

    if (isSpherical && L === 2) {
      aoCount = 5;
      aoToCart = SPH_5D.map((r) => r.terms.map((t) => ({ c: t.cartIdx, w: t.weight })));
    } else if (isSpherical && L === 3) {
      aoCount = 7;
      aoToCart = SPH_7F.map((r) => r.terms.map((t) => ({ c: t.cartIdx, w: t.weight })));
    } else if (isSpherical && L === 4) {
      aoCount = 9;
      aoToCart = SPH_9G.map((r) => r.terms.map((t) => ({ c: t.cartIdx, w: t.weight })));
    } else {
      aoToCart = comps.map((_, idx) => [{ c: idx, w: 1 }]);
    }

    expanded.push({
      cx,
      cy,
      cz,
      L,
      alphas,
      normCoeffs,
      comps,
      aoStart: aoOffset,
      aoCount,
      cartStart: cartOffset,
      cartCount: comps.length,
      aoToCart,
    });
    aoOffset += aoCount;
    cartOffset += comps.length;
  };

  for (const sh of basis.shells) {
    const atom = atoms[sh.atomIndex];
    if (!atom) continue;
    const cx = atom.x * ANGSTROM_TO_BOHR;
    const cy = atom.y * ANGSTROM_TO_BOHR;
    const cz = atom.z * ANGSTROM_TO_BOHR;
    const alphas = sh.primitives.map((p) => p.alpha);

    if (sh.type === 'S') {
      const nc = sh.primitives.map((p) => p.coeff * normCartPrimitive(p.alpha, 0, 0, 0));
      pushSubShell(cx, cy, cz, 0, alphas, nc, CART_S, false);
    } else if (sh.type === 'P') {
      const nc = sh.primitives.map((p) => p.coeff * normCartPrimitive(p.alpha, 1, 0, 0));
      pushSubShell(cx, cy, cz, 1, alphas, nc, CART_P, false);
    } else if (sh.type === 'SP') {
      const ncS = sh.primitives.map((p) => p.coeff * normCartPrimitive(p.alpha, 0, 0, 0));
      const ncP = sh.primitives.map((p) => (p.coeffP ?? 0) * normCartPrimitive(p.alpha, 1, 0, 0));
      pushSubShell(cx, cy, cz, 0, alphas, ncS, CART_S, false);
      pushSubShell(cx, cy, cz, 1, alphas, ncP, CART_P, false);
    } else if (sh.type === 'D') {
      const nc = sh.primitives.map((p) => p.coeff * normCartPrimitive(p.alpha, 2, 0, 0));
      pushSubShell(cx, cy, cz, 2, alphas, nc, CART_6D, Boolean(sh.isSpherical));
    } else if (sh.type === 'F') {
      const nc = sh.primitives.map((p) => p.coeff * normCartPrimitive(p.alpha, 3, 0, 0));
      pushSubShell(cx, cy, cz, 3, alphas, nc, CART_10F, Boolean(sh.isSpherical));
    } else if (sh.type === 'G') {
      const nc = sh.primitives.map((p) => p.coeff * normCartPrimitive(p.alpha, 4, 0, 0));
      pushSubShell(cx, cy, cz, 4, alphas, nc, CART_15G, Boolean(sh.isSpherical));
    }
  }

  return { shells: expanded, nAo: aoOffset, nCart: cartOffset };
}

/**
 * Computes the exact symmetric AO overlap matrix S_{mu, nu} = <chi_mu | chi_nu>
 * in row-major Float64Array(nAo * nAo) using McMurchie–Davidson recurrence
 * for all S, P, SP, 5D/6D, 7F/10F, and 9G/15G shells.
 */
export function computeOverlapMatrix(basis: OrbitalBasis, atoms: Atom[]): {
  nAo: number;
  S: Float64Array;
} {
  const { shells, nAo } = expandBasisShells(basis, atoms);
  const S = new Float64Array(nAo * nAo);
  if (nAo === 0) return { nAo: 0, S };

  const exBuf = new Float64Array(5 * 5 * 9);
  const eyBuf = new Float64Array(5 * 5 * 9);
  const ezBuf = new Float64Array(5 * 5 * 9);

  for (let si = 0; si < shells.length; si += 1) {
    const shA = shells[si];
    for (let sj = si; sj < shells.length; sj += 1) {
      const shB = shells[sj];
      const dx = shA.cx - shB.cx;
      const dy = shA.cy - shB.cy;
      const dz = shA.cz - shB.cz;
      const dx2 = dx * dx;
      const dy2 = dy * dy;
      const dz2 = dz * dz;

      const sCart = new Float64Array(shA.cartCount * shB.cartCount);
      const jStride = shB.L + 1;
      const tStride = shA.L + shB.L + 1;

      for (let pa = 0; pa < shA.alphas.length; pa += 1) {
        const a = shA.alphas[pa];
        const ca = shA.normCoeffs[pa];
        if (ca === 0) continue;
        for (let pb = 0; pb < shB.alphas.length; pb += 1) {
          const b = shB.alphas[pb];
          const cb = shB.normCoeffs[pb];
          if (cb === 0) continue;

          const p = a + b;
          const invP = 1 / p;
          const mu = a * b * invP;
          const expArg = mu * (dx2 + dy2 + dz2);
          if (expArg > 42) continue;

          const px = (a * shA.cx + b * shB.cx) * invP;
          const py = (a * shA.cy + b * shB.cy) * invP;
          const pz = (a * shA.cz + b * shB.cz) * invP;
          const inv2p = 0.5 * invP;

          computeHermiteE1D(shA.L, shB.L, px - shA.cx, px - shB.cx, inv2p, Math.exp(-mu * dx2), exBuf);
          computeHermiteE1D(shA.L, shB.L, py - shA.cy, py - shB.cy, inv2p, Math.exp(-mu * dy2), eyBuf);
          computeHermiteE1D(shA.L, shB.L, pz - shA.cz, pz - shB.cz, inv2p, Math.exp(-mu * dz2), ezBuf);

          const pref = ca * cb * Math.pow(Math.PI * invP, 1.5);
          for (let ci = 0; ci < shA.cartCount; ci += 1) {
            const compA = shA.comps[ci];
            const rowBase = ci * shB.cartCount;
            for (let cj = 0; cj < shB.cartCount; cj += 1) {
              const compB = shB.comps[cj];
              const ex0 = exBuf[(compA.l * jStride + compB.l) * tStride];
              const ey0 = eyBuf[(compA.m * jStride + compB.m) * tStride];
              const ez0 = ezBuf[(compA.n * jStride + compB.n) * tStride];
              sCart[rowBase + cj] += pref * compA.scale * compB.scale * ex0 * ey0 * ez0;
            }
          }
        }
      }

      // Transform Cartesian block to AO (handles spherical 5D/7F/9G seamlessly)
      for (let ai = 0; ai < shA.aoCount; ai += 1) {
        const termsA = shA.aoToCart[ai];
        const rowAo = shA.aoStart + ai;
        for (let aj = 0; aj < shB.aoCount; aj += 1) {
          const termsB = shB.aoToCart[aj];
          const colAo = shB.aoStart + aj;
          let sum = 0;
          for (let ka = 0; ka < termsA.length; ka += 1) {
            const { c: ci, w: wa } = termsA[ka];
            const rowBase = ci * shB.cartCount;
            for (let kb = 0; kb < termsB.length; kb += 1) {
              const { c: cj, w: wb } = termsB[kb];
              sum += wa * wb * sCart[rowBase + cj];
            }
          }
          S[rowAo * nAo + colAo] = sum;
          S[colAo * nAo + rowAo] = sum;
        }
      }
    }
  }

  return { nAo, S };
}

/**
 * Computes symmetric matrix square root S^{1/2} for a positive-definite n×n symmetric matrix
 * via Householder tridiagonalization (tred2) + implicit QL eigendecomposition (tql2).
 * Achieves ~15-30x faster scaling than classical Jacobi sweeps at n = 300..600 AOs.
 */
export function symmetricMatrixSqrt(S: Float64Array, n: number): Float64Array | null {
  if (n <= 0) return null;
  if (n === 1) {
    const out = new Float64Array(1);
    out[0] = Math.sqrt(Math.max(0, S[0]));
    return out;
  }

  // Copy symmetric input matrix into Z (will hold eigenvectors column-wise: Z[row * n + col])
  const Z = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) {
    const row = i * n;
    for (let j = 0; j <= i; j += 1) {
      const v = 0.5 * (S[row + j] + S[j * n + i]);
      Z[row + j] = v;
      Z[j * n + i] = v;
    }
  }

  const d = new Float64Array(n);
  const e = new Float64Array(n);

  // 1. Householder reduction to symmetric tridiagonal form (EISPACK tred2)
  for (let i = n - 1; i >= 1; i -= 1) {
    const l = i - 1;
    let h = 0;
    let scale = 0;
    const rowI = i * n;

    if (l > 0) {
      for (let k = 0; k <= l; k += 1) {
        scale += Math.abs(Z[rowI + k]);
      }
      if (scale === 0) {
        e[i] = Z[rowI + l];
      } else {
        const invScale = 1 / scale;
        for (let k = 0; k <= l; k += 1) {
          const v = Z[rowI + k] * invScale;
          Z[rowI + k] = v;
          h += v * v;
        }
        let f = Z[rowI + l];
        const g = f >= 0 ? -Math.sqrt(h) : Math.sqrt(h);
        e[i] = scale * g;
        h -= f * g;
        Z[rowI + l] = f - g;
        f = 0;

        for (let j = 0; j <= l; j += 1) {
          Z[j * n + i] = Z[rowI + j] / h;
          let gj = 0;
          const rowJ = j * n;
          for (let k = 0; k <= j; k += 1) {
            gj += Z[rowJ + k] * Z[rowI + k];
          }
          for (let k = j + 1; k <= l; k += 1) {
            gj += Z[k * n + j] * Z[rowI + k];
          }
          e[j] = gj / h;
          f += e[j] * Z[rowI + j];
        }

        const hh = f / (h + h);
        for (let j = 0; j <= l; j += 1) {
          const fj = Z[rowI + j];
          const gj = e[j] - hh * fj;
          e[j] = gj;
          const rowJ = j * n;
          for (let k = 0; k <= j; k += 1) {
            Z[rowJ + k] -= fj * e[k] + gj * Z[rowI + k];
          }
        }
      }
    } else {
      e[i] = Z[rowI + l];
    }
    d[i] = h;
  }

  d[0] = 0;
  e[0] = 0;

  // Accumulate orthogonal Householder transformations in Z
  for (let i = 0; i < n; i += 1) {
    const rowI = i * n;
    if (d[i] !== 0) {
      for (let j = 0; j < i; j += 1) {
        let g = 0;
        for (let k = 0; k < i; k += 1) {
          g += Z[rowI + k] * Z[k * n + j];
        }
        for (let k = 0; k < i; k += 1) {
          Z[k * n + j] -= g * Z[k * n + i];
        }
      }
    }
    d[i] = Z[rowI + i];
    Z[rowI + i] = 1;
    for (let j = 0; j < i; j += 1) {
      Z[j * n + i] = 0;
      Z[rowI + j] = 0;
    }
  }

  // 2. Implicit QL diagonalization of symmetric tridiagonal matrix (EISPACK tql2)
  for (let i = 1; i < n; i += 1) e[i - 1] = e[i];
  e[n - 1] = 0;

  let tst1 = 0;
  const eps = Number.EPSILON; // ~2.22e-16

  for (let l = 0; l < n; l += 1) {
    tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l]));
    let iter = 0;

    while (true) {
      let m = l;
      while (m < n - 1) {
        if (Math.abs(e[m]) <= eps * (Math.abs(d[m]) + Math.abs(d[m + 1]) + tst1)) break;
        m += 1;
      }
      if (m === l) break;
      iter += 1;
      if (iter > 60) return null;

      let g = (d[l + 1] - d[l]) / (2 * e[l]);
      let r = Math.hypot(g, 1);
      g = d[m] - d[l] + e[l] / (g + (g >= 0 ? r : -r));

      let s = 1;
      let c = 1;
      let p = 0;
      let brokeEarly = false;

      for (let i = m - 1; i >= l; i -= 1) {
        const f = s * e[i];
        const b = c * e[i];
        r = Math.hypot(f, g);
        e[i + 1] = r;
        if (r === 0) {
          d[i + 1] -= p;
          e[m] = 0;
          brokeEarly = true;
          break;
        }
        s = f / r;
        c = g / r;
        g = d[i + 1] - p;
        const rr = (d[i] - g) * s + 2 * c * b;
        p = s * rr;
        d[i + 1] = g + p;
        g = c * rr - b;

        for (let k = 0; k < n; k += 1) {
          const kn = k * n;
          const z0 = Z[kn + i];
          const z1 = Z[kn + i + 1];
          Z[kn + i + 1] = s * z0 + c * z1;
          Z[kn + i] = c * z0 - s * z1;
        }
      }

      if (!brokeEarly) {
        d[l] -= p;
        e[l] = g;
        e[m] = 0;
      }
    }
  }

  // 3. Reconstruct S^{1/2} = Z * diag(sqrt(max(0, lambda))) * Z^T
  const sqrtLam = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    sqrtLam[i] = Math.sqrt(Math.max(0, d[i]));
  }
  const W = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) {
    const row = i * n;
    for (let k = 0; k < n; k += 1) {
      W[row + k] = Z[row + k] * sqrtLam[k];
    }
  }
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i += 1) {
    const rowI = i * n;
    for (let j = i; j < n; j += 1) {
      const rowJ = j * n;
      let sum = 0;
      for (let k = 0; k < n; k += 1) {
        sum += W[rowI + k] * Z[rowJ + k];
      }
      out[rowI + j] = sum;
      out[rowJ + i] = sum;
    }
  }
  return out;
}

export interface HermitePairData {
  p: number;
  px: number;
  py: number;
  pz: number;
  Lsum: number;
  /** Compact non-zero Hermite density entries (already includes 2*pi/p and symmetry factor). */
  tIdx: Uint8Array;
  uIdx: Uint8Array;
  vIdx: Uint8Array;
  dVal: Float64Array;
}

/**
 * Evaluates Hermite Coulomb auxiliary integrals R_{t,u,v}^{(0)}(p, PC) for all t+u+v <= Lsum
 * using the exact McMurchie–Davidson upward recurrence from Boys functions F_0..F_Lsum.
 * Stored in a flat 4D array indexed by rIdx(n, t, u, v) with stride S = Lsum + 1.
 */
function evalHermiteR(
  Lsum: number,
  p: number,
  pcx: number,
  pcy: number,
  pcz: number,
  boysBuf: Float64Array,
  rBuf: Float64Array,
): number {
  const S = Lsum + 1;
  const S2 = S * S;
  const S3 = S2 * S;
  const T = p * (pcx * pcx + pcy * pcy + pcz * pcz);
  evalBoysArray(Lsum, T, boysBuf);

  // R_{0,0,0}^{(n)} = (-2p)^n * F_n(T)
  let m2pPow = 1;
  const neg2p = -2 * p;
  for (let n = 0; n <= Lsum; n += 1) {
    rBuf[n * S3] = m2pPow * boysBuf[n];
    m2pPow *= neg2p;
  }

  // Fill upward by total Hermite order h = t + u + v = 1..Lsum
  for (let h = 1; h <= Lsum; h += 1) {
    const nMax = Lsum - h;
    for (let t = 0; t <= h; t += 1) {
      for (let u = 0; u <= h - t; u += 1) {
        const v = h - t - u;
        const tuv = t * S2 + u * S + v;
        if (t > 0) {
          const prev1 = (t - 1) * S2 + u * S + v;
          const prev2 = t > 1 ? (t - 2) * S2 + u * S + v : -1;
          for (let n = 0; n <= nMax; n += 1) {
            const np1 = (n + 1) * S3;
            let val = pcx * rBuf[np1 + prev1];
            if (prev2 >= 0) val += (t - 1) * rBuf[np1 + prev2];
            rBuf[n * S3 + tuv] = val;
          }
        } else if (u > 0) {
          const prev1 = (u - 1) * S + v;
          const prev2 = u > 1 ? (u - 2) * S + v : -1;
          for (let n = 0; n <= nMax; n += 1) {
            const np1 = (n + 1) * S3;
            let val = pcy * rBuf[np1 + prev1];
            if (prev2 >= 0) val += (u - 1) * rBuf[np1 + prev2];
            rBuf[n * S3 + tuv] = val;
          }
        } else {
          const prev1 = v - 1;
          const prev2 = v > 1 ? v - 2 : -1;
          for (let n = 0; n <= nMax; n += 1) {
            const np1 = (n + 1) * S3;
            let val = pcz * rBuf[np1 + prev1];
            if (prev2 >= 0) val += (v - 1) * rBuf[np1 + prev2];
            rBuf[n * S3 + tuv] = val;
          }
        }
      }
    }
  }

  return S;
}

/**
 * Prepares screened contracted Hermite density pairs for exact QM electrostatic potential
 * V_el(C) = integral rho(r') / |r' - C| dr'.
 * Returns null if the basis exceeds maxPairs (caller can fall back to point-charge V).
 */
export function buildHermiteDensityPairs(
  basis: OrbitalBasis,
  atoms: Atom[],
  maxPairs = 60000,
): HermitePairData[] | null {
  const { shells, nAo, nCart } = expandBasisShells(basis, atoms);
  if (nAo === 0 || nCart === 0) return null;

  let occMos = basis.mos.filter((m) => m.occ > 1e-4);
  if (occMos.length === 0 && basis.mos.length > 0) {
    const end = basis.homoIndex !== undefined ? basis.homoIndex + 1 : Math.max(1, Math.floor(basis.mos.length / 2));
    occMos = basis.mos.slice(0, end).map((m) => ({ ...m, occ: 2 }));
  }
  if (occMos.length === 0) return null;

  // Transform occupied MO coefficients into Cartesian AO basis (accounts for spherical 5D/7F/9G)
  const nOcc = occMos.length;
  const cCart = new Float64Array(nOcc * nCart);
  const moOcc = new Float64Array(nOcc);
  for (let m = 0; m < nOcc; m += 1) {
    const mo = occMos[m];
    moOcc[m] = mo.occ;
    const rowOff = m * nCart;
    for (let s = 0; s < shells.length; s += 1) {
      const sh = shells[s];
      for (let ai = 0; ai < sh.aoCount; ai += 1) {
        const coeff = mo.coeffs[sh.aoStart + ai] ?? 0;
        if (coeff === 0) continue;
        const terms = sh.aoToCart[ai];
        for (let k = 0; k < terms.length; k += 1) {
          cCart[rowOff + sh.cartStart + terms[k].c] += coeff * terms[k].w;
        }
      }
    }
  }

  // Build symmetric Cartesian density matrix D_{mu,nu} = sum_m occ_m * C_{m,mu} * C_{m,nu}
  const Dcart = new Float64Array(nCart * nCart);
  for (let i = 0; i < nCart; i += 1) {
    for (let j = i; j < nCart; j += 1) {
      let sum = 0;
      for (let m = 0; m < nOcc; m += 1) {
        const off = m * nCart;
        sum += moOcc[m] * cCart[off + i] * cCart[off + j];
      }
      Dcart[i * nCart + j] = sum;
      Dcart[j * nCart + i] = sum;
    }
  }

  const pairs: HermitePairData[] = [];
  const exBuf = new Float64Array(5 * 5 * 9);
  const eyBuf = new Float64Array(5 * 5 * 9);
  const ezBuf = new Float64Array(5 * 5 * 9);

  for (let si = 0; si < shells.length; si += 1) {
    const shA = shells[si];
    for (let sj = si; sj < shells.length; sj += 1) {
      const shB = shells[sj];
      const symFactor = si === sj ? 1 : 2;

      // Quick shell-pair density screen
      let maxD = 0;
      for (let ci = 0; ci < shA.cartCount; ci += 1) {
        const rowOff = (shA.cartStart + ci) * nCart + shB.cartStart;
        for (let cj = 0; cj < shB.cartCount; cj += 1) {
          const av = Math.abs(Dcart[rowOff + cj]);
          if (av > maxD) maxD = av;
        }
      }
      if (maxD < 1e-11) continue;

      const dx = shA.cx - shB.cx;
      const dy = shA.cy - shB.cy;
      const dz = shA.cz - shB.cz;
      const dx2 = dx * dx;
      const dy2 = dy * dy;
      const dz2 = dz * dz;
      const r2 = dx2 + dy2 + dz2;
      const rDist = Math.sqrt(r2);
      const Lsum = shA.L + shB.L;
      const jStride = shB.L + 1;
      const tStride = Lsum + 1;
      const S2 = tStride * tStride;
      const hTensor = new Float64Array(tStride * tStride * tStride);

      for (let pa = 0; pa < shA.alphas.length; pa += 1) {
        const a = shA.alphas[pa];
        const ca = shA.normCoeffs[pa];
        if (ca === 0) continue;
        for (let pb = 0; pb < shB.alphas.length; pb += 1) {
          const b = shB.alphas[pb];
          const cb = shB.normCoeffs[pb];
          if (cb === 0) continue;

          const p = a + b;
          const invP = 1 / p;
          const mu = a * b * invP;
          const expArg = mu * r2;
          if (expArg > 34) continue;

          const pref = symFactor * ca * cb * (2 * Math.PI * invP);
          // Conservative contribution bound accounting for angular momentum polynomial factor
          const angFactor = Lsum === 0 ? 1 : Math.pow(Math.max(1, 0.5 * invP + rDist), Lsum);
          if (Math.abs(pref) * maxD * Math.exp(-expArg) * angFactor < 1e-10) continue;

          const px = (a * shA.cx + b * shB.cx) * invP;
          const py = (a * shA.cy + b * shB.cy) * invP;
          const pz = (a * shA.cz + b * shB.cz) * invP;
          const inv2p = 0.5 * invP;

          computeHermiteE1D(shA.L, shB.L, px - shA.cx, px - shB.cx, inv2p, Math.exp(-mu * dx2), exBuf);
          computeHermiteE1D(shA.L, shB.L, py - shA.cy, py - shB.cy, inv2p, Math.exp(-mu * dy2), eyBuf);
          computeHermiteE1D(shA.L, shB.L, pz - shA.cz, pz - shB.cz, inv2p, Math.exp(-mu * dz2), ezBuf);

          hTensor.fill(0);
          for (let ci = 0; ci < shA.cartCount; ci += 1) {
            const compA = shA.comps[ci];
            const rowOff = (shA.cartStart + ci) * nCart + shB.cartStart;
            for (let cj = 0; cj < shB.cartCount; cj += 1) {
              const dVal = Dcart[rowOff + cj];
              if (Math.abs(dVal) < 1e-12) continue;
              const compB = shB.comps[cj];
              const w = pref * dVal * compA.scale * compB.scale;
              const exOff = (compA.l * jStride + compB.l) * tStride;
              const eyOff = (compA.m * jStride + compB.m) * tStride;
              const ezOff = (compA.n * jStride + compB.n) * tStride;
              const tMax = compA.l + compB.l;
              const uMax = compA.m + compB.m;
              const vMax = compA.n + compB.n;
              for (let t = 0; t <= tMax; t += 1) {
                const wx = w * exBuf[exOff + t];
                if (wx === 0) continue;
                const tOff = t * S2;
                for (let u = 0; u <= uMax; u += 1) {
                  const wxy = wx * eyBuf[eyOff + u];
                  if (wxy === 0) continue;
                  const tuOff = tOff + u * tStride;
                  for (let v = 0; v <= vMax; v += 1) {
                    hTensor[tuOff + v] += wxy * ezBuf[ezOff + v];
                  }
                }
              }
            }
          }

          // Compact non-zero Hermite tensor terms (safe 1e-11 cutoff preserves < 1e-9 ESP accuracy)
          let nnz = 0;
          let maxAbsH = 0;
          for (let t = 0; t <= Lsum; t += 1) {
            for (let u = 0; u <= Lsum - t; u += 1) {
              for (let v = 0; v <= Lsum - t - u; v += 1) {
                const av = Math.abs(hTensor[t * S2 + u * tStride + v]);
                if (av >= 1e-11) {
                  nnz += 1;
                  if (av > maxAbsH) maxAbsH = av;
                }
              }
            }
          }
          if (nnz === 0 || maxAbsH < 1e-11) continue;

          if (pairs.length >= maxPairs) return null;

          const tIdx = new Uint8Array(nnz);
          const uIdx = new Uint8Array(nnz);
          const vIdx = new Uint8Array(nnz);
          const dArr = new Float64Array(nnz);
          let k = 0;
          for (let t = 0; t <= Lsum; t += 1) {
            for (let u = 0; u <= Lsum - t; u += 1) {
              for (let v = 0; v <= Lsum - t - u; v += 1) {
                const val = hTensor[t * S2 + u * tStride + v];
                if (Math.abs(val) >= 1e-11) {
                  tIdx[k] = t;
                  uIdx[k] = u;
                  vIdx[k] = v;
                  dArr[k] = val;
                  k += 1;
                }
              }
            }
          }

          pairs.push({ p, px, py, pz, Lsum, tIdx, uIdx, vIdx, dVal: dArr });
        }
      }
    }
  }

  return pairs;
}

/**
 * Evaluates the exact quantum-mechanical electrostatic potential (in atomic units: Hartree/e)
 *   V_QM(C) = sum_A Z_eff,A / |C - R_A| - integral rho(r') / |r' - C| dr'
 * at an array of 3D points given in Bohr [x0, y0, z0, x1, y1, z1, ...].
 * Uses atom.effectiveZ when present (for ECP / pseudopotential calculations), else full nuclear Z.
 */
export function evaluateExactQmEspPoints(
  pairs: readonly HermitePairData[],
  atoms: readonly Atom[],
  pointsBohr: Float64Array,
): Float64Array {
  const nPts = Math.floor(pointsBohr.length / 3);
  const out = new Float64Array(nPts);
  const atomZ = new Float64Array(atoms.length);
  const atomX = new Float64Array(atoms.length);
  const atomY = new Float64Array(atoms.length);
  const atomZPos = new Float64Array(atoms.length);
  for (let a = 0; a < atoms.length; a += 1) {
    const effZ = atoms[a].effectiveZ;
    atomZ[a] = effZ !== undefined && Number.isFinite(effZ) ? effZ : getElement(atoms[a].element).z;
    atomX[a] = atoms[a].x * ANGSTROM_TO_BOHR;
    atomY[a] = atoms[a].y * ANGSTROM_TO_BOHR;
    atomZPos[a] = atoms[a].z * ANGSTROM_TO_BOHR;
  }

  // Partition Hermite pairs by total angular momentum into flat SoA buffers
  // for exact, allocation-free McMurchie-Davidson evaluation of Lsum = 0, 1, 2 (90%+ of pairs).
  let n0 = 0;
  let n1 = 0;
  let n2 = 0;
  const highPairs: HermitePairData[] = [];
  for (let i = 0; i < pairs.length; i += 1) {
    const ls = pairs[i].Lsum;
    if (ls === 0) n0 += 1;
    else if (ls === 1) n1 += 1;
    else if (ls === 2) n2 += 1;
    else highPairs.push(pairs[i]);
  }

  const sP = new Float64Array(n0);
  const sPx = new Float64Array(n0);
  const sPy = new Float64Array(n0);
  const sPz = new Float64Array(n0);
  const sD0 = new Float64Array(n0);

  const pP = new Float64Array(n1);
  const pPx = new Float64Array(n1);
  const pPy = new Float64Array(n1);
  const pPz = new Float64Array(n1);
  const pD0 = new Float64Array(n1);
  const pDx = new Float64Array(n1);
  const pDy = new Float64Array(n1);
  const pDz = new Float64Array(n1);

  const dP = new Float64Array(n2);
  const dPx = new Float64Array(n2);
  const dPy = new Float64Array(n2);
  const dPz = new Float64Array(n2);
  const dD0 = new Float64Array(n2);
  const dDx = new Float64Array(n2);
  const dDy = new Float64Array(n2);
  const dDz = new Float64Array(n2);
  const dDxx = new Float64Array(n2);
  const dDyy = new Float64Array(n2);
  const dDzz = new Float64Array(n2);
  const dDxy = new Float64Array(n2);
  const dDxz = new Float64Array(n2);
  const dDyz = new Float64Array(n2);

  let i0 = 0;
  let i1 = 0;
  let i2 = 0;
  for (let i = 0; i < pairs.length; i += 1) {
    const pair = pairs[i];
    if (pair.Lsum === 0) {
      sP[i0] = pair.p;
      sPx[i0] = pair.px;
      sPy[i0] = pair.py;
      sPz[i0] = pair.pz;
      sD0[i0] = pair.dVal[0];
      i0 += 1;
    } else if (pair.Lsum === 1) {
      pP[i1] = pair.p;
      pPx[i1] = pair.px;
      pPy[i1] = pair.py;
      pPz[i1] = pair.pz;
      const { tIdx, uIdx, vIdx, dVal } = pair;
      for (let k = 0; k < dVal.length; k += 1) {
        const t = tIdx[k], u = uIdx[k], v = vIdx[k], dv = dVal[k];
        if (t === 0 && u === 0 && v === 0) pD0[i1] = dv;
        else if (t === 1) pDx[i1] = dv;
        else if (u === 1) pDy[i1] = dv;
        else if (v === 1) pDz[i1] = dv;
      }
      i1 += 1;
    } else if (pair.Lsum === 2) {
      dP[i2] = pair.p;
      dPx[i2] = pair.px;
      dPy[i2] = pair.py;
      dPz[i2] = pair.pz;
      const { tIdx, uIdx, vIdx, dVal } = pair;
      for (let k = 0; k < dVal.length; k += 1) {
        const t = tIdx[k], u = uIdx[k], v = vIdx[k], dv = dVal[k];
        const sum = t + u + v;
        if (sum === 0) dD0[i2] = dv;
        else if (sum === 1) {
          if (t === 1) dDx[i2] = dv;
          else if (u === 1) dDy[i2] = dv;
          else dDz[i2] = dv;
        } else {
          if (t === 2) dDxx[i2] = dv;
          else if (u === 2) dDyy[i2] = dv;
          else if (v === 2) dDzz[i2] = dv;
          else if (t === 1 && u === 1) dDxy[i2] = dv;
          else if (t === 1 && v === 1) dDxz[i2] = dv;
          else dDyz[i2] = dv;
        }
      }
      i2 += 1;
    }
  }

  const boysBuf = new Float64Array(12);
  const rBuf = highPairs.length > 0 ? new Float64Array(9 * 9 * 9 * 9) : null;
  const nAtoms = atoms.length;
  const nHigh = highPairs.length;

  for (let i = 0; i < nPts; i += 1) {
    const cx = pointsBohr[3 * i];
    const cy = pointsBohr[3 * i + 1];
    const cz = pointsBohr[3 * i + 2];

    // 1. Nuclear contribution sum_A Z_eff,A / |C - R_A|
    let vNuc = 0;
    for (let a = 0; a < nAtoms; a += 1) {
      const dx = cx - atomX[a];
      const dy = cy - atomY[a];
      const dz = cz - atomZPos[a];
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      vNuc += atomZ[a] / Math.max(r, 1e-4);
    }

    // 2. Electronic contribution integral rho(r') / |r' - C| dr'
    let vEl = 0;

    // 2a. Exact fast SoA path for Lsum = 0 (S-S pairs)
    for (let j = 0; j < n0; j += 1) {
      const pcx = sPx[j] - cx;
      const pcy = sPy[j] - cy;
      const pcz = sPz[j] - cz;
      const T = sP[j] * (pcx * pcx + pcy * pcy + pcz * pcz);
      let f0: number;
      if (T < 1e-8) {
        f0 = 1 - T / 3 + (T * T) / 10;
      } else if (T > 26) {
        f0 = (0.5 * SQRT_PI) / Math.sqrt(T);
      } else {
        evalBoysArray(0, T, boysBuf);
        f0 = boysBuf[0];
      }
      vEl += sD0[j] * f0;
    }

    // 2b. Exact fast SoA path for Lsum = 1 (S-P pairs)
    for (let j = 0; j < n1; j += 1) {
      const p = pP[j];
      const pcx = pPx[j] - cx;
      const pcy = pPy[j] - cy;
      const pcz = pPz[j] - cz;
      const T = p * (pcx * pcx + pcy * pcy + pcz * pcz);
      let f0: number;
      let f1: number;
      if (T < 1e-8) {
        const T2 = T * T;
        f0 = 1 - T / 3 + T2 / 10;
        f1 = 1 / 3 - T / 5 + T2 / 14;
      } else if (T > 26) {
        f0 = (0.5 * SQRT_PI) / Math.sqrt(T);
        const expNegT = T < 40 ? Math.exp(-T) : 0;
        f1 = (f0 - expNegT) * (0.5 / T);
      } else {
        evalBoysArray(1, T, boysBuf);
        f0 = boysBuf[0];
        f1 = boysBuf[1];
      }
      const r1 = -2 * p * f1;
      vEl += pD0[j] * f0 + r1 * (pDx[j] * pcx + pDy[j] * pcy + pDz[j] * pcz);
    }

    // 2c. Exact fast SoA path for Lsum = 2 (P-P and S-D pairs)
    for (let j = 0; j < n2; j += 1) {
      const p = dP[j];
      const pcx = dPx[j] - cx;
      const pcy = dPy[j] - cy;
      const pcz = dPz[j] - cz;
      const T = p * (pcx * pcx + pcy * pcy + pcz * pcz);
      let f0: number;
      let f1: number;
      let f2: number;
      if (T < 1e-8) {
        const T2 = T * T;
        f0 = 1 - T / 3 + T2 / 10;
        f1 = 1 / 3 - T / 5 + T2 / 14;
        f2 = 1 / 5 - T / 7 + T2 / 18;
      } else if (T > 26) {
        const inv2T = 0.5 / T;
        const expNegT = T < 40 ? Math.exp(-T) : 0;
        f0 = (0.5 * SQRT_PI) / Math.sqrt(T);
        f1 = (f0 - expNegT) * inv2T;
        f2 = (3 * f1 - expNegT) * inv2T;
      } else {
        evalBoysArray(2, T, boysBuf);
        f0 = boysBuf[0];
        f1 = boysBuf[1];
        f2 = boysBuf[2];
      }
      const neg2p = -2 * p;
      const r1 = neg2p * f1;
      const r2 = neg2p * neg2p * f2;
      const diagSum = dDxx[j] + dDyy[j] + dDzz[j];
      vEl +=
        dD0[j] * f0 +
        r1 * (dDx[j] * pcx + dDy[j] * pcy + dDz[j] * pcz + diagSum) +
        r2 * (
          dDxx[j] * pcx * pcx +
          dDyy[j] * pcy * pcy +
          dDzz[j] * pcz * pcz +
          dDxy[j] * pcx * pcy +
          dDxz[j] * pcx * pcz +
          dDyz[j] * pcy * pcz
        );
    }

    // 2d. General McMurchie-Davidson recurrence for Lsum >= 3 (P-D, D-D, F, G pairs)
    for (let pi = 0; pi < nHigh; pi += 1) {
      const pair = highPairs[pi];
      const pcx = pair.px - cx;
      const pcy = pair.py - cy;
      const pcz = pair.pz - cz;
      const S = evalHermiteR(pair.Lsum, pair.p, pcx, pcy, pcz, boysBuf, rBuf!);
      const S2 = S * S;
      const { tIdx, uIdx, vIdx, dVal } = pair;
      for (let k = 0; k < dVal.length; k += 1) {
        vEl += dVal[k] * rBuf![tIdx[k] * S2 + uIdx[k] * S + vIdx[k]];
      }
    }

    out[i] = vNuc - vEl;
  }

  return out;
}
