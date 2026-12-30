# Changelog

All notable changes to **Eigenblick** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.0] - 2026-12-30

### Added
- **ESP & ELF surface rendering upgrades**: smoother isosurface mesh generation (`marchingCubes.ts`), improved `MoleculeScene` rendering, and worker compute client updates.
- **Custom output presets**: new `OutputPresetsGrid` and `customOutputPresets` manager for saving, applying, and deleting user-defined figure/style presets.
- **CompChem input builder parity**: `localStorage` preference persistence (engine, method, basis, CPUs, RAM) and interactive per-fragment charge/multiplicity editor for Counterpoise BSSE.
- **Quick Reference help dialog**: Radicraft-style 2×2 cheatsheet & editable shortcuts modal with mouse, analysis, and pro workflow tips.
- **Minimal PWA manifest**: added `public/manifest.webmanifest` and local icons so web installation works offline without external assets.

## [1.1.2] - 2026-12-30

### Fixed
- Made the `test` npm script cross-platform (`esbuild` instead of `./node_modules/.bin/esbuild`) so Windows CI builds and attaches the NSIS setup `.exe` and portable `.exe`.

## [1.1.1] - 2026-12-30

### Added
- Exact GTO electrostatic potential (ESP) integrals, FCHK 15G reordering, and TheoDORE TD-DFT/Löwdin bridge.

### Fixed
- Fixed case-sensitive GitHub Pages URL (`Eigenblick`) in documentation.
- Updated README screenshots, GIF, and feature descriptions.

### Packaging
- Desktop release workflow builds and attaches Linux (`.AppImage`, `.deb`) and Windows (NSIS setup `.exe` and portable `.exe`) binaries.

## [1.0.0] - 2026-12-28

First stable release of **Eigenblick** — local-first 3D molecular visualizer, builder, and computational chemistry analyzer for the web and native desktop (Linux & Windows).

### Added
- **3D Visualization & Volumetric Surfaces**:
  - Ten rendering styles (Paper & Ink, Matte Studio, Glossy, Split Classic, Ceramic, Metallic, Glass, Licorice, Wireframe, Space-filling) and eight document presets.
  - Volumetric molecular orbitals and electrostatic potential (ESP) maps from `.cube` (including multi-MO), `.molden`, and Gaussian `.fchk` files via Marching Tetrahedra in a background Web Worker.
  - High-resolution PNG export (up to 4K, optional transparent background) and pure TypeScript animated GIF89a export (360° rotation, vibrational modes, trajectories/scans).
- **3D Molecular Builder & Geometry Editing**:
  - Full 118-element periodic table with EN/ES search, valence-aware atom/bond editing, automatic hydrogen saturation, and an expanded 3D fragment and ring library (18 neutral ring blocks, ligands, and custom fragments).
  - Upgraded **FIRE UFF** force-field optimizer (Web Worker) with frozen atom halos, sp²/sp planarity/linearity handling, and ring puckering preservation.
  - Exact bond distance, angle, and dihedral editing, fragment rotation around bonds, enantiomer inversion, principal-axes alignment, TS mode displacement, point-group symmetry detection, and Kabsch RMSD overlay.
  - Offline 3D stereochemistry analysis (CIP *R*/*S*, *E*/*Z*) and molecular pair classification (enantiomers, diastereomers, conformers, constitutional isomers).
  - Multi-tab workspace with project persistence and optional PubChem import by name, CAS, SMILES, or InChI (with strict offline privacy mode).
- **Computational Chemistry Analysis & Export**:
  - Local parsers for Gaussian (`.log`, `.fchk`), ORCA 5 & 6 (`.out`), `.xyz` trajectories, `.cube`, `.molden`, `.mol`/`.sdf`, `.pdb`, and `.cif`.
  - Interactive PES scans, IR, UV-Vis (TD-DFT), GIAO NMR, MO energy diagrams, optimization convergence tracking, thermochemistry & Boltzmann conformer comparator, and multi-pathway reaction energy profile builder.
  - Publication-ready SVG/PNG chart export, Excel (`.xls`), LaTeX (`.tex`), and CSV table export, Supporting Information formatter (Markdown/LaTeX), and Gaussian 16 (`.com`) / ORCA 5–6 (`.inp`) input generator.
- **Customization & Localization**:
  - Customizable keyboard shortcuts (including `W` to toggle the bottom properties/chart drawer).
  - Light and dark theme presets (including Obsidian OLED) and full English / Spanish UI parity.
- **Verification**:
  - Expanded unit test suite to 51 passing tests, adding coverage for ES/EN i18n parity, unit conversions, CSV/filename export utilities, preset/theme integrity, and parser format auto-detection.

### Fixed
- Corrected SN2 Walden inversion direction in the built-in transition state demo.
- Cleaned up `install-linux.sh` output with `--no-audit --no-fund`.

## [0.1.1] - 2026-12-28

### Added
- GitHub Pages deployment and Linux (`.AppImage`, `.deb`) / Windows (`.exe`) desktop release workflows.
- Rewritten README with light/dark branding and screenshots.

### Fixed
- Removed invalid `linux.desktopName` field for `electron-builder` 26.

## [0.1.0] - 2026-12-28

### Added
- Initial public preview of Eigenblick.
