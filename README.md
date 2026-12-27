<p align="center">
  <img src="build/icon.svg" alt="Eigenblick logo" width="84" />
</p>

<h1 align="center">Eigenblick</h1>

<p align="center">
  <strong>Molecular visualization at a glance.</strong>
</p>

**Eigenblick** is a 3D molecular visualizer, builder, and computational chemistry analyzer that runs 100% locally in your browser or as a native desktop app on Linux and Windows. No accounts, no telemetry, no cloud lock-in.

<p align="center">
  <img src="docs/screenshots/sn2-dark.gif" alt="Eigenblick dark theme and dark canvas animating an SN2 transition state IRC reaction pathway with energy profile and vibrational modes" width="100%" />
</p>

| 3D Molecular Orbitals & TD-DFT UV-Vis | Dihedral PES Scan & Interactive Trajectory |
| :---: | :---: |
| <img src="docs/screenshots/orbital-cube.png" alt="Volumetric pi molecular orbital isosurface from a cube file with TD-DFT UV-Vis spectrum" width="100%" /> | <img src="docs/screenshots/butane-scan.png" alt="n-Butane dihedral potential energy surface scan with interactive trajectory steps" width="100%" /> |

| Log Analysis, Thermochemistry & SI Export | Clean Start Screen & Built-in Demos |
| :---: | :---: |
| <img src="docs/screenshots/log-analysis.png" alt="Gaussian and ORCA log analysis view with thermochemistry, Boltzmann comparator, and Supporting Information export" width="100%" /> | <img src="docs/screenshots/overview.png" alt="Eigenblick welcome screen with built-in interactive demos" width="100%" /> |

---

## Why Eigenblick?

Most 3D molecular viewers either feel stuck in the 1990s, split building and output analysis across several tools, or require heavy desktop suites just to inspect a calculation and make a clean figure.

Eigenblick is lightweight, offline-first, and built for everyday computational chemistry. The workspace stays uncluttered, with 12 curated light and dark themes and full English/Spanish support, so you can build structures, prepare Gaussian or ORCA inputs, inspect `.log`/`.out` results, and export publication-ready figures, tables, and animations in one place.

---

## What you can do with it

### Publication-ready 3D rendering and volumetric orbitals
Inspect molecules in 10 rendering styles (including `paper-ink`, `glossy`, `matte-studio`, `split-ball-stick`, `ceramic`, `licorice`, and `space-filling`) with perspective or orthographic cameras, depth cueing, and studio shadows. Load Gaussian `.cube` (including multi-MO cubes), `.molden`, and `.fchk` files to render molecular orbitals and on-the-fly ESP mapped surfaces via Marching Tetrahedra in a background Web Worker.

### Interactive 3D builder, fragments, and UFF relaxation
Build molecules directly in 3D with a full 118-element periodic table, valence-aware Auto-H saturation, and an expanded 3D fragment library (organic groups, rings, and coordination ligands). Relax geometries off the main thread with a VSEPR-aware UFF optimizer that respects frozen atoms, or edit bond distances, angles, and dihedrals directly.

### Computational output analysis (Gaussian & ORCA)
Drop `.log`, `.out`, `.xyz`, `.mol`/`.sdf`, `.pdb`, or `.cif` files onto the canvas. Eigenblick parses Gaussian and ORCA 5/6 outputs to show optimization convergence, termination diagnostics, full thermochemistry (`E(SCF)`, `ZPE`, `H`, `G`), HOMO–LUMO gaps, dipoles, Mulliken charges, GIAO NMR shielding tensors, vibrational modes, IR spectra, and TD-DFT UV-Vis transitions.

### Symmetry, 3D superposition, and transition-state tools
Detect molecular point groups (`C2v`, `C2h`, `D3h`, `D6h`, `Td`, `D∞h`, `C∞v`, …), run Kabsch 3D superposition with RMSD overlays, invert enantiomers, align principal axes, and displace structures along imaginary vibrational modes to troubleshoot transition states.

### From 3D geometry to Gaussian 16 and ORCA 5/6 inputs
Generate ready-to-run Gaussian 16 (`.com`) and ORCA 5/6 (`.inp`) input files straight from your 3D structure, with automatic electron parity checks, TS/IRC/Scan presets, frozen atom blocks, solvation, dispersion, and GenECP options.

### Figures, animations, tables, and Supporting Information
Export 2×–4× PNGs (with optional transparency, labels, and scale bar), copy directly to clipboard, or record looping **GIF89a** animations of turntables, vibrations, and IRC trajectories. Export customizable SVG/CSV spectra and PES plots, Excel (`.xls`), LaTeX (`.tex`), and CSV tables, Boltzmann conformer comparisons, and one-click Supporting Information (Markdown or LaTeX).

---

## Keyboard Shortcuts

Single-key shortcuts can be customized in the **Keyboard Shortcuts** modal (`?`):

| Group | Keys | Action |
| :--- | :--- | :--- |
| **Tools & 3D Editing** | `1` – `7` | Orbit (`1`), Select (`2`), Move (`3`), Add (`4`), Bond (`5`), Delete (`6`), Pan (`7`) |
| | `Del` | Delete selected atoms |
| **Navigation & Playback** | `F` / `O` | Fit molecule in view / Toggle Perspective & Orthographic |
| | `Space` | Play or pause vibration / trajectory |
| | `[` / `]` | Toggle left / right sidebar |
| **Workspace** | `Ctrl+K` / `Ctrl+V` | Quick import (Name, CAS, SMILES, InChI) / Paste XYZ, MOL, PDB |
| | `Ctrl+Z` / `Ctrl+Y` | Undo / Redo geometry edit |
| | `?` | Open keyboard shortcuts guide |

---

## Installation

### Run from source (requires Node.js >= 18)
```bash
git clone https://github.com/LBoujon/eigenblick.git
cd eigenblick
npm install
npm run dev
```

### Desktop app (Electron)
```bash
npm run desktop
```

### Build installers
```bash
# Linux (AppImage + .deb)
npm run desktop:build:linux

# Windows (NSIS installer + portable)
npm run desktop:build:win
```

### Run tests & production build
```bash
npm test
npm run build
```

---

## Privacy

Eigenblick is **100% local and offline-first**, with zero telemetry and zero automatic network requests. An explicit offline mode toggle (airplane icon in the top bar) gates optional lookups when importing molecules by name, CAS, SMILES, or InChI.
