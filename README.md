<p align="center">
  <img src="build/icon.svg" alt="Eigenblick logo" width="84" />
</p>

<h1 align="center">Eigenblick</h1>

<p align="center">
  <strong>Quantum chemistry at a glance.</strong><br />
  A local-first 3D molecular visualizer, builder, and computational chemistry output analyzer built with React, TypeScript, Three.js, and Electron.
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.1.0-blue" />
  <img alt="License" src="https://img.shields.io/badge/offline--first-100%25%20local-brightgreen" />
  <img alt="Stack" src="https://img.shields.io/badge/stack-React%20%7C%20TypeScript%20%7C%20Three.js%20%7C%20Electron-informational" />
  <img alt="Languages" src="https://img.shields.io/badge/i18n-EN%20%2F%20ES-purple" />
</p>

---

## Screenshots

| 3D Molecular Orbitals & UV-Vis Spectrum (Light) | Dark Theme |
| :---: | :---: |
| ![Ethene pi orbital in light mode](docs/screenshots/orbital-cube.png) | ![Ethene pi orbital in dark mode](docs/screenshots/orbital-cube-dark.png) |

| Dihedral PES Scan & Interactive Trajectory | Log Analysis, Thermochemistry & SI Export |
| :---: | :---: |
| ![n-Butane dihedral scan with PES curve](docs/screenshots/butane-scan.png) | ![Log analysis and thermochemistry view](docs/screenshots/log-analysis.png) |

| Start Screen & Built-in Demos |
| :---: |
| ![Eigenblick welcome view](docs/screenshots/overview.png) |

---

## Key Features

### 3D Visualization & Rendering
- **10 rendering styles** (including `ball-and-stick`, `split-ball-stick`, `licorice`, `space-filling`, `wireframe`, and editorial presets) with perspective/orthographic camera, depth cueing, and studio shadows.
- **Volumetric orbitals & ESP maps**: render Gaussian `.cube` files (including multi-MO cubes), `.molden`, and `.fchk` files via Marching Tetrahedra isosurfaces running in a Web Worker, plus on-the-fly point-charge ESP mapped surfaces.
- **Publication export**: high-resolution PNG export (2×–4×) with optional transparent background, labels, and scale bar, clipboard copy, animated **GIF89a** export (turntable / vibration / trajectory), and `.xyz` export.

### Interactive 3D Builder & Geometry Editing
- Full **118-element periodic table** with bilingual (EN/ES) search and valence-aware **Auto-H** saturation.
- **Expanded 3D fragment library** (organic groups, rings, and coordination ligands) with bond rotation.
- **VSEPR-aware UFF relaxation** with support for frozen atoms, running off the main thread in a Web Worker.
- **Direct geometry tools**: measure and edit bond distances, angles, and dihedrals; invert enantiomers; align principal axes; displace along imaginary TS normal modes; detect **point group symmetry** (`C1`, `C2v`, `C2h`, `Td`, `D6h`, `D∞h`, `C∞v`, …); and perform **Kabsch 3D superposition / RMSD** overlays.
- **Multi-tab workspace** with undo/redo, right-click quick actions, and customizable keyboard shortcuts.

### Computational Chemistry Analysis
- **Multi-format parsers**: `.xyz`, `.mol` / `.sdf` (V2000), `.pdb`, `.cif`, Gaussian `.log` (`.out`), ORCA 5 & 6 `.out`, Gaussian `.cube`, `.molden`, and `.fchk`.
- **Log analysis view**: SCF/optimization convergence, termination diagnostics, **full thermochemistry** (`E(SCF)`, `ZPE`, `H`, `G`), HOMO–LUMO gaps, dipoles, Mulliken charges, GIAO NMR shielding tensors, vibrational modes / IR spectra, and TD-DFT UV-Vis transitions.
- **Boltzmann conformer comparator** and one-click **Supporting Information (SI)** export in Markdown and LaTeX.
- **Publication chart & table exporters**: customizable SVG/CSV spectrum & PES charts, plus Excel (`.xls` SpreadsheetML), LaTeX (`.tex`), and CSV tables.
- **Input builder**: generate Gaussian 16 (`.com`) and ORCA 5/6 (`.inp`) inputs with charge/multiplicity parity checks, TS/IRC/Scan presets, frozen atoms, and GenECP options.

### Privacy & Themes
- **100% local & offline-first**: zero telemetry and zero automatic network requests. An explicit **offline mode** (airplane toggle) gates optional lookups by name, CAS, SMILES, or InChI.
- **12 curated themes** (6 dark + 6 light) and full **English / Spanish** interface parity.

---

## Keyboard Shortcuts

All single-key shortcuts are customizable in the **Keyboard Shortcuts** modal (`?`):

| Group | Keys | Action |
| :--- | :--- | :--- |
| **Tools & 3D Editing** | `1` – `7` | Orbit (`1`), Select (`2`), Move (`3`), Add (`4`), Bond (`5`), Delete (`6`), Pan (`7`) |
| | `Del` | Delete selected atoms |
| **Navigation & Playback** | `F` | Fit molecule in view |
| | `O` | Toggle Perspective / Orthographic |
| | `Space` | Play / pause vibration or trajectory |
| | `[` / `]` | Toggle left / right sidebar |
| **Workspace** | `Ctrl+K` | Quick import (Name / CAS / SMILES / InChI) |
| | `Ctrl+V` | Paste XYZ / MOL / PDB from clipboard |
| | `Ctrl+Z` / `Ctrl+Y` | Undo / Redo geometry edit |
| | `?` | Open keyboard shortcuts guide |

---

## Getting Started

### Prerequisites
- Node.js 18+ (tested with Node 22)
- npm

### Run in development
```bash
npm install
npm run dev
```

### Run tests & build
```bash
npm test
npm run build
```

### Launch desktop app (Electron)
```bash
npm run desktop
```

### Package desktop installers
```bash
# Linux (AppImage + .deb)
npm run desktop:build:linux

# Windows (NSIS installer + portable)
npm run desktop:build:win
```

### Alternative launcher (Python + Chrome/Electron)
```bash
python3 main.py
python3 main.py --screenshot shots/now.png
```

---

## Built-in Examples & Demos
Eigenblick includes built-in interactive demos directly on the start screen:
- **TS SN2 & Modes**: transition state geometry, imaginary frequency mode, and IRC profile.
- **n-Butane Dihedral Scan**: 18-step relaxed torsional potential energy surface around C2–C3.
- **Ethene π Orbital (`.cube`)**: volumetric HOMO isosurface with TD-DFT UV-Vis spectrum.

Sample molecular files are also provided in `examples/`.

---

## Project Structure
```text
src/
  chemistry/    # Elements, UFF/VSEPR optimizer, geometry edits, symmetry/RMSD, thermochemistry, input builder
  parsers/      # XYZ, MOL/SDF, PDB, CIF, Gaussian, ORCA 5/6, Cube, Molden, FCHK
  renderer/     # Three.js MoleculeScene, visual presets, Marching Tetrahedra
  components/   # TopBar, sidebars, Viewport3D, BottomDrawer, LogAnalysisView, modals
  export/       # GIF89a encoder, publication SVG chart exporter, Excel/LaTeX/CSV table exporter
  workers/      # Web Worker for isosurface extraction and UFF relaxation
  themes.ts     # 6 dark + 6 light token-based themes
  i18n.ts       # Full EN / ES translations
  shortcuts.ts  # Customizable keyboard shortcut map
tests/          # Unit tests (41 passing)
docs/           # Release screenshots
```

---

## License
Personal / academic project. See repository settings for release details.
