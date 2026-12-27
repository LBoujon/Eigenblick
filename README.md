<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./build/icon.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./build/icon-light.svg" />
    <img src="./build/icon.svg" alt="Eigenblick logo" width="84" />
  </picture>
</p>

<h1 align="center">Eigenblick</h1>

<p align="center">
  <strong>Molecular visualization at a glance.</strong>
</p>

**Eigenblick** is an open source 3D molecular visualizer, builder, and computational chemistry analyzer that runs 100% locally in your browser or as a native desktop app on Linux and Windows.

<p align="center">
  <img src="docs/screenshots/sn2-dark.gif" alt="Eigenblick dark theme and dark canvas animating an SN2 transition state IRC reaction pathway with energy profile and vibrational modes" width="100%" />
</p>

| Interactive 3D Builder & Fragment Library | 3D Molecular Orbitals & TD-DFT UV-Vis |
| :---: | :---: |
| <img src="docs/screenshots/builder.png" alt="Building benzoic acid in 3D with the periodic table, quick fragments, Auto-H, and UFF relaxation on a spacious canvas" width="100%" /> | <img src="docs/screenshots/orbital-cube.png" alt="Volumetric pi molecular orbital isosurface from a cube file with TD-DFT UV-Vis spectrum" width="100%" /> |

| Dihedral PES Scan & Interactive Trajectory | Log Analysis, Thermochemistry & SI Export |
| :---: | :---: |
| <img src="docs/screenshots/butane-scan.png" alt="n-Butane dihedral potential energy surface scan with interactive trajectory steps" width="100%" /> | <img src="docs/screenshots/log-analysis.png" alt="Gaussian and ORCA log analysis view with thermochemistry, Boltzmann comparator, and Supporting Information export" width="100%" /> |

---

## Overview

**Eigenblick** is an open source 3D molecular builder, visualizer, and computational chemistry log analyzer designed around an intuitive, modern interface.

It lets you build structures from scratch or import them directly from common chemical formats, inspect quantum chemistry outputs alongside their 3D geometries, and export publication-ready assets—including vector graphics, animated GIFs, and log-derived charts and tables in multiple formats. With flexible rendering presets, customizable shortcuts, themes, and export layouts, the workspace adapts cleanly to different research and presentation workflows.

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
