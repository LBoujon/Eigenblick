<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./build/icon.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./build/icon-light.svg" />
    <img src="./build/icon.svg" alt="Eigenblick logo" width="84" />
  </picture>
</p>

<h1 align="center">Eigenblick</h1>

<p align="center">
  <strong>Molecular visualization at a glance.</strong><br />
  <a href="https://lboujon.github.io/eigenblick/">Open Web App</a> · <a href="https://github.com/LBoujon/eigenblick/releases">Releases</a>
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

Eigenblick is an open-source 3D molecular builder and viewer. It also reads computational chemistry log files, so your structures and results can live in the same place.

You can start a molecule from scratch, building it directly in the workspace. If you already have one, you can open it from common chemical file formats such as XYZ or PDB, among others. From any geometry you create or import, you can also generate Gaussian 16 (`.com`) and ORCA 5/6 (`.inp`) input files directly.

When you load the output of a computational chemistry calculation, you can look through the results with the 3D geometry right there beside them. This makes it easier to connect the numbers with the molecule they describe.

Once you're ready to show your work, you can export vector graphics for a paper or an animated GIF for a talk. Data from your logs can also be turned into charts and tables, in several formats.

Shortcuts and presets are highly customizable, so you can shape Eigenblick around your own style. You can also adjust themes and export layouts.

---

## Features

### Visualization

Eigenblick offers ten rendering styles, from classic ball-and-stick and space-filling to presets designed for figures. You can adjust the perspective, depth and shadows until the molecule looks the way you want.

It can also display orbitals and electrostatic potential maps from cube, Molden and fchk files. Finished images can be saved as high-resolution PNGs, with a transparent background if needed, and molecular motion can be exported as an animated GIF.

### Building and editing

You can build a molecule using the full periodic table and a library of common fragments and ligands, with hydrogens added automatically. If you already have XYZ coordinates copied, just paste them onto the canvas and the molecule appears.

A quick geometry cleanup helps turn a rough sketch into a sensible structure. From there, you can measure and change distances and angles, check the symmetry, or overlay two structures to see how they differ. You can also work on several molecules in separate tabs.

### Computational chemistry

Open a Gaussian or ORCA output to check whether the calculation converged and explore its energies, orbitals, vibrations and predicted spectra. You can also compare conformers.

The charts and tables generated from your logs can be customized and exported in the format you need. Charts can be saved as SVG or CSV, and tables as Excel, LaTeX or CSV. Supporting Information can be exported in Markdown or LaTeX.

When it's time to run the next calculation, Eigenblick can prepare Gaussian 16 or ORCA 5/6 input files for you.

### Customization

You can set up your own keyboard shortcuts and choose from a range of light and dark themes. Rendering presets and export layouts can also be adjusted to suit the way you work. The interface is available in English and Spanish.

### Privacy

Eigenblick collects no telemetry and makes no automatic network requests. The only online feature is optional molecule lookup in PubChem, for example by name or SMILES. If you want to be sure nothing leaves your computer, turn on offline mode and work 100% offline.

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

### Web (no installation)
Open **[https://lboujon.github.io/eigenblick/](https://lboujon.github.io/eigenblick/)** in any modern browser. Everything runs locally in your browser.

### Linux (native desktop app)
Download the `.AppImage` or `.deb` package from [**Releases**](https://github.com/LBoujon/eigenblick/releases), or install from source (requires **Node.js >= 18** and `npm`):

```bash
git clone https://github.com/LBoujon/eigenblick.git
cd eigenblick
./install-linux.sh
```

This builds Eigenblick, installs the `eigenblick` terminal command, and adds a desktop launcher with icon to your applications menu.

### Windows (`.exe` installer or portable)
**Option A — Prebuilt `.exe` (recommended):**
1. Go to [**Releases**](https://github.com/LBoujon/eigenblick/releases).
2. Download **`Eigenblick Setup x.x.x.exe`** (standard installer with Start Menu and Desktop shortcuts) or the **portable `.exe`**.
3. Run the installer and open **Eigenblick**.

**Option B — Build locally from source (PowerShell):**
```powershell
git clone https://github.com/LBoujon/eigenblick.git
cd eigenblick
npm install
npm run desktop:build:win
```
The generated `.exe` files will appear inside the `release/` folder.

### Development & Tests
```bash
npm install
npm run dev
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
