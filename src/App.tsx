import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import {
  computeFormula,
  getElement,
  inferBonds,
  measureAngle,
  measureDihedral,
  measureDistance,
} from './chemistry/elements';
import {
  attachFragmentWithValence,
  createCustomFragmentFromAtoms,
  loadCustomFragments,
  placeFragmentAtPositionWithBonds,
  resolveFragmentTemplate,
  saveCustomFragments,
  type CustomFragmentTemplate,
} from './chemistry/fragments';
import {
  alignPrincipalAxes,
  displaceAlongMode,
  formatMolV2000,
  formatXyz,
  invertEnantiomer,
  rotateFragmentAroundBond,
  setBondAngle,
  setBondDistance,
  setDihedralAngle,
} from './chemistry/geometryEdit';
import { classifyMolecularPair } from './chemistry/stereochemistry';
import { computeKabschOverlay } from './chemistry/symmetryAndRmsd';
import {
  appendAtomsWithOffset,
  parseClipboardStructure,
  type ImportedMoleculeResult,
} from './chemistry/moleculeImport';
import {
  addAutoHydrogensWithBonds,
  analyzeValenceWarnings,
  applyBondWithValence,
  attachAtomWithValence,
  placeAtomWithValence,
  removeAtomsKeepingBonds,
} from './chemistry/uffOptimizer';
import {
  runElfInWorker,
  runEspExactInWorker,
  runMoInWorker,
  runUffInWorker,
} from './workers/computeClient';
import {
  classifyElfBasinCube,
  evaluateEspGrid,
  evaluateEspMappedGrid,
  formatMoTag,
  summarizeExternalElfBasinCube,
} from './chemistry/moEvaluator';
import { formatCubeFile, parseCubeVolume } from './parsers/cubeParser';
import { BottomDrawer } from './components/BottomDrawer';
import { ChartExportModal } from './components/ChartExportModal';
import { CompChemModal } from './components/CompChemModal';
import { ImportMoleculeModal, type ImportInsertMode } from './components/ImportMoleculeModal';
import { DEFAULT_PINNED_ELEMENTS, LeftToolsSidebar } from './components/LeftToolsSidebar';
import { LogAnalysisView } from './components/LogAnalysisView';
import { RightInfoSidebar } from './components/RightInfoSidebar';
import { SessionTabBar } from './components/SessionTabBar';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TableExportModal } from './components/TableExportModal';
import { TopBar } from './components/TopBar';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import { DEMOS, type DemoEntry } from './demos';
import type { ChartExportContext } from './export/chartSvg';
import { dataUrlToPngBlobWithMeta, extractPngProjectBytes } from './export/eigenblickMeta';
import type { TableExportSpec } from './export/tableExport';
import { t } from './i18n';
import { parseQuantumFile } from './parsers';
import {
  DEFAULT_SHORTCUTS,
  formatShortcutKey,
  matchShortcutAction,
  normalizeKeyEvent,
  rebindShortcut,
  sanitizeShortcutMap,
  type ShortcutAction,
  type ShortcutMap,
} from './shortcuts';
import {
  docFromDataset,
  loadPersistedProjects,
  PROJECTS_KEY,
  serializeProjectDoc,
  type ProjectDoc,
  type ProjectMeta,
} from './projects';
import {
  loadCustomOutputPresets,
  saveCustomOutputPresets,
  snapshotRenderSettings,
  type CustomOutputPreset,
} from './renderer/customOutputPresets';
import { CANVAS_BGS, OUTPUT_PRESETS, RENDER_PRESETS } from './renderer/presets';
import {
  getResolvedPalette,
  resolveEffectiveTheme,
  type CustomThemes,
} from './themes';
import type {
  Atom,
  Bond,
  BondToolKind,
  CameraProjection,
  CanvasBgId,
  ChemDataset,
  DrawerTab,
  EnergyUnit,
  EspDisplayMode,
  ExportOptions,
  GifExportMode,
  Lang,
  Measurement,
  OutputPresetId,
  RenderPresetId,
  RenderSettings,
  ThemeMode,
  ToolMode,
  Vec3,
} from './types';

const PREFS_KEY = 'eigenblick:prefs:v3';

const INITIAL_SETTINGS: RenderSettings = {
  preset: 'glossy-ball-stick',
  outputPreset: 'standard',
  canvasBgId: 'white',
  atomScale: RENDER_PRESETS['glossy-ball-stick'].defaultAtomScale,
  bondScale: RENDER_PRESETS['glossy-ball-stick'].defaultBondScale,
  outlineWidth: RENDER_PRESETS['glossy-ball-stick'].defaultOutlineWidth,
  ambientIntensity: 0.62,
  lightIntensity: 1.08,
  showLabels: false,
  labelMode: 'symbol-index',
  colorByCharge: false,
  showHBonds: true,
  showDipole: false,
  showIso: true,
  isoValue: 0.045,
  isoOpacity: 0.68,
  isoPosColor: '#4f7cff',
  isoNegColor: '#e85a5a',
  espDisplayMode: 'mapped',
  elfColorMode: 'basins',
  showElfSlice: false,
  elfSliceAxis: 'xy',
  elfSliceOffset: 0.5,
  elfSlicePalette: 'rainbow',
  showModeVectors: false,
  modeAmplitude: 1.0,
  modeSpeed: 1.0,
  customColors: {},
  canvasBgOverride: null,
  showAxes: false,
  showGrid: false,
  showPartialBonds: true,
  sphereQuality: 'medium',
  depthCueing: false,
  studioShadows: true,
};

function loadSavedPrefs(): Partial<{
  lang: Lang;
  themeMode: ThemeMode;
  customThemes: CustomThemes;
  uiScale: number;
  energyUnit: EnergyUnit;
  projection: CameraProjection;
  outputPreset: OutputPresetId;
  canvasBgId: CanvasBgId;
  canvasBgOverride: string | null;
  showAxes: boolean;
  showGrid: boolean;
  showPartialBonds: boolean;
  showHBonds: boolean;
  sphereQuality: RenderSettings['sphereQuality'];
  espDisplayMode: EspDisplayMode;
  pinnedElements: string[];
  autoAdjustH: boolean;
  offlineMode: boolean;
  depthCueing: boolean;
  studioShadows: boolean;
  renderPixelRatio: RenderSettings['renderPixelRatio'];
  viewportAspect: RenderSettings['viewportAspect'];
  defaultPngScale: RenderSettings['defaultPngScale'];
  shortcuts: ShortcutMap;
}> {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const saved = useRef(loadSavedPrefs()).current;

  const [lang, setLang] = useState<Lang>(saved.lang ?? 'es');
  const [themeMode, setThemeMode] = useState<ThemeMode>(saved.themeMode ?? 'light');
  const [customThemes, setCustomThemes] = useState<CustomThemes>(
    saved.customThemes ?? { dark: {}, light: {} }
  );
  const effectiveTheme = resolveEffectiveTheme(themeMode);
  const palette = getResolvedPalette(effectiveTheme, customThemes);

  const [uiScale, setUiScale] = useState<number>(saved.uiScale ?? 100);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [compChemOpen, setCompChemOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [chartExportCtx, setChartExportCtx] = useState<ChartExportContext | null>(null);
  const [tableExportSpec, setTableExportSpec] = useState<TableExportSpec | null>(null);
  const [shortcuts, setShortcuts] = useState<ShortcutMap>(() => sanitizeShortcutMap(saved.shortcuts));
  const [offlineMode, setOfflineMode] = useState<boolean>(saved.offlineMode ?? false);
  const [closePromptTarget, setClosePromptTarget] = useState<'app' | string | null>(null);
  const [activeView, setActiveView] = useState<'viewer' | 'log'>('viewer');
  const [projection, setProjection] = useState<CameraProjection>(saved.projection ?? 'perspective');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [projectTabsOpen, setProjectTabsOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('pes');
  const [energyUnit, setEnergyUnit] = useState<EnergyUnit>(saved.energyUnit ?? 'kcal');

  // ── Excel-style project tabs ───────────────────────────────────────────
  // Bootstrap: restore persisted project tabs, or fall back to the first demo.
  // If no projects are persisted, respect the newProjectBehavior preference
  // stored in localStorage ('blank' = empty canvas, 'example' = first demo).
  const PREF_NEW_PROJECT = 'eigenblick:newProjectBehavior';
  const getNewProjectBehavior = () => {
    try {
      const v = window.localStorage.getItem(PREF_NEW_PROJECT);
      return v === 'example' ? 'example' : 'blank';
    } catch {
      return 'blank';
    }
  };
  const newProjectBehavior = getNewProjectBehavior();

  const [startupState] = useState(() => {
    const persisted = loadPersistedProjects();
    if (persisted.length > 0) return { docs: persisted, showWelcome: false };

    // No persisted projects: respect the new-project behavior preference
    if (newProjectBehavior === 'example') {
      // Open the first demo as the initial project
      const ds = DEMOS[0].load();
      return { docs: [docFromDataset(ds, DEMOS[0].initialFrameIndex ?? 0)], showWelcome: false };
    }
    // Default: open an empty blank canvas and show welcome overlay only on empty startup
    return {
      docs: [docFromDataset({ id: 'new', name: t(lang, 'newMoleculeName'), source: 'xyz', frames: [{ label: 'Frame 1', atoms: [] }], modes: [], excitedStates: [], summary: { formula: '', charge: 0, multiplicity: 1 } }, 0)],
      showWelcome: true,
    };
  });
  const initialDocs = startupState.docs;
  const [showWelcomeOverlay, setShowWelcomeOverlay] = useState<boolean>(startupState.showWelcome);

  // Live state below is the single source of truth for the ACTIVE project;
  // every doc is mirrored into projectStore by the sync effect and persisted.
  const projectStore = useRef<Map<string, ProjectDoc>>(
    new Map(initialDocs.map((d) => [d.id, d]))
  );
  const [projects, setProjects] = useState<ProjectMeta[]>(() =>
    initialDocs.map((d) => ({ id: d.id, name: d.name, dirty: d.dirty }))
  );
  const [activeProjectId, setActiveProjectId] = useState<string>(initialDocs[0].id);

  const [dataset, setDataset] = useState<ChemDataset>(initialDocs[0].dataset);
  const [frameIndex, setFrameIndex] = useState<number>(initialDocs[0].frameIndex);
  const [customBonds, setCustomBonds] = useState<Bond[] | null>(initialDocs[0].customBonds);
  const [activeModeIndex, setActiveModeIndex] = useState<number | null>(initialDocs[0].activeModeIndex);
  const [modePlaying, setModePlaying] = useState(false);
  const [trajPlaying, setTrajPlaying] = useState(false);

  const [toolMode, setToolMode] = useState<ToolMode>('orbit');
  const [bondToolKind, setBondToolKind] = useState<BondToolKind>('single');
  const [activeElement, setActiveElement] = useState<string>('C');
  const [activeFragment, setActiveFragment] = useState<string | null>(null);
  const [customFragments, setCustomFragments] = useState<CustomFragmentTemplate[]>(() => loadCustomFragments());
  const [pinnedElements, setPinnedElements] = useState<string[]>(
    saved.pinnedElements && saved.pinnedElements.length > 0 ? saved.pinnedElements : DEFAULT_PINNED_ELEMENTS
  );
  const [autoAdjustH, setAutoAdjustH] = useState<boolean>(saved.autoAdjustH ?? true);
  const [bondStartAtom, setBondStartAtom] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<{ atoms: Atom[]; customBonds: Bond[] | null }[]>(initialDocs[0].undo);
  const [redoStack, setRedoStack] = useState<{ atoms: Atom[]; customBonds: Bond[] | null }[]>(initialDocs[0].redo);
  const [customOutputPresets, setCustomOutputPresets] = useState<CustomOutputPreset[]>(() => loadCustomOutputPresets());
  const [activeCustomPresetId, setActiveCustomPresetId] = useState<string | null>(null);

  const [settings, setSettings] = useState<RenderSettings>(() => {
    const rawOp = saved.outputPreset as string | undefined;
    const safeOp: OutputPresetId =
      rawOp && rawOp in OUTPUT_PRESETS
        ? (rawOp as OutputPresetId)
        : 'standard';
    const rawBg = saved.canvasBgId as string | undefined;
    const safeBg: CanvasBgId =
      rawBg === 'custom' || (rawBg && rawBg in CANVAS_BGS)
        ? (rawBg as CanvasBgId)
        : 'white';
    return {
      ...INITIAL_SETTINGS,
      outputPreset: safeOp,
      canvasBgId: safeBg,
      canvasBgOverride: safeBg === 'custom' ? saved.canvasBgOverride ?? null : null,
      showAxes: saved.showAxes ?? false,
      showGrid: saved.showGrid ?? false,
      showPartialBonds: saved.showPartialBonds ?? true,
      showHBonds: saved.showHBonds ?? true,
      sphereQuality: saved.sphereQuality ?? 'medium',
      espDisplayMode: saved.espDisplayMode === 'lobes' ? 'lobes' : 'mapped',
      depthCueing: saved.depthCueing ?? false,
      studioShadows: saved.studioShadows ?? true,
      renderPixelRatio: saved.renderPixelRatio ?? 'auto',
      viewportAspect: saved.viewportAspect ?? 'free',
      defaultPngScale: saved.defaultPngScale,
    };
  });
  const [selectedAtoms, setSelectedAtoms] = useState<number[]>(initialDocs[0].selectedAtoms);
  const [frozenAtoms, setFrozenAtoms] = useState<number[]>(initialDocs[0].frozenAtoms);
  const [dirty, setDirty] = useState<boolean>(initialDocs[0].dirty);
  const [measurements, setMeasurements] = useState<Measurement[]>(initialDocs[0].measurements);
  const [toast, setToast] = useState<string | null>(null);

  const currentFrame = dataset.frames[Math.min(frameIndex, Math.max(0, dataset.frames.length - 1))];
  const atoms = currentFrame?.atoms ?? [];
  const activeMode = activeModeIndex !== null ? dataset.modes[activeModeIndex] ?? null : null;

  // Effective bond table: user-edited customBonds take priority; otherwise respect explicit
  // V2000/V3000 bonds (.mol/.sdf) or merge PDB CONECT records with inferred covalent bonds.
  const activeBonds = useMemo<Bond[] | null>(() => {
    if (customBonds !== null) return customBonds;
    const frameBonds = currentFrame?.bonds;
    if (!frameBonds || frameBonds.length === 0) return null;
    if (dataset.source === 'pdb') {
      const inferred = inferBonds(atoms);
      const map = new Map<string, Bond>();
      for (const b of inferred) {
        map.set(`${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}`, b);
      }
      for (const b of frameBonds) {
        map.set(`${Math.min(b.a, b.b)}-${Math.max(b.a, b.b)}`, b);
      }
      return Array.from(map.values());
    }
    return frameBonds;
  }, [customBonds, currentFrame?.bonds, dataset.source, atoms]);

  // Propagate theme tokens & root font-size globally so EVERY element and Three.js read the exact same accent
  useEffect(() => {
    const root = document.documentElement;
    const bg =
      effectiveTheme === 'dark'
        ? `color-mix(in srgb, ${palette.side} 72%, #000)`
        : `color-mix(in srgb, ${palette.soft} 85%, ${palette.side})`;
    const surface =
      effectiveTheme === 'dark'
        ? `color-mix(in srgb, ${palette.side} 55%, ${palette.soft})`
        : `color-mix(in srgb, ${palette.side} 35%, #ffffff)`;

    root.style.setProperty('--accent', palette.accent);
    root.style.setProperty('--accent-soft', `color-mix(in srgb, ${palette.accent} 18%, transparent)`);
    root.style.setProperty('--side', palette.side);
    root.style.setProperty('--soft', palette.soft);
    root.style.setProperty('--ink', palette.ink);
    root.style.setProperty('--line', palette.line);
    root.style.setProperty('--bg', bg);
    root.style.setProperty('--surface', surface);
    root.style.setProperty('--ui-scale', String(uiScale / 100));
    // Base font size increased from 17.25px to 19.84px so that 100% = previous 115%.
    root.style.fontSize = `${(19.84 * uiScale) / 100}px`;
  }, [effectiveTheme, palette, uiScale]);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast(isError ? `!${msg}` : msg);
    setTimeout(() => setToast((cur) => (cur === (isError ? `!${msg}` : msg) ? null : cur)), 3200);
  }, []);

  const applyAtomsRaw = useCallback(
    (nextAtoms: Atom[], nextBonds?: Bond[] | null) => {
      setDataset((prev) => {
        const frames = prev.frames.slice();
        const idx = Math.min(frameIndex, Math.max(0, frames.length - 1));
        frames[idx] = { ...frames[idx], atoms: nextAtoms };
        return {
          ...prev,
          frames,
          summary: {
            ...prev.summary,
            formula: computeFormula(nextAtoms),
          },
        };
      });
      if (nextBonds !== undefined) setCustomBonds(nextBonds);
    },
    [frameIndex]
  );

  const pushHistory = useCallback(() => {
    setUndoStack((prev) => [
      ...prev.slice(-39),
      {
        atoms: atoms.map((a) => ({ ...a })),
        customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null,
      },
    ]);
    setRedoStack([]);
  }, [atoms, customBonds]);

  const valenceWarnings = useMemo(
    () => analyzeValenceWarnings(atoms, activeBonds),
    [atoms, activeBonds]
  );

  const updateCurrentAtoms = useCallback(
    (nextAtoms: Atom[], nextBonds?: Bond[] | null) => {
      const effectiveBonds = nextBonds === undefined ? activeBonds : nextBonds;
      const prevKeys = new Set(
        valenceWarnings.map((w) => `${w.atomIndex}:${w.element}:${w.currentValence}`)
      );
      const nextWarnings = analyzeValenceWarnings(nextAtoms, effectiveBonds);
      const newlyTriggered = nextWarnings.filter(
        (w) => !prevKeys.has(`${w.atomIndex}:${w.element}:${w.currentValence}`)
      );
      pushHistory();
      setDirty(true);
      applyAtomsRaw(nextAtoms, nextBonds);
      if (newlyTriggered.length > 0) {
        const preview = newlyTriggered
          .slice(0, 3)
          .map((w) => `${w.element}${w.atomIndex + 1} (${w.currentValence}/${w.maxValence})`)
          .join(', ');
        const suffix = newlyTriggered.length > 3 ? ` +${newlyTriggered.length - 3}` : '';
        showToast(`⚠ ${t(lang, 'valenceWarnToast')}: ${preview}${suffix}`);
      }
    },
    [activeBonds, valenceWarnings, pushHistory, applyAtomsRaw, showToast, lang]
  );

  // Sync unsaved-changes guard with Electron desktop bridge (styled modal) or browser beforeunload.
  // Any dirty project tab arms the guard.
  const anyDirty = projects.some((p) => p.dirty);
  useEffect(() => {
    const w = window as unknown as {
      eigenblickDesktop?: {
        isDesktop?: boolean;
        setCloseGuard?: (flag: boolean) => void;
        onCloseRequested?: (cb: () => void) => () => void;
      };
    };
    w.eigenblickDesktop?.setCloseGuard?.(anyDirty);

    if (w.eigenblickDesktop?.isDesktop) {
      const unsub = w.eigenblickDesktop.onCloseRequested?.(() => {
        setClosePromptTarget('app');
      });
      return () => {
        unsub?.();
        w.eigenblickDesktop?.setCloseGuard?.(false);
      };
    }

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!anyDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [anyDirty]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevEntry = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [
      ...s.slice(-39),
      {
        atoms: atoms.map((a) => ({ ...a })),
        customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null,
      },
    ]);
    setSelectedAtoms([]);
    setBondStartAtom(null);
    applyAtomsRaw(prevEntry.atoms, prevEntry.customBonds);
  }, [undoStack, atoms, customBonds, applyAtomsRaw]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextEntry = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [
      ...s.slice(-39),
      {
        atoms: atoms.map((a) => ({ ...a })),
        customBonds: customBonds ? customBonds.map((b) => ({ ...b })) : null,
      },
    ]);
    setSelectedAtoms([]);
    setBondStartAtom(null);
    applyAtomsRaw(nextEntry.atoms, nextEntry.customBonds);
  }, [redoStack, atoms, customBonds, applyAtomsRaw]);

  // Global keyboard shortcuts (customizable via ShortcutsModal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setImportOpen(true);
        return;
      }
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }
      const modalBlocking = settingsOpen || compChemOpen || importOpen || shortcutsOpen || chartExportCtx !== null || tableExportSpec !== null;
      if (modalBlocking) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAtoms.length > 0 && activeView === 'viewer') {
        e.preventDefault();
        const del = new Set(selectedAtoms);
        setSelectedAtoms([]);
        const res = removeAtomsKeepingBonds(atoms, customBonds, del);
        updateCurrentAtoms(res.atoms, res.customBonds);
        return;
      }

      const normKey = normalizeKeyEvent(e);
      if (!normKey) return;
      const action = matchShortcutAction(shortcuts, normKey);
      if (!action) return;

      if (action === 'toggleView') {
        e.preventDefault();
        setActiveView((v) => (v === 'viewer' ? 'log' : 'viewer'));
        return;
      }
      if (action === 'openCompChem') {
        e.preventDefault();
        setCompChemOpen(true);
        return;
      }
      if (activeView !== 'viewer') return;

      if (action === 'playPause') {
        e.preventDefault();
        if (activeMode) setModePlaying((p) => !p);
        else if (dataset.frames.length > 1) setTrajPlaying((p) => !p);
      } else if (action === 'fitView') {
        e.preventDefault();
        viewportRef.current?.fitView();
      } else if (action === 'toggleProjection') {
        e.preventDefault();
        setProjection((p) => (p === 'perspective' ? 'orthographic' : 'perspective'));
      } else if (action === 'toggleLabels') {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, showLabels: !prev.showLabels }));
      } else if (action === 'toggleLeftPanel') {
        e.preventDefault();
        setLeftOpen((o) => !o);
      } else if (action === 'toggleBottomPanel') {
        e.preventDefault();
        setDrawerOpen((o) => !o);
      } else if (action === 'toggleRightPanel') {
        e.preventDefault();
        setRightOpen((o) => !o);
      } else if (action === 'autoH') {
        e.preventDefault();
        if (atoms.length > 0) {
          const added = addAutoHydrogensWithBonds(atoms, activeBonds);
          const diff = added.atoms.length - atoms.length;
          if (diff <= 0) {
            showToast(t(lang, 'autoHNoneNeeded'));
          } else {
            updateCurrentAtoms(added.atoms, added.customBonds);
            showToast(`${t(lang, 'autoHAddedToast')} (+${diff} H)`);
          }
        }
      } else if (action === 'optimizeUff') {
        e.preventDefault();
        if (atoms.length >= 2) {
          void runUffInWorker(atoms, activeBonds ?? undefined, 420, frozenAtoms.length > 0 ? frozenAtoms : undefined).then((res) => {
            updateCurrentAtoms(res.atoms);
            showToast(`${t(lang, 'optimizedToast')} (${res.iterations} iters)`);
          });
        }
      } else {
        // Tool mode actions: orbit | select | move | add | bond | delete | pan
        e.preventDefault();
        if (action !== 'orbit' && action !== 'pan') setShowWelcomeOverlay(false);
        setToolMode(action);
        setBondStartAtom(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    selectedAtoms,
    activeView,
    atoms,
    activeBonds,
    frozenAtoms,
    updateCurrentAtoms,
    activeMode,
    dataset.frames.length,
    settingsOpen,
    compChemOpen,
    importOpen,
    shortcutsOpen,
    chartExportCtx,
    tableExportSpec,
    shortcuts,
    lang,
    showToast,
  ]);

  useEffect(() => {
    setMeasurements((prev) =>
      prev
        .filter((m) => m.atoms.every((idx) => idx < atoms.length))
        .map((m) => {
          if (m.kind === 'distance' && m.atoms.length === 2) {
            return { ...m, value: measureDistance(atoms[m.atoms[0]], atoms[m.atoms[1]]) };
          }
          if (m.kind === 'angle' && m.atoms.length === 3) {
            return { ...m, value: measureAngle(atoms[m.atoms[0]], atoms[m.atoms[1]], atoms[m.atoms[2]]) };
          }
          if (m.kind === 'dihedral' && m.atoms.length === 4) {
            return { ...m, value: measureDihedral(atoms[m.atoms[0]], atoms[m.atoms[1]], atoms[m.atoms[2]], atoms[m.atoms[3]]) };
          }
          return m;
        })
    );
  }, [atoms]);

  useEffect(() => {
    if (!trajPlaying || dataset.frames.length <= 1) return;
    const id = window.setInterval(() => {
      setFrameIndex((i) => (i + 1) % dataset.frames.length);
    }, 280);
    return () => window.clearInterval(id);
  }, [trajPlaying, dataset.frames.length]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          lang,
          themeMode,
          customThemes,
          uiScale,
          energyUnit,
          projection,
          outputPreset: settings.outputPreset,
          canvasBgId: settings.canvasBgId,
          canvasBgOverride: settings.canvasBgOverride,
          showAxes: settings.showAxes,
          showGrid: settings.showGrid,
          showPartialBonds: settings.showPartialBonds,
          showHBonds: settings.showHBonds,
          sphereQuality: settings.sphereQuality,
          espDisplayMode: settings.espDisplayMode,
          depthCueing: settings.depthCueing,
          studioShadows: settings.studioShadows,
          renderPixelRatio: settings.renderPixelRatio,
          viewportAspect: settings.viewportAspect,
          defaultPngScale: settings.defaultPngScale,
          pinnedElements,
          autoAdjustH,
          offlineMode,
          shortcuts,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [lang, themeMode, customThemes, uiScale, energyUnit, projection, settings.outputPreset, settings.canvasBgId, settings.canvasBgOverride, settings.showAxes, settings.showGrid, settings.showPartialBonds, settings.showHBonds, settings.sphereQuality, settings.espDisplayMode, settings.depthCueing, settings.studioShadows, settings.renderPixelRatio, settings.viewportAspect, settings.defaultPngScale, pinnedElements, autoAdjustH, offlineMode, shortcuts]);

  // ── Project-tab operations ──────────────────────────────────────────────

  /** Loads a doc into all live state (the active-project mirror). */
  const activateDoc = useCallback((doc: ProjectDoc) => {
    setActiveProjectId(doc.id);
    setDataset(doc.dataset);
    setFrameIndex(doc.frameIndex);
    setCustomBonds(doc.customBonds);
    setSelectedAtoms(doc.selectedAtoms);
    setFrozenAtoms(doc.frozenAtoms);
    setMeasurements(doc.measurements);
    setActiveModeIndex(doc.activeModeIndex);
    setUndoStack(doc.undo);
    setRedoStack(doc.redo);
    setDirty(doc.dirty);
    setBondStartAtom(null);
    setModePlaying(false);
    setTrajPlaying(false);
    if (doc.dataset.cube) {
      const isMappedEsp = Boolean(doc.dataset.cube.espColorData && doc.dataset.cube.espColorRange);
      const isExactRhoEsp = isMappedEsp && doc.dataset.cube.title.includes('exact ρ');
      const isElf = doc.dataset.cube.kind === 'elf';
      setSettings((prev) => ({
        ...prev,
        showIso: true,
        isoValue: isMappedEsp
          ? isExactRhoEsp
            ? 0.002
            : 0.26
          : isElf
            ? 0.8
            : Number(Math.max(0.015, doc.dataset.cube!.maxAbs * 0.22).toFixed(3)),
      }));
    }
    if (doc.dataset.frames.length > 1) setDrawerTab('pes');
    else if (doc.dataset.modes.length > 0) setDrawerTab('ir');
    else if (doc.dataset.excitedStates.length > 0) setDrawerTab('uv');
    else if (doc.dataset.orbitalBasis && doc.dataset.orbitalBasis.mos.length > 0) setDrawerTab('mo');
  }, []);

  /** Creates a new tab and switches to it. */
  const addProjectTab = useCallback(
    (doc: ProjectDoc) => {
      projectStore.current.set(doc.id, doc);
      setProjects((prev) => [...prev, { id: doc.id, name: doc.name, dirty: false }]);
      activateDoc(doc);
    },
    [activateDoc]
  );

  // Mirror live state → store + tab-bar meta (name/dirty). Runs after every edit.
  useEffect(() => {
    const doc: ProjectDoc = {
      id: activeProjectId,
      name: dataset.name,
      dataset,
      frameIndex,
      customBonds,
      selectedAtoms,
      frozenAtoms,
      measurements,
      activeModeIndex,
      undo: undoStack,
      redo: redoStack,
      dirty,
    };
    projectStore.current.set(activeProjectId, doc);
    setProjects((prev) => {
      const idx = prev.findIndex((p) => p.id === activeProjectId);
      if (idx < 0) return prev;
      const cur = prev[idx];
      if (cur.name === dataset.name && cur.dirty === dirty) return prev;
      const next = prev.slice();
      next[idx] = { ...cur, name: dataset.name, dirty };
      return next;
    });
  }, [dataset, frameIndex, customBonds, selectedAtoms, frozenAtoms, measurements, activeModeIndex, undoStack, redoStack, dirty, activeProjectId]);

  // Persist all project tabs to localStorage (debounced). rawText and undo
  // stacks are session-only; on quota errors the cube volume is stripped.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const docs = projects
        .map((p) => projectStore.current.get(p.id))
        .filter((d): d is ProjectDoc => Boolean(d));
      try {
        window.localStorage.setItem(
          PROJECTS_KEY,
          JSON.stringify(docs.map((d) => serializeProjectDoc(d)))
        );
      } catch {
        try {
          window.localStorage.setItem(
            PROJECTS_KEY,
            JSON.stringify(docs.map((d) => serializeProjectDoc(d, true)))
          );
        } catch {
          // storage unavailable/full: keep working in memory only
        }
      }
    }, 450);
    return () => window.clearTimeout(handle);
  }, [projects, dataset, frameIndex, customBonds, selectedAtoms, frozenAtoms, measurements, activeModeIndex, dirty]);

  /** Loads a doc into the active blank tab if empty & clean, otherwise opens a new tab. */
  const openDocInWorkspace = useCallback(
    (doc: ProjectDoc) => {
      setShowWelcomeOverlay(false);
      const isBlankActive =
        atoms.length === 0 && !dirty && dataset.frames.length <= 1 && !dataset.cube;
      if (isBlankActive) {
        const replacedId = activeProjectId;
        projectStore.current.delete(replacedId);
        projectStore.current.set(doc.id, doc);
        setProjects((prev) =>
          prev.map((p) => (p.id === replacedId ? { id: doc.id, name: doc.name, dirty: false } : p))
        );
        activateDoc(doc);
        return;
      }
      addProjectTab(doc);
    },
    [atoms.length, dirty, dataset.frames.length, dataset.cube, activeProjectId, activateDoc, addProjectTab]
  );

  const handleOpenFile = useCallback(
    async (file: File) => {
      try {
        if (file.name.toLowerCase().endsWith('.png') || file.type === 'image/png') {
          const bytes = new Uint8Array(await file.arrayBuffer());
          const meta = extractPngProjectBytes(bytes);
          if (!meta) {
            showToast(
              lang === 'es'
                ? 'Este PNG no contiene una escena editable de Eigenblick'
                : 'This PNG does not contain an editable Eigenblick scene',
              true
            );
            return;
          }
          const ds: ChemDataset = {
            id: `png-${Date.now().toString(36)}`,
            name: meta.name || file.name.replace(/\.png$/i, ''),
            source: 'xyz',
            frames: [{ label: 'Frame 1', atoms: meta.atoms }],
            modes: [],
            excitedStates: [],
            summary: { formula: '', charge: 0, multiplicity: 1 },
          };
          const doc = docFromDataset(ds, 0);
          if (meta.customBonds) doc.customBonds = meta.customBonds;
          openDocInWorkspace(doc);
          if (meta.settings) setSettings((prev) => ({ ...prev, ...meta.settings }));
          if (meta.projection) setProjection(meta.projection);
          if (meta.camera) {
            const pose = meta.camera;
            window.setTimeout(() => viewportRef.current?.setCameraPose(pose), 70);
          }
          showToast(
            lang === 'es'
              ? `Escena recuperada desde PNG: ${ds.name}`
              : `Scene restored from PNG: ${ds.name}`
          );
          return;
        }
        const text = await file.text();
        const parsed = parseQuantumFile(file.name, text);
        parsed.rawText = text;
        openDocInWorkspace(docFromDataset(parsed, parsed.frames.length - 1));
      } catch (err) {
        showToast(`${t(lang, 'parseError')}: ${err instanceof Error ? err.message : String(err)}`, true);
      }
    },
    [openDocInWorkspace, showToast, lang]
  );

  const handleOpenFiles = useCallback(
    async (files: File[]) => {
      for (const f of files) {
        try {
          if (f.name.toLowerCase().endsWith('.png') || f.type === 'image/png') {
            await handleOpenFile(f);
            continue;
          }
          const text = await f.text();
          const parsed = parseQuantumFile(f.name, text);
          parsed.rawText = text;
          addProjectTab(docFromDataset(parsed, parsed.frames.length - 1));
        } catch (err) {
          showToast(`${t(lang, 'parseError')} (${f.name}): ${err instanceof Error ? err.message : String(err)}`, true);
        }
      }
    },
    [handleOpenFile, addProjectTab, showToast, lang]
  );

  // Receive geometry handed off from Radicraft via URL hash (#open-mol= or #open-xyz=<base64url>)
  useEffect(() => {
    const hash = window.location.hash || '';
    const isMol = hash.startsWith('#open-mol=');
    const isXyz = hash.startsWith('#open-xyz=');
    if (!isMol && !isXyz) return;
    try {
      const b64url = hash.slice(isMol ? '#open-mol='.length : '#open-xyz='.length);
      const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
      const bin = atob(b64 + pad);
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      const content = new TextDecoder().decode(bytes);
      const fname = isMol ? 'from_radicraft.mol' : 'from_radicraft.xyz';
      const parsed = parseQuantumFile(fname, content);
      parsed.rawText = content;
      const doc = docFromDataset(parsed, 0);
      if (parsed.frames[0]?.bonds && parsed.frames[0].bonds.length > 0) {
        doc.customBonds = parsed.frames[0].bonds;
      }
      openDocInWorkspace(doc);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      showToast(lang === 'es' ? 'Geometría recibida desde Radicraft' : 'Geometry received from Radicraft');
    } catch {
      // ignore malformed hash
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLoadDemo = useCallback(
    (demoId: DemoEntry['id']) => {
      const entry = DEMOS.find((d) => d.id === demoId);
      if (!entry) return;
      const ds = entry.load();
      openDocInWorkspace(docFromDataset(ds, entry.initialFrameIndex ?? 0));
      if (demoId === 'pna') setDrawerTab('uv');
      setToolMode('orbit');
      setActiveView('viewer');
    },
    [openDocInWorkspace]
  );

  const handleImportedMolecule = useCallback(
    (result: ImportedMoleculeResult, mode: ImportInsertMode = 'replace') => {
      const incomingAtoms = result.dataset.frames[0]?.atoms ?? [];
      if (mode === 'append' && atoms.length > 0 && incomingAtoms.length > 0) {
        setShowWelcomeOverlay(false);
        const existingCount = atoms.length;
        const merged = appendAtomsWithOffset(atoms, customBonds, incomingAtoms, result.bonds);
        updateCurrentAtoms(merged.atoms, merged.bonds);
        setSelectedAtoms(merged.addedIndices);
        setToolMode('orbit');
        setActiveView('viewer');
        window.setTimeout(() => viewportRef.current?.fitView(), 30);
        showToast(`${t(lang, 'appendedToast')}: ${result.dataset.name} (${result.sourceLabel})`);
        if (result.needsUffRelax && incomingAtoms.length >= 2) {
          const freezeExisting = Array.from({ length: existingCount }, (_, i) => i);
          void runUffInWorker(merged.atoms, merged.bonds ?? undefined, 80, freezeExisting).then(
            (relaxed) => {
              applyAtomsRaw(relaxed.atoms, merged.bonds);
            }
          );
        }
        return;
      }

      const doc = docFromDataset(result.dataset, 0);
      doc.customBonds = result.bonds;
      openDocInWorkspace(doc);
      setToolMode('orbit');
      setActiveView('viewer');
      showToast(`${t(lang, 'importLoadedToast')}: ${result.dataset.name} (${result.sourceLabel})`);
      if (result.needsUffRelax && incomingAtoms.length >= 2) {
        void runUffInWorker(incomingAtoms, result.bonds ?? undefined, 90).then((relaxed) => {
          applyAtomsRaw(relaxed.atoms, result.bonds);
        });
      }
    },
    [atoms, customBonds, updateCurrentAtoms, openDocInWorkspace, showToast, lang, applyAtomsRaw]
  );

  // Open files passed from OS file associations in the Electron desktop app
  useEffect(() => {
    const bridge = (window as unknown as {
      eigenblickDesktop?: {
        onOpenFile?: (cb: (payload: { name: string; content: string }) => void) => () => void;
      };
    }).eigenblickDesktop;
    if (!bridge?.onOpenFile) return;
    return bridge.onOpenFile((payload) => {
      if (!payload?.name) return;
      void handleOpenFile(new File([payload.content ?? ''], payload.name, { type: 'text/plain' }));
    });
  }, [handleOpenFile]);

  const loadPastedText = useCallback(
    (rawText: string, silentIfInvalid = false): boolean => {
      const parsed = parseClipboardStructure(rawText);
      if (!parsed) {
        if (!silentIfInvalid) {
          showToast(t(lang, 'ctxNoClipboardMol'), true);
        }
        return false;
      }
      const doc = docFromDataset(parsed.dataset, parsed.dataset.frames.length - 1);
      doc.customBonds = parsed.bonds;
      openDocInWorkspace(doc);
      setToolMode('orbit');
      setActiveView('viewer');
      showToast(`${t(lang, 'pastedToast')} (${parsed.dataset.summary.formula || parsed.dataset.name})`);
      return true;
    },
    [openDocInWorkspace, showToast, lang]
  );

  const handleContextPasteXyz = useCallback(() => {
    if (!navigator.clipboard?.readText) {
      showToast(t(lang, 'ctxNoClipboardMol'), true);
      return;
    }
    void navigator.clipboard
      .readText()
      .then((text) => {
        loadPastedText(text, false);
      })
      .catch(() => {
        showToast(t(lang, 'ctxNoClipboardMol'), true);
      });
  }, [loadPastedText, showToast, lang]);

  // Global Ctrl/Cmd+V paste listener for instant XYZ / MOL / PDB loading
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (settingsOpen || compChemOpen || importOpen || shortcutsOpen || chartExportCtx) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const text = e.clipboardData?.getData('text/plain');
      if (!text) return;
      if (loadPastedText(text, true)) {
        e.preventDefault();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [settingsOpen, compChemOpen, importOpen, shortcutsOpen, chartExportCtx, loadPastedText]);

  const handleStartBuilding = useCallback(() => {
    setShowWelcomeOverlay(false);
    setToolMode('add');
    setActiveElement('C');
    setActiveFragment(null);
    setBondStartAtom(null);
    if (atoms.length === 0) {
      const res = placeAtomWithValence([], null, 'C', [0, 0, 0], autoAdjustH);
      updateCurrentAtoms(res.atoms, res.customBonds);
      window.setTimeout(() => viewportRef.current?.fitView(), 30);
    }
  }, [atoms.length, autoAdjustH, updateCurrentAtoms]);

  const handleRenameProjectTab = useCallback(
    (id: string, nextTitle: string) => {
      const clean = nextTitle.trim();
      if (!clean) return;
      const stored = projectStore.current.get(id);
      if (stored) {
        stored.name = clean;
        stored.dataset = { ...stored.dataset, name: clean };
      }
      setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, name: clean } : p)));
      if (id === activeProjectId) {
        setDataset((prev) => ({ ...prev, name: clean }));
      }
    },
    [activeProjectId]
  );

  // Output / Document preset applies the complete look (canvas bg + atom style + radii + lighting + labels)
  // while still letting the user customize background or atom style freely afterwards.
  const handleSelectOutputPreset = useCallback((opId: OutputPresetId) => {
    const cfg = OUTPUT_PRESETS[opId];
    setActiveCustomPresetId(null);
    setSettings((prev) => ({
      ...prev,
      outputPreset: opId,
      canvasBgId: cfg.canvasBgId,
      canvasBgOverride: null,
      bondColorOverride: cfg.bondColorOverride ?? null,
      preset: cfg.renderPreset,
      atomScale: cfg.atomScale,
      bondScale: cfg.bondScale,
      outlineWidth: cfg.outlineWidth,
      ambientIntensity: cfg.ambientIntensity,
      lightIntensity: cfg.lightIntensity,
      showLabels: cfg.showLabels,
      sphereQuality: cfg.sphereQuality,
    }));
  }, []);

  const handleSaveCustomPreset = useCallback(
    (name: string) => {
      const trimmed = name.trim() || `${lang === 'es' ? 'Estilo' : 'Preset'} ${customOutputPresets.length + 1}`;
      const item: CustomOutputPreset = {
        id: `cp-${Date.now().toString(36)}`,
        name: trimmed,
        snapshot: snapshotRenderSettings(settings),
      };
      const next = [...customOutputPresets, item];
      setCustomOutputPresets(next);
      saveCustomOutputPresets(next);
      setActiveCustomPresetId(item.id);
    },
    [customOutputPresets, lang, settings]
  );

  const handleApplyCustomPreset = useCallback(
    (id: string) => {
      const found = customOutputPresets.find((cp) => cp.id === id);
      if (!found) return;
      setSettings((prev) => ({
        ...prev,
        ...found.snapshot,
        bondColorOverride: found.snapshot.bondColorOverride ?? null,
      }));
      setActiveCustomPresetId(found.id);
    },
    [customOutputPresets]
  );

  const handleDeleteCustomPreset = useCallback(
    (id: string) => {
      const next = customOutputPresets.filter((p) => p.id !== id);
      setCustomOutputPresets(next);
      saveCustomOutputPresets(next);
      setActiveCustomPresetId((curr) => (curr === id ? null : curr));
    },
    [customOutputPresets]
  );

  // Independent: Canvas background color
  const handleSelectCanvasBg = useCallback((bgId: CanvasBgId, customHex?: string) => {
    setActiveCustomPresetId(null);
    setSettings((prev) => ({
      ...prev,
      canvasBgId: bgId,
      canvasBgOverride: bgId === 'custom' ? customHex ?? prev.canvasBgOverride ?? '#12151e' : null,
    }));
  }, []);

  // Independent: Atom rendering style (does NOT overwrite canvas background or document preset)
  const handleSelectPreset = useCallback((presetId: RenderPresetId) => {
    const cfg = RENDER_PRESETS[presetId];
    setActiveCustomPresetId(null);
    setSettings((prev) => ({
      ...prev,
      preset: presetId,
      bondColorOverride: null,
      atomScale: cfg.defaultAtomScale,
      bondScale: cfg.defaultBondScale,
      outlineWidth: cfg.defaultOutlineWidth,
    }));
  }, []);

  const handleChangeSettings = useCallback((patch: Partial<RenderSettings>) => {
    setActiveCustomPresetId(null);
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleAtomClick = useCallback(
    (idx: number, shiftKey: boolean, direction?: Vec3) => {
      if (toolMode === 'delete') {
        const res = removeAtomsKeepingBonds(atoms, customBonds, new Set([idx]));
        setSelectedAtoms([]);
        setBondStartAtom(null);
        updateCurrentAtoms(res.atoms, res.customBonds);
        return;
      }

      if (toolMode === 'add') {
        if (activeFragment) {
          const res = attachFragmentWithValence(atoms, customBonds, activeFragment, idx, autoAdjustH, customFragments);
          updateCurrentAtoms(res.atoms, res.customBonds);
          return;
        }
        const res = attachAtomWithValence(atoms, customBonds, idx, activeElement, autoAdjustH, direction);
        updateCurrentAtoms(res.atoms, res.customBonds);
        return;
      }

      if (toolMode === 'bond') {
        if (bondStartAtom === null) {
          setBondStartAtom(idx);
          setSelectedAtoms([idx]);
          return;
        }
        if (bondStartAtom === idx) {
          setBondStartAtom(null);
          setSelectedAtoms([]);
          return;
        }
        const res = applyBondWithValence(atoms, customBonds, bondStartAtom, idx, bondToolKind, autoAdjustH);
        updateCurrentAtoms(res.atoms, res.customBonds);
        setBondStartAtom(null);
        setSelectedAtoms([]);
        return;
      }

      if (toolMode === 'select') {
        setSelectedAtoms((prev) => {
          if (shiftKey) {
            return prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx];
          }
          if (prev.length === 1 && prev[0] === idx) return [];
          return [idx];
        });
        return;
      }

      // Orbit mode: clicking 2–4 atoms measures distance / angle / dihedral
      if (toolMode === 'orbit') {
        setSelectedAtoms((prev) => {
          if (prev[prev.length - 1] === idx) return prev;
          const next = prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx];
          if (next.length >= 2) {
            const slice = next.slice(-Math.min(4, next.length));
            let newMeas: Measurement | null = null;
            if (slice.length === 2) {
              newMeas = { id: `${Date.now()}-${Math.random()}`, kind: 'distance', atoms: slice, value: measureDistance(atoms[slice[0]], atoms[slice[1]]), visible: true };
            } else if (slice.length === 3) {
              newMeas = { id: `${Date.now()}-${Math.random()}`, kind: 'angle', atoms: slice, value: measureAngle(atoms[slice[0]], atoms[slice[1]], atoms[slice[2]]), visible: true };
            } else if (slice.length === 4) {
              newMeas = { id: `${Date.now()}-${Math.random()}`, kind: 'dihedral', atoms: slice, value: measureDihedral(atoms[slice[0]], atoms[slice[1]], atoms[slice[2]], atoms[slice[3]]), visible: true };
            }
            if (newMeas) setMeasurements((ms) => [...ms, newMeas!]);
            return slice.length === 4 ? [] : slice;
          }
          return next;
        });
      }
    },
    [toolMode, bondToolKind, atoms, activeElement, activeFragment, customFragments, autoAdjustH, bondStartAtom, customBonds, updateCurrentAtoms]
  );

  const handleBoxSelectEnd = useCallback((indices: number[], additive: boolean) => {
    setSelectedAtoms((prev) => {
      if (!additive) return indices;
      const merged = new Set(prev);
      for (const i of indices) merged.add(i);
      return Array.from(merged);
    });
  }, []);

  const handleTogglePinElement = useCallback((sym: string) => {
    setPinnedElements((prev) => {
      if (prev.includes(sym)) {
        if (DEFAULT_PINNED_ELEMENTS.includes(sym)) return prev;
        return prev.filter((s) => s !== sym);
      }
      return [...prev, sym];
    });
  }, []);

  const handleReplaceSelectedElement = useCallback(
    (el: string) => {
      if (selectedAtoms.length === 0) return;
      const sel = new Set(selectedAtoms);
      updateCurrentAtoms(atoms.map((a, i) => (sel.has(i) ? { ...a, element: el } : a)));
    },
    [selectedAtoms, atoms, updateCurrentAtoms]
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedAtoms.length === 0) return;
    const sel = new Set(selectedAtoms);
    setSelectedAtoms([]);
    const res = removeAtomsKeepingBonds(atoms, customBonds, sel);
    updateCurrentAtoms(res.atoms, res.customBonds);
  }, [selectedAtoms, atoms, customBonds, updateCurrentAtoms]);

  const handleAtomsMoveEnd = useCallback(
    (updates: { idx: number; pos: Vec3 }[]) => {
      const map = new Map<number, Vec3>();
      for (const u of updates) map.set(u.idx, u.pos);
      const next = atoms.map((a, i) => {
        const p = map.get(i);
        return p ? { ...a, x: p[0], y: p[1], z: p[2] } : a;
      });
      updateCurrentAtoms(next);
    },
    [atoms, updateCurrentAtoms]
  );

  const handleToggleFreezeSelected = useCallback(() => {
    if (selectedAtoms.length === 0) return;
    setFrozenAtoms((prev) => {
      const set = new Set(prev);
      const allFrozen = selectedAtoms.every((i) => set.has(i));
      if (allFrozen) {
        selectedAtoms.forEach((i) => set.delete(i));
      } else {
        selectedAtoms.forEach((i) => set.add(i));
      }
      return Array.from(set);
    });
  }, [selectedAtoms]);

  const handleContextReplaceElement = useCallback(
    (atomIdx: number, el: string) => {
      if (!atoms[atomIdx]) return;
      updateCurrentAtoms(atoms.map((a, i) => (i === atomIdx ? { ...a, element: el } : a)));
    },
    [atoms, updateCurrentAtoms]
  );

  const handleContextAttachAtom = useCallback(
    (atomIdx: number) => {
      if (!atoms[atomIdx]) return;
      if (activeFragment) {
        const res = attachFragmentWithValence(atoms, customBonds, activeFragment, atomIdx, autoAdjustH, customFragments);
        updateCurrentAtoms(res.atoms, res.customBonds);
        return;
      }
      const res = attachAtomWithValence(atoms, customBonds, atomIdx, activeElement, autoAdjustH);
      updateCurrentAtoms(res.atoms, res.customBonds);
    },
    [atoms, customBonds, activeFragment, customFragments, activeElement, autoAdjustH, updateCurrentAtoms]
  );

  const handleContextToggleFreeze = useCallback((atomIdx: number) => {
    setFrozenAtoms((prev) =>
      prev.includes(atomIdx) ? prev.filter((i) => i !== atomIdx) : [...prev, atomIdx]
    );
  }, []);

  const handleContextSelectAtom = useCallback(
    (atomIdx: number) => {
      setSelectedAtoms((prev) => {
        if (prev[prev.length - 1] === atomIdx) return prev;
        const next = prev.includes(atomIdx) ? prev.filter((i) => i !== atomIdx) : [...prev, atomIdx];
        if (next.length >= 2) {
          const slice = next.slice(-Math.min(4, next.length));
          let newMeas: Measurement | null = null;
          if (slice.length === 2) {
            newMeas = {
              id: `${Date.now()}-${Math.random()}`,
              kind: 'distance',
              atoms: slice,
              value: measureDistance(atoms[slice[0]], atoms[slice[1]]),
              visible: true,
            };
          } else if (slice.length === 3) {
            newMeas = {
              id: `${Date.now()}-${Math.random()}`,
              kind: 'angle',
              atoms: slice,
              value: measureAngle(atoms[slice[0]], atoms[slice[1]], atoms[slice[2]]),
              visible: true,
            };
          } else if (slice.length === 4) {
            newMeas = {
              id: `${Date.now()}-${Math.random()}`,
              kind: 'dihedral',
              atoms: slice,
              value: measureDihedral(atoms[slice[0]], atoms[slice[1]], atoms[slice[2]], atoms[slice[3]]),
              visible: true,
            };
          }
          if (newMeas) setMeasurements((ms) => [...ms, newMeas!]);
          return slice.length === 4 ? [] : slice;
        }
        return next;
      });
    },
    [atoms]
  );

  const handleContextDeleteAtom = useCallback(
    (atomIdx: number) => {
      if (!atoms[atomIdx]) return;
      setSelectedAtoms([]);
      setBondStartAtom(null);
      const res = removeAtomsKeepingBonds(atoms, customBonds, new Set([atomIdx]));
      updateCurrentAtoms(res.atoms, res.customBonds);
    },
    [atoms, customBonds, updateCurrentAtoms]
  );

  const handleAddAtomEmpty = useCallback(
    (pos: Vec3) => {
      if (activeFragment) {
        const res = placeFragmentAtPositionWithBonds(
          atoms,
          customBonds,
          activeFragment,
          pos,
          customFragments
        );
        updateCurrentAtoms(res.atoms, res.customBonds);
        return;
      }
      const res = placeAtomWithValence(atoms, customBonds, activeElement, pos, autoAdjustH);
      updateCurrentAtoms(res.atoms, res.customBonds);
    },
    [atoms, customBonds, activeElement, activeFragment, customFragments, autoAdjustH, updateCurrentAtoms]
  );

  const handleSaveCustomFragment = useCallback(
    (name: string) => {
      const created = createCustomFragmentFromAtoms(atoms, selectedAtoms, name);
      if (!created) return;
      setCustomFragments((prev) => {
        const next = [created, ...prev].slice(0, 48);
        saveCustomFragments(next);
        return next;
      });
      setActiveFragment(created.id);
      setToolMode('add');
      showToast(`${t(lang, 'customFragSavedToast')}: ${created.label}`);
    },
    [atoms, selectedAtoms, lang, showToast]
  );

  const handleDeleteCustomFragment = useCallback(
    (id: string) => {
      setCustomFragments((prev) => {
        const next = prev.filter((f) => f.id !== id);
        saveCustomFragments(next);
        return next;
      });
      setActiveFragment((curr) => (curr === id ? null : curr));
      showToast(t(lang, 'customFragDeletedToast'));
    },
    [lang, showToast]
  );

  const handleAutoH = useCallback(() => {
    const res = addAutoHydrogensWithBonds(atoms, customBonds);
    if (res.addedCount === 0) {
      showToast(t(lang, 'autoHNoneNeeded'));
      return;
    }
    updateCurrentAtoms(res.atoms, res.customBonds);
    showToast(`${t(lang, 'autoHAddedToast')}: +${res.addedCount} H`);
  }, [atoms, customBonds, updateCurrentAtoms, showToast, lang]);

  const handleFocusAtom = useCallback((idx: number) => {
    setSelectedAtoms([idx]);
    viewportRef.current?.focusAtom(idx);
  }, []);

  const handleAlignPrincipalAxes = useCallback(() => {
    if (atoms.length < 2) return;
    const aligned = alignPrincipalAxes(atoms, (el) => getElement(el).mass);
    updateCurrentAtoms(aligned);
    window.setTimeout(() => viewportRef.current?.fitView(), 30);
    showToast(t(lang, 'alignedAxesToast'));
  }, [atoms, updateCurrentAtoms, showToast, lang]);

  const handleInvertEnantiomer = useCallback(() => {
    if (atoms.length < 2) return;
    updateCurrentAtoms(invertEnantiomer(atoms));
    showToast(t(lang, 'invertedEnantiomerToast'));
  }, [atoms, updateCurrentAtoms, showToast, lang]);

  const handleDisplaceAlongMode = useCallback(
    (modeIdx: number, sign: 1 | -1) => {
      const mode = dataset.modes[modeIdx];
      if (!mode || mode.displacements.length === 0) return;
      const next = displaceAlongMode(atoms, mode.displacements, sign * 0.25);
      setModePlaying(false);
      updateCurrentAtoms(next);
      showToast(`${t(lang, 'tsFixerAppliedToast')} (${sign > 0 ? '+' : '−'}0.25 Å)`);
    },
    [dataset.modes, atoms, updateCurrentAtoms, showToast, lang]
  );

  // ── 3D Kabsch Superposition & RMSD across open tabs ─────────────────────
  const [overlayProjectId, setOverlayProjectId] = useState<string | null>(null);
  const [overlayHeavyOnly, setOverlayHeavyOnly] = useState(false);
  const [overlayColor, setOverlayColor] = useState('#06b6d4');

  useEffect(() => {
    if (!overlayProjectId) return;
    if (overlayProjectId === activeProjectId || !projects.some((p) => p.id === overlayProjectId)) {
      setOverlayProjectId(null);
    }
  }, [overlayProjectId, activeProjectId, projects]);

  const otherProjects = useMemo(
    () =>
      projects
        .filter((p) => p.id !== activeProjectId)
        .map((p) => ({ id: p.id, name: p.name })),
    [projects, activeProjectId]
  );

  const overlayResult = useMemo(() => {
    if (!overlayProjectId || overlayProjectId === activeProjectId) return null;
    const doc = projectStore.current.get(overlayProjectId);
    if (!doc) return null;
    const frames = doc.dataset.frames;
    const mobileAtoms = frames[Math.min(doc.frameIndex, Math.max(0, frames.length - 1))]?.atoms ?? [];
    if (mobileAtoms.length < 3 || atoms.length < 3) return null;
    const kabsch = computeKabschOverlay(atoms, mobileAtoms, overlayHeavyOnly);
    if (!kabsch) return null;
    const pair = classifyMolecularPair(atoms, mobileAtoms, overlayHeavyOnly, customBonds, doc.customBonds);
    return {
      ...kabsch,
      relation: pair.relation,
      mirrorRmsd: pair.mirrorRmsd,
    };
  }, [overlayProjectId, activeProjectId, atoms, customBonds, overlayHeavyOnly, projects]);

  // ── Smooth interactive 360° dihedral wheel drag & selected-bond twist ───
  const dihedralDragBaseRef = useRef<Atom[] | null>(null);

  const handleDihedralDragStart = useCallback(() => {
    pushHistory();
    setDirty(true);
    dihedralDragBaseRef.current = atoms.map((a) => ({ ...a }));
  }, [pushHistory, atoms]);

  const handleDihedralDragMove = useCallback(
    (m: Measurement, valueDeg: number) => {
      if (m.kind !== 'dihedral' || m.atoms.length !== 4) return;
      const base = dihedralDragBaseRef.current ?? atoms;
      const next = setDihedralAngle(
        base,
        customBonds,
        m.atoms[0],
        m.atoms[1],
        m.atoms[2],
        m.atoms[3],
        valueDeg
      );
      applyAtomsRaw(next);
    },
    [atoms, customBonds, applyAtomsRaw]
  );

  const handleDihedralDragEnd = useCallback(() => {
    dihedralDragBaseRef.current = null;
  }, []);

  const handleRotateSelectedBond = useCallback(
    (deltaDeg: number) => {
      if (selectedAtoms.length !== 2) return;
      const next = rotateFragmentAroundBond(atoms, customBonds, selectedAtoms[0], selectedAtoms[1], deltaDeg);
      updateCurrentAtoms(next);
    },
    [selectedAtoms, atoms, customBonds, updateCurrentAtoms]
  );

  const uffReqIdRef = useRef(0);
  const uffContextRef = useRef({ activeProjectId: '', frameIndex: 0, atoms: [] as Atom[] });
  uffContextRef.current = { activeProjectId, frameIndex, atoms };

  const handleOptimizeUff = useCallback(() => {
    if (atoms.length < 2) return;
    const reqId = ++uffReqIdRef.current;
    const originProjectId = activeProjectId;
    const originFrameIndex = frameIndex;
    const originAtoms = atoms;
    const frozenList = frozenAtoms.length > 0 ? [...frozenAtoms] : undefined;
    void runUffInWorker(atoms, activeBonds ?? undefined, 420, frozenList).then((res) => {
      const cur = uffContextRef.current;
      if (
        reqId !== uffReqIdRef.current ||
        cur.activeProjectId !== originProjectId ||
        cur.frameIndex !== originFrameIndex ||
        cur.atoms !== originAtoms
      ) {
        return;
      }
      updateCurrentAtoms(res.atoms);
      showToast(`${t(lang, 'optimizedToast')} (${res.iterations} iters)`);
    });
  }, [atoms, activeBonds, frozenAtoms, activeProjectId, frameIndex, updateCurrentAtoms, showToast, lang]);

  const handleNewTab = useCallback(() => {
    setShowWelcomeOverlay(false);
    const blank: ChemDataset = {
      id: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: t(lang, 'newMoleculeName'),
      source: 'xyz',
      frames: [{ label: 'Frame 1', atoms: [] }],
      modes: [],
      excitedStates: [],
      summary: { formula: '', charge: 0, multiplicity: 1 },
    };
    addProjectTab(docFromDataset(blank, 0));
    setToolMode('add');
    setActiveView('viewer');
  }, [lang, addProjectTab]);

  const handleNewMolecule = useCallback(() => {
    const blank: ChemDataset = {
      id: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: t(lang, 'newMoleculeName'),
      source: 'xyz',
      frames: [{ label: 'Frame 1', atoms: [] }],
      modes: [],
      excitedStates: [],
      summary: { formula: '', charge: 0, multiplicity: 1 },
    };
    addProjectTab(docFromDataset(blank, 0));
    setShowWelcomeOverlay(true);
    setToolMode('orbit');
    setActiveView('viewer');
  }, [lang, addProjectTab]);

  /** Removes a project tab from the bar and store, switching to a neighbor if needed. */
  const removeProjectTab = useCallback(
    (id: string) => {
      setProjects((prev) => {
        const idx = prev.findIndex((p) => p.id === id);
        if (idx < 0) return prev;
        const next = prev.filter((p) => p.id !== id);
        projectStore.current.delete(id);
        // If we closed the active tab, switch to a neighbor.
        if (id === activeProjectId && next.length > 0) {
          const neighbor = next[Math.min(idx, next.length - 1)];
          const doc = projectStore.current.get(neighbor.id);
          if (doc) activateDoc(doc);
        }
        return next;
      });
    },
    [activeProjectId, activateDoc]
  );

  /** Actually removes a project tab, resetting to a blank tab if it was the last one. */
  const finalizeCloseProjectTab = useCallback(
    (id: string) => {
      if (projects.length <= 1) {
        const blank = {
          id: 'new',
          name: t(lang, 'newMoleculeName'),
          source: 'xyz' as const,
          frames: [{ label: 'Frame 1', atoms: [] }],
          modes: [],
          excitedStates: [],
          summary: { formula: '', charge: 0, multiplicity: 1 },
        };
        removeProjectTab(id);
        addProjectTab(docFromDataset(blank, 0));
        setToolMode('add');
        setActiveView('viewer');
        return;
      }
      removeProjectTab(id);
    },
    [projects.length, lang, removeProjectTab, addProjectTab]
  );

  /** Closes a project tab; opens the styled unsaved-changes modal only if dirty. */
  const handleCloseProjectTab = useCallback(
    (id: string) => {
      const meta = projects.find((p) => p.id === id);
      if (!meta) return;
      const doc = projectStore.current.get(id);
      const isDirty = Boolean(meta.dirty || doc?.dirty);
      if (isDirty) {
        setClosePromptTarget(id);
        return;
      }
      finalizeCloseProjectTab(id);
    },
    [projects, finalizeCloseProjectTab]
  );

  const exportDocXyz = useCallback((doc: ProjectDoc) => {
    const f = doc.dataset.frames[Math.min(doc.frameIndex, Math.max(0, doc.dataset.frames.length - 1))];
    const docAtoms = f?.atoms ?? [];
    const text =
      doc.dataset.frames.length > 1
        ? doc.dataset.frames
            .map((fr, i) =>
              formatXyz(
                fr.atoms,
                `${doc.dataset.name} — ${fr.label ?? `Frame ${i + 1}`}${fr.energy !== undefined ? ` E = ${fr.energy.toFixed(6)}` : ''}`
              )
            )
            .join('')
        : formatXyz(docAtoms, doc.dataset.name);
    const blob = new Blob([text], { type: 'chemical/x-xyz;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.dataset.name.replace(/[^a-z0-9-_]+/gi, '_')}.xyz`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }, []);

  const handleExportXyz = useCallback(() => {
    const text =
      dataset.frames.length > 1
        ? dataset.frames
            .map((f, i) =>
              formatXyz(
                f.atoms,
                `${dataset.name} — ${f.label ?? `Frame ${i + 1}`}${f.energy !== undefined ? ` E = ${f.energy.toFixed(6)}` : ''}`
              )
            )
            .join('')
        : formatXyz(atoms, dataset.name);
    const blob = new Blob([text], { type: 'chemical/x-xyz;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dataset.name.replace(/[^a-z0-9-_]+/gi, '_')}.xyz`;
    a.click();
    setDirty(false);
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }, [atoms, dataset.frames, dataset.name]);

  const handleEditMeasurementValue = useCallback(
    (m: Measurement, value: number) => {
      if (!Number.isFinite(value)) return;
      if (m.kind === 'distance' && m.atoms.length === 2) {
        updateCurrentAtoms(setBondDistance(atoms, customBonds, m.atoms[0], m.atoms[1], value));
      } else if (m.kind === 'angle' && m.atoms.length === 3) {
        updateCurrentAtoms(setBondAngle(atoms, customBonds, m.atoms[0], m.atoms[1], m.atoms[2], value));
      } else if (m.kind === 'dihedral' && m.atoms.length === 4) {
        updateCurrentAtoms(setDihedralAngle(atoms, customBonds, m.atoms[0], m.atoms[1], m.atoms[2], m.atoms[3], value));
      }
    },
    [atoms, customBonds, updateCurrentAtoms]
  );

  const handleExportPng = useCallback(
    (opts: ExportOptions) => {
      const dataUrl = viewportRef.current?.exportPng(opts);
      if (!dataUrl) return;
      const blob = dataUrlToPngBlobWithMeta(dataUrl, {
        v: 1,
        app: 'Eigenblick',
        name: dataset.name,
        atoms,
        customBonds,
        settings,
        projection,
        camera: viewportRef.current?.getCameraPose() ?? null,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `eigenblick-${dataset.name.replace(/[^a-z0-9-_]+/gi, '_')}-${opts.scale}x.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    [dataset.name, atoms, customBonds, settings, projection]
  );

  const handleOpenInRadicraft = useCallback(() => {
    if (atoms.length === 0) return;
    const bonds = customBonds ?? inferBonds(atoms);
    const mol = formatMolV2000(atoms, bonds, dataset.name || 'Eigenblick');
    const bytes = new TextEncoder().encode(mol);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    const b64url = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
    const targetUrl = `https://lboujon.github.io/Radicraft/#open-mol=${b64url}`;
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
    showToast(lang === 'es' ? 'Abriendo molécula en Radicraft…' : 'Opening molecule in Radicraft…');
  }, [atoms, customBonds, dataset.name, lang, showToast]);

  const handleCopyPng = useCallback(
    async (opts: ExportOptions) => {
      const dataUrl = viewportRef.current?.exportPng(opts);
      if (!dataUrl) return;
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        if (navigator.clipboard && 'write' in navigator.clipboard && typeof ClipboardItem !== 'undefined') {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          showToast(t(lang, 'copiedPngToast'));
          return;
        }
        showToast(t(lang, 'copyPngUnsupportedToast'), true);
      } catch {
        showToast(t(lang, 'copyPngUnsupportedToast'), true);
      }
    },
    [lang, showToast]
  );

  const handleToggleOfflineMode = useCallback(() => {
    setOfflineMode((prev) => {
      const next = !prev;
      showToast(t(lang, next ? 'offlineModeOnToast' : 'offlineModeOffToast'));
      return next;
    });
  }, [lang, showToast]);

  const handleChangeShortcut = useCallback((action: ShortcutAction, key: string) => {
    setShortcuts((prev) => rebindShortcut(prev, action, key));
  }, []);

  const handleResetShortcuts = useCallback(() => {
    setShortcuts({ ...DEFAULT_SHORTCUTS });
    showToast(t(lang, 'scResetToast'));
  }, [lang, showToast]);

  const handleExportGif = useCallback(
    (mode: GifExportMode) => {
      showToast(t(lang, 'gifGenerating'));
      window.setTimeout(() => {
        try {
          const traj = mode === 'trajectory' ? dataset.frames.map((f) => f.atoms) : undefined;
          const bytes = viewportRef.current?.exportGif(mode, traj);
          if (!bytes) return;
          const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: 'image/gif' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `eigenblick-${mode}.gif`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
          showToast(String(err), true);
        }
      }, 40);
    },
    [dataset.frames, lang, showToast]
  );

  const activeProjectIdRef = useRef(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  const surfaceReqIdRef = useRef(0);

  const handleSelectMo = useCallback(
    async (moIdx: number, gridSize = 28) => {
      if (!dataset.orbitalBasis) return;
      const reqId = ++surfaceReqIdRef.current;
      const originProjectId = activeProjectId;
      const basis = dataset.orbitalBasis;
      try {
        const cube = await runMoInWorker(basis, atoms, moIdx, gridSize);
        if (reqId !== surfaceReqIdRef.current || activeProjectIdRef.current !== originProjectId) return;
        setDataset((prev) => ({ ...prev, cube }));
        handleChangeSettings({
          showIso: true,
          isoValue: Math.min(0.08, Math.max(0.02, cube.maxAbs * 0.2)),
        });
        const tag = formatMoTag(moIdx, basis.homoIndex, basis.mos);
        showToast(`${t(lang, 'moReadyToast')}: ${tag}`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    },
    [dataset.orbitalBasis, atoms, activeProjectId, handleChangeSettings, showToast, lang]
  );

  const computeAndApplyEsp = useCallback(
    async (gridSize: number, mode: EspDisplayMode) => {
      const reqId = ++surfaceReqIdRef.current;
      const originProjectId = activeProjectId;
      try {
        if (mode === 'mapped') {
          const useExactRho = Boolean(dataset.orbitalBasis && dataset.orbitalBasis.mos.length > 0);
          if (useExactRho) {
            showToast(
              lang === 'es'
                ? `Calculando ESP cuántico (${gridSize}³)…`
                : `Computing exact QM ESP (${gridSize}³)…`
            );
          }
          const cube = useExactRho
            ? await runEspExactInWorker(dataset.orbitalBasis!, atoms, gridSize, 0.002)
            : evaluateEspMappedGrid(atoms, gridSize);
          if (reqId !== surfaceReqIdRef.current || activeProjectIdRef.current !== originProjectId) return;
          setDataset((prev) => ({ ...prev, cube }));
          handleChangeSettings({
            espDisplayMode: 'mapped',
            showIso: true,
            isoValue: useExactRho ? 0.002 : 0.26,
          });
        } else {
          const cube = evaluateEspGrid(atoms, gridSize);
          setDataset((prev) => ({ ...prev, cube }));
          const nextIso =
            cube.maxAbs > 0 ? Math.max(0.005, Number((cube.maxAbs * 0.25).toFixed(4))) : 0.02;
          handleChangeSettings({
            espDisplayMode: 'lobes',
            showIso: true,
            isoValue: nextIso,
          });
        }
        showToast(t(lang, 'espReadyToast'));
      } catch (err) {
        if (err instanceof Error && err.message === 'ESP_SUPERSEDED') return;
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    },
    [dataset.orbitalBasis, atoms, activeProjectId, handleChangeSettings, showToast, lang]
  );

  const handleAttachBasisFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseQuantumFile(file.name, text);
        if (!parsed.orbitalBasis || parsed.orbitalBasis.mos.length === 0) {
          throw new Error('No orbital basis or MO coefficients found in file.');
        }
        const basisAtoms = parsed.frames[0]?.atoms ?? [];
        if (basisAtoms.length > 0 && atoms.length > 0) {
          if (basisAtoms.length !== atoms.length) {
            throw new Error(
              lang === 'es'
                ? `Incompatibilidad de átomos: la base tiene ${basisAtoms.length} átomos y la molécula activa tiene ${atoms.length}.`
                : `Atom count mismatch: basis file has ${basisAtoms.length} atoms vs ${atoms.length} in active molecule.`,
            );
          }
          for (let idx = 0; idx < atoms.length; idx += 1) {
            if (basisAtoms[idx].element !== atoms[idx].element) {
              throw new Error(
                lang === 'es'
                  ? `Orden de átomos incompatible en índice ${idx + 1} (${basisAtoms[idx].element} vs ${atoms[idx].element}).`
                  : `Atom order mismatch at index ${idx + 1} (${basisAtoms[idx].element} vs ${atoms[idx].element}).`,
              );
            }
          }
        }

        let maxCoordDiff = 0;
        if (basisAtoms.length === atoms.length) {
          for (let idx = 0; idx < atoms.length; idx += 1) {
            const d = Math.hypot(
              basisAtoms[idx].x - atoms[idx].x,
              basisAtoms[idx].y - atoms[idx].y,
              basisAtoms[idx].z - atoms[idx].z,
            );
            if (d > maxCoordDiff) maxCoordDiff = d;
          }
        }

        const hasEcp = basisAtoms.some((a) => a.effectiveZ !== undefined);
        setDataset((prev) => ({
          ...prev,
          orbitalBasis: parsed.orbitalBasis,
          ...(hasEcp && basisAtoms.length === atoms.length
            ? {
                frames: prev.frames.map((fr) =>
                  fr.atoms.length === basisAtoms.length
                    ? {
                        ...fr,
                        atoms: fr.atoms.map((a, ai) =>
                          basisAtoms[ai].effectiveZ !== undefined
                            ? { ...a, effectiveZ: basisAtoms[ai].effectiveZ }
                            : a,
                        ),
                      }
                    : fr,
                ),
              }
            : {}),
        }));

        if (maxCoordDiff > 0.05) {
          showToast(
            lang === 'es'
              ? `${t(lang, 'theodoreBasisAttachedToast')}: ${file.name} (aviso: orientación/geometría difiere ${maxCoordDiff.toFixed(2)} Å)`
              : `${t(lang, 'theodoreBasisAttachedToast')}: ${file.name} (warning: coordinates differ by ${maxCoordDiff.toFixed(2)} Å — check Standard vs Input orientation)`,
            true,
          );
        } else {
          showToast(`${t(lang, 'theodoreBasisAttachedToast')}: ${file.name}`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    },
    [atoms, lang, showToast]
  );

  const handleEvaluateEsp = useCallback(
    (gridSize: number, modeOverride?: EspDisplayMode, forceRecompute = false) => {
      const mode = modeOverride ?? settings.espDisplayMode;
      const isShowingEsp =
        settings.showIso &&
        (dataset.cube?.kind === 'esp-mapped' ||
          dataset.cube?.kind === 'esp-lobes' ||
          Boolean(dataset.cube?.title.startsWith('ESP')));
      const matchesMode =
        (mode === 'mapped' && dataset.cube?.kind === 'esp-mapped') ||
        (mode === 'lobes' && dataset.cube?.kind === 'esp-lobes');
      if (!forceRecompute && isShowingEsp && matchesMode) {
        handleChangeSettings({ showIso: false });
        return;
      }
      computeAndApplyEsp(gridSize, mode);
    },
    [settings.espDisplayMode, settings.showIso, dataset.cube, handleChangeSettings, computeAndApplyEsp]
  );

  const handleChangeEspMode = useCallback(
    (mode: EspDisplayMode, gridSize: number) => {
      handleChangeSettings({ espDisplayMode: mode });
      const isShowingEsp =
        settings.showIso &&
        (dataset.cube?.kind === 'esp-mapped' ||
          dataset.cube?.kind === 'esp-lobes' ||
          Boolean(dataset.cube?.title.startsWith('ESP')));
      if (isShowingEsp && atoms.length > 0) {
        computeAndApplyEsp(gridSize, mode);
      }
    },
    [handleChangeSettings, settings.showIso, dataset.cube, atoms.length, computeAndApplyEsp]
  );

  const handleEvaluateElf = useCallback(
    async (gridSize = 28, forceRecompute = false) => {
      if (!dataset.orbitalBasis) return;
      if (!forceRecompute && settings.showIso && dataset.cube?.kind === 'elf' && dataset.cube.nx === gridSize) {
        handleChangeSettings({ showIso: false, showElfSlice: false });
        return;
      }
      if (!forceRecompute && !settings.showIso && dataset.cube?.kind === 'elf' && dataset.cube.nx === gridSize) {
        handleChangeSettings({ showIso: true });
        return;
      }
      showToast(t(lang, 'elfComputingToast'));
      try {
        const cube = await runElfInWorker(dataset.orbitalBasis, atoms, gridSize);
        setDataset((prev) => ({ ...prev, cube }));
        handleChangeSettings({
          showIso: true,
          isoValue: 0.8,
          elfColorMode: 'basins',
        });
        showToast(t(lang, 'elfReadyToast'));
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    },
    [dataset.orbitalBasis, dataset.cube?.kind, dataset.cube?.nx, settings.showIso, atoms, handleChangeSettings, showToast, lang]
  );

  const handleLoadElfBasinCube = useCallback(
    async (file: File) => {
      const currentCube = dataset.cube;
      if (!currentCube || currentCube.kind !== 'elf') return;
      try {
        const text = await file.text();
        const basinCube = parseCubeVolume(text, file.name);
        const elfBasinData = classifyElfBasinCube(atoms, currentCube, basinCube);
        setDataset((prev) => {
          if (!prev.cube || prev.cube.kind !== 'elf') return prev;
          const elfBasinSummary = prev.cube.elfDensityData
            ? summarizeExternalElfBasinCube(atoms, prev.cube, basinCube, elfBasinData, prev.cube.elfDensityData)
            : prev.cube.elfBasinSummary;
          return {
            ...prev,
            cube: {
              ...prev.cube,
              elfBasinData,
              elfBasinSource: 'cube',
              elfBasinSummary,
            },
          };
        });
        handleChangeSettings({ elfColorMode: 'basins', showIso: true });
        showToast(`${t(lang, 'elfBasinsLoaded')}: ${file.name}`);
      } catch (err) {
        showToast(
          `${t(lang, 'elfBasinError')}: ${err instanceof Error ? err.message : String(err)}`,
          true
        );
      }
    },
    [dataset.cube, atoms, handleChangeSettings, showToast, lang]
  );

  const handleExportElfCube = useCallback(() => {
    const currentCube = dataset.cube;
    if (!currentCube) return;
    const text = formatCubeFile(currentCube);
    const base = (dataset.name || 'molecule')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'molecule';
    const fileName = `${base}_${currentCube.kind === 'elf' ? 'elf' : 'vol'}.cube`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`${t(lang, 'elfExportedToast')}: ${fileName}`);
  }, [dataset.cube, dataset.name, showToast, lang]);

  const handleExportBackup = useCallback(() => {
    const payload = {
      app: 'eigenblick',
      version: 1,
      exportedAt: new Date().toISOString(),
      prefs: {
        lang,
        themeMode,
        customThemes,
        uiScale,
        energyUnit,
        projection,
        offlineMode,
        pinnedElements,
        autoAdjustH,
        outputPreset: settings.outputPreset,
        canvasBgId: settings.canvasBgId,
        canvasBgOverride: settings.canvasBgOverride,
        showAxes: settings.showAxes,
        showGrid: settings.showGrid,
        showPartialBonds: settings.showPartialBonds,
        showHBonds: settings.showHBonds,
        sphereQuality: settings.sphereQuality,
        espDisplayMode: settings.espDisplayMode,
        depthCueing: settings.depthCueing,
        studioShadows: settings.studioShadows,
        renderPixelRatio: settings.renderPixelRatio,
        viewportAspect: settings.viewportAspect,
        defaultPngScale: settings.defaultPngScale,
        shortcuts,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eigenblick-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
    showToast(t(lang, 'backupExportedToast'));
  }, [lang, themeMode, customThemes, uiScale, energyUnit, projection, offlineMode, pinnedElements, autoAdjustH, settings, shortcuts, showToast]);

  const handleImportBackup = useCallback(
    (jsonText: string) => {
      try {
        const parsed = JSON.parse(jsonText) as { app?: string; prefs?: Record<string, unknown> };
        if (!parsed || typeof parsed !== 'object' || !parsed.prefs || typeof parsed.prefs !== 'object') {
          showToast(t(lang, 'backupInvalidToast'), true);
          return;
        }
        const p = parsed.prefs;
        if (p.lang === 'en' || p.lang === 'es') setLang(p.lang);
        if (p.themeMode === 'dark' || p.themeMode === 'light' || p.themeMode === 'system') {
          setThemeMode(p.themeMode);
        }
        if (p.customThemes && typeof p.customThemes === 'object') {
          const ct = p.customThemes as Partial<CustomThemes>;
          setCustomThemes({
            dark: ct.dark && typeof ct.dark === 'object' ? ct.dark : {},
            light: ct.light && typeof ct.light === 'object' ? ct.light : {},
          });
        }
        if (typeof p.uiScale === 'number' && p.uiScale >= 85 && p.uiScale <= 145) {
          setUiScale(p.uiScale);
        }
        if (p.energyUnit === 'kcal' || p.energyUnit === 'kj' || p.energyUnit === 'hartree' || p.energyUnit === 'ev') {
          setEnergyUnit(p.energyUnit);
        }
        if (p.projection === 'perspective' || p.projection === 'orthographic') {
          setProjection(p.projection);
        }
        if (typeof p.offlineMode === 'boolean') setOfflineMode(p.offlineMode);
        if (typeof p.autoAdjustH === 'boolean') setAutoAdjustH(p.autoAdjustH);
        if (Array.isArray(p.pinnedElements) && p.pinnedElements.every((x) => typeof x === 'string')) {
          if (p.pinnedElements.length > 0) setPinnedElements(p.pinnedElements);
        }
        setSettings((prev) => ({
          ...prev,
          outputPreset:
            typeof p.outputPreset === 'string' && p.outputPreset in OUTPUT_PRESETS
              ? (p.outputPreset as OutputPresetId)
              : prev.outputPreset,
          canvasBgId:
            typeof p.canvasBgId === 'string' && (p.canvasBgId === 'custom' || p.canvasBgId in CANVAS_BGS)
              ? (p.canvasBgId as CanvasBgId)
              : prev.canvasBgId,
          canvasBgOverride:
            typeof p.canvasBgOverride === 'string' ? p.canvasBgOverride : prev.canvasBgOverride,
          showAxes: typeof p.showAxes === 'boolean' ? p.showAxes : prev.showAxes,
          showGrid: typeof p.showGrid === 'boolean' ? p.showGrid : prev.showGrid,
          showPartialBonds:
            typeof p.showPartialBonds === 'boolean' ? p.showPartialBonds : prev.showPartialBonds,
          showHBonds:
            typeof p.showHBonds === 'boolean' ? p.showHBonds : prev.showHBonds,
          sphereQuality:
            p.sphereQuality === 'low' || p.sphereQuality === 'medium' || p.sphereQuality === 'high'
              ? p.sphereQuality
              : prev.sphereQuality,
          espDisplayMode:
            p.espDisplayMode === 'mapped' || p.espDisplayMode === 'lobes'
              ? p.espDisplayMode
              : prev.espDisplayMode,
          depthCueing: typeof p.depthCueing === 'boolean' ? p.depthCueing : prev.depthCueing,
          studioShadows: typeof p.studioShadows === 'boolean' ? p.studioShadows : prev.studioShadows,
          renderPixelRatio:
            p.renderPixelRatio === 'auto' || p.renderPixelRatio === 1 || p.renderPixelRatio === 1.5 || p.renderPixelRatio === 2
              ? p.renderPixelRatio
              : prev.renderPixelRatio,
          viewportAspect:
            p.viewportAspect === 'free' || p.viewportAspect === '16:9' || p.viewportAspect === '4:3' || p.viewportAspect === '1:1'
              ? p.viewportAspect
              : prev.viewportAspect,
          defaultPngScale:
            p.defaultPngScale === 2 || p.defaultPngScale === 3 || p.defaultPngScale === 4
              ? p.defaultPngScale
              : prev.defaultPngScale,
        }));
        if (p.shortcuts && typeof p.shortcuts === 'object') {
          setShortcuts(sanitizeShortcutMap(p.shortcuts));
        }
        showToast(t(lang, 'backupImportedToast'));
      } catch {
        showToast(t(lang, 'backupInvalidToast'), true);
      }
    },
    [lang, showToast]
  );

  const handleResetDefaults = useCallback(() => {
    setLang('es');
    setThemeMode('light');
    setCustomThemes({ dark: {}, light: {} });
    setUiScale(100);
    setEnergyUnit('kcal');
    setProjection('perspective');
    setOfflineMode(false);
    setShortcuts({ ...DEFAULT_SHORTCUTS });
    setSettings(INITIAL_SETTINGS);
  }, []);

  return (
    <div className={`app theme-${effectiveTheme}`}>
      <TopBar
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'es' : 'en'))}
        effectiveTheme={effectiveTheme}
        onToggleTheme={() => setThemeMode(effectiveTheme === 'dark' ? 'light' : 'dark')}
        uiScale={uiScale}
        onChangeUiScale={setUiScale}
        activeView={activeView}
        onChangeActiveView={setActiveView}
        onNewMolecule={handleNewMolecule}
        onOpenImport={() => setImportOpen(true)}
        onOpenCompChem={() => setCompChemOpen(true)}
        onOpenFile={handleOpenFile}
        onExportPng={handleExportPng}
        onCopyPng={(opts) => void handleCopyPng(opts)}
        onExportGif={handleExportGif}
        onExportXyz={handleExportXyz}
        onOpenInRadicraft={handleOpenInRadicraft}
        defaultPngScale={
          settings.defaultPngScale ??
          (OUTPUT_PRESETS[settings.outputPreset] ?? OUTPUT_PRESETS.standard).recommendedPngScale
        }
        hasModes={dataset.modes.length > 0 && activeMode !== null}
        hasTrajectory={dataset.frames.length > 1}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        leftOpen={leftOpen}
        onToggleLeft={() => setLeftOpen((o) => !o)}
        rightOpen={rightOpen}
        onToggleRight={() => setRightOpen((o) => !o)}
        leftToggleShortcut={formatShortcutKey(shortcuts.toggleLeftPanel)}
        rightToggleShortcut={formatShortcutKey(shortcuts.toggleRightPanel)}
        offlineMode={offlineMode}
        onToggleOfflineMode={handleToggleOfflineMode}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <div className="workspace">
        <div className={`viewer-stage-wrap ${activeView !== 'viewer' ? 'is-hidden-view' : ''}`}>
            {leftOpen ? (
              <LeftToolsSidebar
                lang={lang}
                atoms={atoms}
                cube={dataset.cube ?? null}
                toolMode={toolMode}
                onChangeToolMode={(m) => {
                  if (m !== 'orbit' && m !== 'pan') setShowWelcomeOverlay(false);
                  setToolMode(m);
                  setBondStartAtom(null);
                  if (m !== 'add') setActiveFragment(null);
                  if (m !== 'select' && m !== 'orbit') setSelectedAtoms([]);
                }}
                bondToolKind={bondToolKind}
                onChangeBondToolKind={setBondToolKind}
                activeElement={activeElement}
                onChangeActiveElement={setActiveElement}
                pinnedElements={pinnedElements}
                onTogglePinElement={handleTogglePinElement}
                selectedCount={selectedAtoms.length}
                selectedAtoms={selectedAtoms}
                frozenCount={frozenAtoms.length}
                onToggleFreezeSelected={handleToggleFreezeSelected}
                onClearFrozen={() => setFrozenAtoms([])}
                activeFragment={activeFragment}
                onSelectFragment={setActiveFragment}
                customFragments={customFragments}
                onSaveCustomFragment={handleSaveCustomFragment}
                onDeleteCustomFragment={handleDeleteCustomFragment}
                onReplaceSelectedElement={handleReplaceSelectedElement}
                onDeleteSelected={handleDeleteSelected}
                onClearSelection={() => setSelectedAtoms([])}
                onAutoH={handleAutoH}
                autoAdjustH={autoAdjustH}
                onToggleAutoAdjustH={() => setAutoAdjustH((v) => !v)}
                onOptimizeUff={handleOptimizeUff}
                onCenterMolecule={() => viewportRef.current?.fitView()}
                onAlignPrincipalAxes={handleAlignPrincipalAxes}
                onInvertEnantiomer={handleInvertEnantiomer}
                settings={settings}
                onChangeSettings={handleChangeSettings}
                onSelectOutputPreset={handleSelectOutputPreset}
                onSelectCanvasBg={handleSelectCanvasBg}
                onSelectPreset={handleSelectPreset}
                customPresets={customOutputPresets}
                activeCustomPresetId={activeCustomPresetId}
                onSaveCustomPreset={handleSaveCustomPreset}
                onApplyCustomPreset={handleApplyCustomPreset}
                onDeleteCustomPreset={handleDeleteCustomPreset}
                onCollapse={() => setLeftOpen(false)}
                collapseShortcut={formatShortcutKey(shortcuts.toggleLeftPanel)}
                dipoleDebye={dataset.summary.dipoleDebye}
                hasDipoleVector={Boolean(dataset.summary.dipoleVector)}
                valenceWarnings={valenceWarnings}
                onFocusAtom={handleFocusAtom}
                onRotateSelectedBond={handleRotateSelectedBond}
                onLoadElfBasinCube={handleLoadElfBasinCube}
                onExportElfCube={handleExportElfCube}
              />
            ) : (
              <button
                type="button"
                className="sidebar-expand-rail left"
                onClick={() => setLeftOpen(true)}
                title={
                  shortcuts.toggleLeftPanel
                    ? `${t(lang, 'expandPanel')} (${formatShortcutKey(shortcuts.toggleLeftPanel)})`
                    : t(lang, 'expandPanel')
                }
              >
                <ChevronRight size={15} />
              </button>
            )}

            <main className="center-stage">
              <Viewport3D
                ref={viewportRef}
                lang={lang}
                effectiveTheme={effectiveTheme}
                accentColor={palette.accent}
                atoms={atoms}
                overlayAtoms={overlayResult?.alignedAtoms ?? null}
                overlayColor={overlayColor}
                bondsOverride={activeBonds}
                dipoleVector={dataset.summary.dipoleVector}
                cube={dataset.cube ?? null}
                orbitalBasis={dataset.orbitalBasis}
                fitKey={dataset.id}
                settings={settings}
                toolMode={toolMode}
                activeElement={activeElement}
                activeFragmentLabel={
                  activeFragment
                    ? resolveFragmentTemplate(activeFragment, customFragments)?.label ?? null
                    : null
                }
                selectedAtoms={selectedAtoms}
                frozenAtoms={frozenAtoms}
                measurements={measurements}
                activeMode={activeMode}
                modePlaying={modePlaying}
                projection={projection}
                onChangeProjection={setProjection}
                onChangeToolMode={(m) => {
                  if (m !== 'orbit' && m !== 'pan') setShowWelcomeOverlay(false);
                  setToolMode(m);
                  setBondStartAtom(null);
                  if (m !== 'add') setActiveFragment(null);
                  if (m !== 'select' && m !== 'orbit') setSelectedAtoms([]);
                }}
                onAtomClick={handleAtomClick}
                onAtomsMoveEnd={handleAtomsMoveEnd}
                onAddAtomEmpty={handleAddAtomEmpty}
                onBoxSelectEnd={handleBoxSelectEnd}
                onDropFile={handleOpenFile}
                onDropFiles={handleOpenFiles}
                onLoadDemo={handleLoadDemo}
                onStartBuilding={handleStartBuilding}
                onOpenImport={() => setImportOpen(true)}
                onContextReplaceElement={handleContextReplaceElement}
                onContextAttachAtom={handleContextAttachAtom}
                onContextToggleFreeze={handleContextToggleFreeze}
                onContextSelectAtom={handleContextSelectAtom}
                onContextDeleteAtom={handleContextDeleteAtom}
                onContextPasteXyz={handleContextPasteXyz}
                onAutoH={handleAutoH}
                onOptimizeUff={handleOptimizeUff}
                onAlignPrincipalAxes={handleAlignPrincipalAxes}
                showEmptyOverlay={showWelcomeOverlay}
              />

              <BottomDrawer
                lang={lang}
                dataset={dataset}
                open={drawerOpen}
                onToggleOpen={() => setDrawerOpen((o) => !o)}
                tab={drawerTab}
                onChangeTab={setDrawerTab}
                frameIndex={frameIndex}
                onSelectFrame={(i) => { setTrajPlaying(false); setFrameIndex(i); setCustomBonds(null); }}
                trajPlaying={trajPlaying}
                onToggleTrajPlay={() => setTrajPlaying((p) => !p)}
                energyUnit={energyUnit}
                onChangeEnergyUnit={setEnergyUnit}
                activeModeIndex={activeModeIndex}
                onSelectMode={(idx) => { setActiveModeIndex(idx); setModePlaying(idx !== null); }}
                selectedAtoms={selectedAtoms}
                onSelectAtom={(idx) => {
                  setSelectedAtoms([idx]);
                  viewportRef.current?.focusAtom(idx);
                }}
                onSelectMo={(moIdx) => void handleSelectMo(moIdx, 28)}
                onAttachBasisFile={handleAttachBasisFile}
                onOpenChartExport={setChartExportCtx}
                onNotify={(msg) => showToast(msg)}
              />

              {projectTabsOpen ? (
                <SessionTabBar
                  lang={lang}
                  tabs={projects.map((p) => ({ id: p.id, title: p.name, dirty: p.dirty }))}
                  activeId={activeProjectId}
                  atomCount={atoms.length}
                  dirty={dirty}
                  onSelect={(id) => {
                    const doc = projectStore.current.get(id);
                    if (doc) {
                      setShowWelcomeOverlay(false);
                      activateDoc(doc);
                    }
                  }}
                  onAdd={handleNewTab}
                  onClose={handleCloseProjectTab}
                  onRename={handleRenameProjectTab}
                  onCollapse={() => setProjectTabsOpen(false)}
                />
              ) : (
                <button
                  type="button"
                  className="project-tabs-expand-rail"
                  onClick={() => setProjectTabsOpen(true)}
                  title={t(lang, 'expandPanel')}
                >
                  <ChevronUp size={15} />
                </button>
              )}
            </main>

            {rightOpen ? (
              <RightInfoSidebar
                lang={lang}
                dataset={dataset}
                atoms={atoms}
                customBonds={activeBonds}
                frameIndex={frameIndex}
                onFocusAtom={handleFocusAtom}
                onSelectFrame={(i) => { setTrajPlaying(false); setFrameIndex(i); setCustomBonds(null); }}
                activeModeIndex={activeModeIndex}
                modePlaying={modePlaying}
                onSelectMode={(idx) => { setActiveModeIndex(idx); setModePlaying(idx !== null); }}
                onToggleModePlay={() => setModePlaying((p) => !p)}
                energyUnit={energyUnit}
                settings={settings}
                onChangeSettings={handleChangeSettings}
                measurements={measurements}
                onToggleMeasurement={(id) =>
                  setMeasurements((ms) => ms.map((m) => (m.id === id ? { ...m, visible: !m.visible } : m)))
                }
                onEditMeasurementValue={handleEditMeasurementValue}
                onDeleteMeasurement={(id) =>
                  setMeasurements((ms) => ms.filter((m) => m.id !== id))
                }
                onClearMeasurements={() => { setMeasurements([]); setSelectedAtoms([]); }}
                onDihedralDragStart={handleDihedralDragStart}
                onDihedralDragMove={handleDihedralDragMove}
                onDihedralDragEnd={handleDihedralDragEnd}
                otherProjects={otherProjects}
                overlayProjectId={overlayProjectId}
                overlayHeavyOnly={overlayHeavyOnly}
                overlayColor={overlayColor}
                overlayStats={
                  overlayResult
                    ? {
                        rmsd: overlayResult.rmsd,
                        maxDeviation: overlayResult.maxDeviation,
                        matchedCount: overlayResult.matchedCount,
                        relation: overlayResult.relation,
                        mirrorRmsd: overlayResult.mirrorRmsd,
                      }
                    : null
                }
                onSelectOverlayProject={setOverlayProjectId}
                onToggleOverlayHeavyOnly={setOverlayHeavyOnly}
                onChangeOverlayColor={setOverlayColor}
                onSelectMo={handleSelectMo}
                onEvaluateEsp={handleEvaluateEsp}
                onEvaluateElf={handleEvaluateElf}
                onChangeEspMode={handleChangeEspMode}
                onDisplaceAlongMode={handleDisplaceAlongMode}
                onNotify={(msg) => showToast(msg)}
                onCollapse={() => setRightOpen(false)}
                collapseShortcut={formatShortcutKey(shortcuts.toggleRightPanel)}
              />
            ) : (
              <button
                type="button"
                className="sidebar-expand-rail right"
                onClick={() => setRightOpen(true)}
                title={
                  shortcuts.toggleRightPanel
                    ? `${t(lang, 'expandPanel')} (${formatShortcutKey(shortcuts.toggleRightPanel)})`
                    : t(lang, 'expandPanel')
                }
              >
                <ChevronLeft size={15} />
              </button>
            )}
        </div>

        {activeView === 'log' && (
          <div className="log-view-stage">
            <LogAnalysisView
              lang={lang}
              dataset={dataset}
              frameIndex={frameIndex}
              energyUnit={energyUnit}
              onChangeEnergyUnit={setEnergyUnit}
              onOpenChartExport={setChartExportCtx}
              onOpenTableExport={setTableExportSpec}
              allProjects={projects
                .map((p) => {
                  if (p.id === activeProjectId) {
                    return { id: p.id, name: dataset.name, dataset };
                  }
                  const stored = projectStore.current.get(p.id);
                  return stored ? { id: p.id, name: stored.name, dataset: stored.dataset } : null;
                })
                .filter((x): x is { id: string; name: string; dataset: ChemDataset } => x !== null)}
              activeProjectId={activeProjectId}
              onSwitchProject={(id) => {
                const doc = projectStore.current.get(id);
                if (doc) activateDoc(doc);
              }}
              onUpdateAtoms={(next) => {
                updateCurrentAtoms(next);
                showToast(t(lang, 'xyzAppliedToast'));
              }}
              onJumpToFrame={(i) => {
                setFrameIndex(i);
                setCustomBonds(null);
                setActiveView('viewer');
              }}
              onJumpToMode={(idx) => {
                setActiveModeIndex(idx);
                setModePlaying(true);
                setActiveView('viewer');
              }}
              onNotify={(msg) => showToast(msg)}
            />
          </div>
        )}
      </div>


      {toast && (
        <div className={`toast ${toast.startsWith('!') ? 'toast-error' : ''}`}>
          {toast.startsWith('!') ? toast.slice(1) : toast}
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        lang={lang}
        onChangeLang={setLang}
        themeMode={themeMode}
        onChangeThemeMode={setThemeMode}
        customThemes={customThemes}
        onChangeCustomThemes={setCustomThemes}
        uiScale={uiScale}
        onChangeUiScale={setUiScale}
        settings={settings}
        onChangeSettings={handleChangeSettings}
        onSelectOutputPreset={handleSelectOutputPreset}
        onSelectCanvasBg={handleSelectCanvasBg}
        onSelectPreset={handleSelectPreset}
        customPresets={customOutputPresets}
        activeCustomPresetId={activeCustomPresetId}
        onSaveCustomPreset={handleSaveCustomPreset}
        onApplyCustomPreset={handleApplyCustomPreset}
        onDeleteCustomPreset={handleDeleteCustomPreset}
        projection={projection}
        onChangeProjection={setProjection}
        energyUnit={energyUnit}
        onChangeEnergyUnit={setEnergyUnit}
        offlineMode={offlineMode}
        onChangeOfflineMode={setOfflineMode}
        shortcuts={shortcuts}
        onChangeShortcut={handleChangeShortcut}
        onResetShortcuts={handleResetShortcuts}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetDefaults={handleResetDefaults}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        lang={lang}
        shortcuts={shortcuts}
        onChangeShortcut={handleChangeShortcut}
        onResetShortcuts={handleResetShortcuts}
      />

      <CompChemModal
        open={compChemOpen}
        onClose={() => setCompChemOpen(false)}
        lang={lang}
        atoms={atoms}
        title={dataset.name}
        defaultCharge={dataset.summary.charge ?? 0}
        defaultMult={dataset.summary.multiplicity ?? 1}
        frozenAtoms={frozenAtoms}
        measurements={measurements}
        onNotify={(msg) => showToast(msg)}
      />

      <ImportMoleculeModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        lang={lang}
        offlineMode={offlineMode}
        hasExistingAtoms={atoms.length > 0}
        onImported={handleImportedMolecule}
      />

      <ChartExportModal
        open={chartExportCtx !== null}
        onClose={() => setChartExportCtx(null)}
        lang={lang}
        context={chartExportCtx}
        defaultEnergyUnit={energyUnit}
        onNotify={(msg) => showToast(msg)}
      />

      <TableExportModal
        spec={tableExportSpec}
        lang={lang}
        onClose={() => setTableExportSpec(null)}
        onNotify={(msg) => showToast(msg)}
      />

      {closePromptTarget !== null && (
        <div className="modal-backdrop" onMouseDown={() => setClosePromptTarget(null)}>
          <div className="confirm-modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
            <h3>{t(lang, 'unsavedTitle')}</h3>
            <p className="hint-text">{t(lang, 'unsavedDesc')}</p>
            <div className="confirm-actions">
              <button
                type="button"
                className="mini-btn exit-danger-btn"
                onClick={() => {
                  const target = closePromptTarget;
                  setClosePromptTarget(null);
                  if (target === 'app') {
                    const w = window as unknown as { eigenblickDesktop?: { confirmClose?: () => void } };
                    w.eigenblickDesktop?.confirmClose?.();
                  } else {
                    finalizeCloseProjectTab(target);
                  }
                }}
              >
                {t(lang, 'exitWithoutSaving')}
              </button>
              <div className="cc-footer-right">
                <button type="button" className="mini-btn" onClick={() => setClosePromptTarget(null)}>
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={async () => {
                    const target = closePromptTarget;
                    if (target === 'app') {
                      const w = window as unknown as {
                        eigenblickDesktop?: {
                          saveAndClose?: (p: { xyz: string; fileName: string }) => Promise<boolean>;
                        };
                      };
                      const xyz = formatXyz(atoms, dataset.name);
                      const fileName = `${dataset.name.replace(/[^a-z0-9-_]+/gi, '_') || 'eigenblick'}.xyz`;
                      const savedOk = await w.eigenblickDesktop?.saveAndClose?.({ xyz, fileName });
                      if (savedOk) setClosePromptTarget(null);
                    } else {
                      const doc = projectStore.current.get(target);
                      if (doc) {
                        exportDocXyz(doc);
                        if (target === activeProjectId) setDirty(false);
                      }
                      setClosePromptTarget(null);
                      finalizeCloseProjectTab(target);
                    }
                  }}
                >
                  {t(lang, 'saveAndExit')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
