<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./build/icon.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./build/icon-light.svg" />
    <img src="./build/icon.svg" alt="Eigenblick logo" width="128" />
  </picture>
</p>

<h1 align="center">Eigenblick</h1>

<p align="center">
  <strong>Molecular visualization at a glance.</strong><br />
  <a href="https://lboujon.github.io/Eigenblick/">Open Web App</a> · <a href="https://github.com/LBoujon/Eigenblick/releases">Releases</a>
</p>

**Eigenblick** is an open source 3D molecular visualizer, builder, and computational chemistry analyzer that runs 100% locally in your browser or as a native desktop app on Linux and Windows.

<p align="center">
  <img src="docs/screenshots/sn2-dark.gif" alt="Eigenblick dark theme and dark canvas animating an SN2 transition state IRC reaction pathway with energy profile and vibrational modes" width="100%" />
</p>

| Interactive 3D Builder & Render Styles | 3D Molecular Orbitals & TD-DFT UV-Vis |
| :---: | :---: |
| <img src="docs/screenshots/builder.png" alt="Caffeine rendered in Eigenblick's Matte Studio style on a Lavender Blue canvas with a spacious 3D workspace" width="100%" /> | <img src="docs/screenshots/orbital-cube.png" alt="Volumetric pi molecular orbital isosurface from a cube file with TD-DFT UV-Vis spectrum" width="100%" /> |

| Dihedral PES Scan & Interactive Trajectory | Log Analysis, Thermochemistry & SI Export |
| :---: | :---: |
| <img src="docs/screenshots/butane-scan.png" alt="n-Butane dihedral potential energy surface scan with interactive trajectory steps" width="100%" /> | <img src="docs/screenshots/log-analysis.png" alt="Gaussian and ORCA log analysis view with thermochemistry, Boltzmann comparator, and Supporting Information export" width="100%" /> |

| ELF Synaptic Basins (*p*-Nitroaniline · Glass) | LUMO Orbital (9,10-Diboraanthracene · Ceramic) |
| :---: | :---: |
| <img src="docs/screenshots/elf-pna.png" alt="Electron Localization Function (ELF) core, lone-pair, and bond basins of p-nitroaniline (72.0 e-) rendered in Glass style on a Mid Slate canvas in Eigenblick Indigo dark theme" width="100%" /> | <img src="docs/screenshots/lumo-ab9b10.png" alt="LUMO molecular orbital isosurface of 9,10-diboraanthracene (OpenMolcas cc-pVDZ, D2h) rendered in Ceramic style on a Mid Slate canvas with Visual Adjustments open" width="100%" /> |

---

## Overview

Eigenblick is an open-source 3D molecular builder and viewer. It also reads computational chemistry log files, so your structures and results can live in the same place.

You can start a molecule from scratch, building it directly in the workspace. If you already have one, you can open it from common chemical file formats such as XYZ, MOL/SDF, PDB, or CIF, or import it by name, CAS, SMILES, or InChI. From any geometry you create or import, you can also generate Gaussian 16 (`.com`) and ORCA 5/6 (`.inp`) input files directly.

When you load the output of a computational chemistry calculation, you can look through the results with the 3D geometry right there beside them. This makes it easier to connect the numbers with the molecule they describe.

Once you're ready to show your work, you can export high-resolution images for a paper or an animated GIF for a talk. Data from your logs can also be turned into charts and tables, in several formats.

Shortcuts and presets are highly customizable, so you can shape Eigenblick around your own style. You can also adjust themes and export layouts.

---

## Features

### Visualization

Eigenblick offers ten rendering styles, from classic ball-and-stick and space-filling to presets designed for figures. You can adjust the perspective, depth and shadows until the molecule looks the way you want.

It can display molecular orbitals, electrostatic potential (ESP) maps, and **Electron Localization Function (ELF)** basins (core, lone pair and bond) from cube, Molden and fchk files. Finished images can be saved as high-resolution PNGs (up to 4× scale, with an optional transparent background) that embed the editable scene and camera pose so you can drop them back in later, and molecular motion can be exported as an animated GIF.

### Building and editing

You can build a molecule using the full 118-element periodic table and a library of common fragments, rings and ligands, with hydrogens added automatically. If you already have XYZ coordinates copied, just paste them onto the canvas and the molecule appears.

A background **UFF geometry optimizer** helps turn a rough sketch into a sensible structure, with support for frozen atoms. From there, you can measure and edit distances, angles and dihedrals, invert enantiomers, check 3D stereochemistry (CIP *R*/*S*, *E*/*Z*) and point-group symmetry, or overlay two structures to compare RMSD and isomer relationships. You can also work on several molecules in separate tabs or send a geometry directly to [**Radicraft**](https://lboujon.github.io/Radicraft/) for 2D publication figures.

### Computational chemistry

Open a Gaussian (`.log`, `.fchk`) or ORCA 5/6 (`.out`) output to check whether the calculation converged and explore its energies, orbitals, vibrations, IR, GIAO NMR and TD-DFT UV-Vis spectra. You can compare conformers by Boltzmann weight, build multi-pathway reaction energy profiles, and run **TheoDORE-style** fragment charge-transfer (Ω matrix) analysis on excited states.

The charts and tables generated from your logs can be customized and exported in the format you need. Charts can be saved as SVG, PNG or CSV, and tables as Excel, LaTeX or CSV. Supporting Information can be exported in Markdown or LaTeX.

When it's time to run the next calculation, Eigenblick can prepare Gaussian 16 or ORCA 5/6 input files for you. Built-in demos are included for an SN2 transition state IRC, *n*-butane dihedral scan, ethene π orbital (`.cube`), H₂O ELF basins, and *p*-nitroaniline TheoDORE-style analysis.

### Customization

You can set up your own keyboard shortcuts and choose from a range of light and dark themes. Rendering presets and export layouts can also be adjusted—and saved as your own custom presets—to suit the way you work. The interface is available in English and Spanish.

### Privacy

Eigenblick collects no telemetry and makes no automatic network requests. The only online feature is optional molecule lookup in PubChem, for example by name, CAS, or SMILES. If you want to be sure nothing leaves your computer, turn on offline mode and work 100% offline.

---

## Installation

### Web (no installation)
Open **[https://lboujon.github.io/Eigenblick/](https://lboujon.github.io/Eigenblick/)** in any modern browser. Everything runs locally in your browser.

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

---

## Citing Eigenblick

If you use Eigenblick in a paper, thesis, or teaching material, you can cite it using the [`CITATION.cff`](./CITATION.cff) file in this repository (via GitHub's *"Cite this repository"* button).

## License

Released under the **MIT License** — see [`LICENSE`](./LICENSE) for details.
