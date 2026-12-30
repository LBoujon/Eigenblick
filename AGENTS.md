# AGENTS.md — Eigenblick

## Identidad y filosofía
- **Nombre**: **Eigenblick** (*"Molecular visualization at a glance"* / *"Visualización molecular de un vistazo"*).
- **Stack**: React 18 + TypeScript estricto + Vite 6 + Three.js + Electron (`electron/main.cjs`).
- **Privacidad**: 100% local / offline-first, cero telemetría, cero peticiones de red automáticas.
- **Idioma**: Responde siempre de forma concisa en **español**. Mantén **paridad completa ES/EN** en `src/i18n.ts`.
- **Restricciones**: No hagas `git push` sin permiso. No toques `/home/lucas/drawchem`, `/home/lucas/agy/vizio` ni `/home/lucas/agy/csp_mineria`. Puedes leer `/home/lucas/agy/drawchem` (Radicraft) como referencia de diseño/lógica.

## Arquitectura modular (mantener `App.tsx` ligero)
- `src/chemistry/`: `elements.ts` (118 elementos + búsqueda ES/EN + fórmulas + geometría), `units.ts`, `uffOptimizer.ts` (UFF con `frozenIndices` + `addAutoHydrogens`), `geometryEdit.ts` (`setBondDistance`/`Angle`/`Dihedral`, `formatXyz`, `formatZMatrix`), `fragments.ts`, `compChemBuilder.ts` (inputs Gaussian 16 `.com` / ORCA 5-6 `.inp`).
- `src/parsers/`: `xyzParser.ts`, `gaussianParser.ts`, `orcaParser.ts` (ORCA 5 y 6), `cubeParser.ts` (incl. multi-MO).
- `src/renderer/`: `MoleculeScene.ts` (Three.js, 10 estilos incl. `split-ball-stick`, selección rectangular, mover selección, Freeze halos, PNG 4K y GIF), `presets.ts` (7 presets editoriales + 5 fondos + 10 estilos), `marchingCubes.ts`.
- `src/components/`: `TopBar.tsx`, `LeftToolsSidebar.tsx`, `RightInfoSidebar.tsx`, `Viewport3D.tsx`, `BottomDrawer.tsx` (PES / IR / UV-Vis con SVG inline), `LogAnalysisView.tsx`, `SettingsModal.tsx`, `CompChemModal.tsx`.
- `src/export/gifEncoder.ts`: codificador GIF89a puro en TS.
- `src/themes.ts`: los 5 temas oscuros + 5 claros de Radicraft con 5 tokens (`accent`, `side`, `soft`, `ink`, `line`). **Nunca hardcodear azules/índigos**: usar siempre `var(--accent)` y `var(--accent-soft)`.

## Comandos clave
- `npm test` — ejecuta tests unitarios (`tests/parsers.test.ts`, actualmente 21/21).
- `npm run build` — `tsc -b && vite build` (debe compilar con 0 errores).
- `npm run desktop` — abre la app Electron nativa.
- `python3 main.py --screenshot shots/now.png` — captura visual real de `dist/`.

## Estado y próximos pasos en la hoja de ruta
1. ~~Parsers `.mol`/`.sdf`/`.pdb`/`.cif` y convergencia detallada en `LogAnalysisView.tsx`~~ (hecho; pendiente opcional: enlaces explícitos V2000/V3000 y `CONECT`, celda/supercelda `.cif`).
2. ~~Web Worker para `extractIsosurfaceMesh` y `optimizeGeometryUff`~~ (hecho en `src/workers/computeWorker.ts` y `computeClient.ts`).
3. Utilidades tipo Molden: parser `.molden`/`.fchk`, evaluación de MOs y mapa ESP on-the-fly.
4. Utilidades tipo TheoDORE: análisis TD-DFT por fragmentos Donor/Acceptor (`LE` vs `CT`, matriz Ω).
