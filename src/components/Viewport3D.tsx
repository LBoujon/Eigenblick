import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Atom as AtomIcon,
  ClipboardPaste,
  Compass,
  Crosshair,
  FolderOpen,
  Globe,
  Hand,
  Maximize2,
  Orbit,
  PlusCircle,
  Ruler,
  Snowflake,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  Waves,
} from 'lucide-react';
import { getElement, resolveAtomicCharges } from '../chemistry/elements';
import { HARTREE_TO_KCAL } from '../chemistry/units';
import { DEMOS, type DemoEntry } from '../demos';
import { t } from '../i18n';
import {
  MoleculeScene,
  type SceneContextMenuInfo,
  type SelectionBoxRect,
} from '../renderer/MoleculeScene';
import { resolveCanvasBgHex } from '../renderer/presets';
import type {
  Atom,
  Bond,
  CameraProjection,
  CubeVolume,
  ExportOptions,
  GifExportMode,
  Lang,
  Measurement,
  OrbitalBasis,
  ProjectedLabel,
  RenderSettings,
  ToolMode,
  Vec3,
  VibrationalMode,
} from '../types';

export interface CameraPose {
  pos: Vec3;
  target: Vec3;
  up: Vec3;
  zoom?: number;
}

export interface Viewport3DHandle {
  exportPng: (opts: ExportOptions) => string | null;
  exportGif: (mode: GifExportMode, trajFrames?: Atom[][]) => Uint8Array | null;
  fitView: () => void;
  focusAtom: (idx: number) => void;
  getCameraPose: () => CameraPose | null;
  setCameraPose: (pose: CameraPose) => void;
}

interface Viewport3DProps {
  lang: Lang;
  effectiveTheme: 'dark' | 'light';
  accentColor: string;
  atoms: Atom[];
  bondsOverride: Bond[] | null;
  overlayAtoms?: Atom[] | null;
  overlayColor?: string;
  dipoleVector?: Vec3;
  cube: CubeVolume | null;
  orbitalBasis?: OrbitalBasis;
  fitKey: string;
  settings: RenderSettings;
  toolMode: ToolMode;
  activeElement: string;
  activeFragmentLabel?: string | null;
  selectedAtoms: number[];
  frozenAtoms: number[];
  measurements: Measurement[];
  activeMode: VibrationalMode | null;
  modePlaying: boolean;
  projection: CameraProjection;
  onChangeProjection: (p: CameraProjection) => void;
  onChangeToolMode?: (m: ToolMode) => void;
  onAtomClick: (idx: number, shiftKey: boolean, direction?: Vec3) => void;
  onAtomsMoveEnd: (updates: { idx: number; pos: Vec3 }[]) => void;
  onAddAtomEmpty: (pos: Vec3, direction?: Vec3) => void;
  onBoxSelectEnd: (indices: number[], additive: boolean) => void;
  onDropFile: (file: File) => void;
  onDropFiles?: (files: File[]) => void;
  onLoadDemo?: (demoId: DemoEntry['id']) => void;
  onStartBuilding?: () => void;
  onOpenImport?: () => void;
  onContextReplaceElement?: (atomIdx: number, el: string) => void;
  onContextAttachAtom?: (atomIdx: number) => void;
  onContextToggleFreeze?: (atomIdx: number) => void;
  onContextSelectAtom?: (atomIdx: number) => void;
  onContextDeleteAtom?: (atomIdx: number) => void;
  onContextPasteXyz?: () => void;
  onAutoH?: () => void;
  onOptimizeUff?: () => void;
  onAlignPrincipalAxes?: () => void;
  showEmptyOverlay?: boolean;
}

const CTX_QUICK_ELEMENTS = ['C', 'H', 'N', 'O', 'S', 'F', 'Cl'];

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    lang,
    effectiveTheme,
    accentColor,
    atoms,
    bondsOverride,
    overlayAtoms = null,
    overlayColor = '#06b6d4',
    dipoleVector,
    cube,
    orbitalBasis,
    fitKey,
    settings,
    toolMode,
    activeElement,
    activeFragmentLabel,
    selectedAtoms,
    frozenAtoms,
    measurements,
    activeMode,
    modePlaying,
    projection,
    onChangeProjection,
    onChangeToolMode,
    onAtomClick,
    onAtomsMoveEnd,
    onAddAtomEmpty,
    onBoxSelectEnd,
    onDropFile,
    onDropFiles,
    onLoadDemo,
    onStartBuilding,
    onOpenImport,
    onContextReplaceElement,
    onContextAttachAtom,
    onContextToggleFreeze,
    onContextSelectAtom,
    onContextDeleteAtom,
    onContextPasteXyz,
    onAutoH,
    onOptimizeUff,
    onAlignPrincipalAxes,
    showEmptyOverlay = false,
  },
  ref
) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const ctxMenuRef = useRef<HTMLDivElement | null>(null);
  const emptyFileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneRef = useRef<MoleculeScene | null>(null);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const [boxRect, setBoxRect] = useState<SelectionBoxRect | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<SceneContextMenuInfo | null>(null);
  const [cameraSlots, setCameraSlots] = useState<Array<CameraPose | null>>([null, null, null]);
  const [liveEspRange, setLiveEspRange] = useState<[number, number] | null>(null);
  const [liveEspExtrema, setLiveEspExtrema] = useState<[number, number] | null>(null);
  const lastFitKeyRef = useRef('');

  const callbacksRef = useRef({ onAtomClick, onAtomsMoveEnd, onAddAtomEmpty, onBoxSelectEnd });
  callbacksRef.current = { onAtomClick, onAtomsMoveEnd, onAddAtomEmpty, onBoxSelectEnd };

  useImperativeHandle(ref, () => ({
    exportPng: (opts: ExportOptions) => sceneRef.current?.exportPng(opts) ?? null,
    exportGif: (mode: GifExportMode, trajFrames?: Atom[][]) => sceneRef.current?.exportGif(mode, trajFrames) ?? null,
    fitView: () => sceneRef.current?.setCameraAxis('fit'),
    focusAtom: (idx: number) => sceneRef.current?.focusAtom(idx),
    getCameraPose: () => sceneRef.current?.getCameraPose() ?? null,
    setCameraPose: (pose: CameraPose) => sceneRef.current?.setCameraPose(pose),
  }));

  useEffect(() => {
    if (!hostRef.current) return;
    const scene = new MoleculeScene(hostRef.current, settings, effectiveTheme, {
      onAtomClick: (idx, shiftKey, direction) => {
        setCtxMenu(null);
        callbacksRef.current.onAtomClick(idx, shiftKey, direction);
      },
      onAtomsMoveEnd: (updates) => callbacksRef.current.onAtomsMoveEnd(updates),
      onAddAtomEmpty: (pos, direction) => {
        setCtxMenu(null);
        callbacksRef.current.onAddAtomEmpty(pos, direction);
      },
      onBoxSelectRect: (rect) => setBoxRect(rect),
      onBoxSelectEnd: (indices, additive) => callbacksRef.current.onBoxSelectEnd(indices, additive),
      onProjectedLabels: (next) => setLabels(next),
      onContextMenu: (info) => setCtxMenu(info),
      onCameraStart: () => setCtxMenu(null),
      onEspRangeChange: (range, extrema) => {
        setLiveEspRange(range);
        setLiveEspExtrema(extrema ?? null);
      },
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dismiss context menu on outside click or Escape
  useEffect(() => {
    if (!ctxMenu) return;
    const onDown = (e: MouseEvent) => {
      if (ctxMenuRef.current && !ctxMenuRef.current.contains(e.target as Node)) {
        setCtxMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  useEffect(() => {
    sceneRef.current?.setTheme(effectiveTheme);
  }, [effectiveTheme]);

  useEffect(() => {
    sceneRef.current?.refreshAccent();
  }, [accentColor]);

  useEffect(() => {
    sceneRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    sceneRef.current?.setToolMode(toolMode);
  }, [toolMode]);

  useEffect(() => {
    sceneRef.current?.setOrbitalBasis(orbitalBasis ?? null);
  }, [orbitalBasis]);

  useEffect(() => {
    setLiveEspRange(null);
    sceneRef.current?.setCube(cube);
  }, [cube]);

  useEffect(() => {
    const shouldFit = lastFitKeyRef.current !== fitKey;
    lastFitKeyRef.current = fitKey;
    sceneRef.current?.setGeometry(atoms, dipoleVector, shouldFit, bondsOverride);
  }, [atoms, bondsOverride, dipoleVector, fitKey]);

  useEffect(() => {
    sceneRef.current?.setOverlayAtoms(overlayAtoms, overlayColor);
  }, [overlayAtoms, overlayColor]);

  useEffect(() => {
    sceneRef.current?.setSelectedAtoms(selectedAtoms);
  }, [selectedAtoms]);

  useEffect(() => {
    sceneRef.current?.setFrozenAtoms(frozenAtoms);
  }, [frozenAtoms]);

  useEffect(() => {
    sceneRef.current?.setMeasurements(measurements);
  }, [measurements]);

  useEffect(() => {
    sceneRef.current?.setVibrationalMode(activeMode, modePlaying);
  }, [activeMode, modePlaying]);

  useEffect(() => {
    sceneRef.current?.setProjection(projection);
  }, [projection]);

  const isLightViewport = (() => {
    const hex = resolveCanvasBgHex(settings.canvasBgId, settings.canvasBgOverride).replace('#', '');
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55;
    }
    return effectiveTheme === 'light';
  })();

  const toolHintText =
    toolMode === 'add' && activeFragmentLabel
      ? `${activeFragmentLabel} — ${t(lang, 'fragmentHint')}`
      : t(
          lang,
          toolMode === 'orbit' ? 'orbitHint'
            : toolMode === 'pan' ? 'panHint'
              : toolMode === 'move' ? 'moveHint'
                : toolMode === 'add' ? 'addHint'
                  : toolMode === 'bond' ? 'bondHint'
                    : toolMode === 'delete' ? 'deleteHint'
                      : 'clickAtomsHint'
        );

  // Clamp context menu coordinates inside viewport bounds
  const ctxPos = (() => {
    if (!ctxMenu) return null;
    const w = wrapRef.current?.clientWidth ?? 800;
    const h = wrapRef.current?.clientHeight ?? 600;
    const menuW = 228;
    const menuH = ctxMenu.atomIndex !== null ? 276 : 210;
    return {
      left: Math.max(8, Math.min(ctxMenu.x, w - menuW - 8)),
      top: Math.max(8, Math.min(ctxMenu.y, h - menuH - 8)),
    };
  })();

  const ctxAtom =
    ctxMenu && ctxMenu.atomIndex !== null && atoms[ctxMenu.atomIndex]
      ? atoms[ctxMenu.atomIndex]
      : null;
  const ctxAtomElInfo = ctxAtom ? getElement(ctxAtom.element) : null;
  const ctxAtomFrozen =
    ctxMenu && ctxMenu.atomIndex !== null ? frozenAtoms.includes(ctxMenu.atomIndex) : false;

  const chargeLegend = useMemo(() => {
    if (!settings.colorByCharge || atoms.length === 0) return null;
    const { charges, isEstimated } = resolveAtomicCharges(atoms, bondsOverride ?? undefined);
    let maxAbs = 0.15;
    for (const q of charges) {
      const a = Math.abs(q);
      if (a > maxAbs) maxAbs = a;
    }
    return { maxAbs, isEstimated };
  }, [settings.colorByCharge, atoms, bondsOverride]);

  const aspectClass =
    settings.viewportAspect === '16:9'
      ? 'vp-aspect-16-9'
      : settings.viewportAspect === '4:3'
        ? 'vp-aspect-4-3'
        : settings.viewportAspect === '1:1'
          ? 'vp-aspect-1-1'
          : '';

  return (
    <div
      ref={wrapRef}
      className={`viewport-wrap ${isLightViewport ? 'vp-light' : 'vp-dark'} ${aspectClass}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const dropped = Array.from(e.dataTransfer.files ?? []);
        if (dropped.length > 1 && onDropFiles) {
          onDropFiles(dropped);
        } else if (dropped[0]) {
          onDropFile(dropped[0]);
        }
      }}
    >
      <div ref={hostRef} className="viewport-canvas-host" />

      {/* Rectangular selection marquee box */}
      {boxRect && (
        <div
          className="selection-box"
          style={{
            left: `${boxRect.x}px`,
            top: `${boxRect.y}px`,
            width: `${boxRect.w}px`,
            height: `${boxRect.h}px`,
          }}
        />
      )}

      <div className="viewport-labels" aria-hidden="true">
        {labels.map((lbl) => (
          <div
            key={lbl.id}
            className={`vp-label vp-label-${lbl.kind}`}
            style={{ left: `${lbl.x}px`, top: `${lbl.y}px`, color: lbl.color }}
          >
            {lbl.text}
          </div>
        ))}
      </div>

      <div className="viewport-toolbar">
        {onChangeToolMode && (
          <>
            <button
              type="button"
              className={toolMode === 'orbit' ? 'active' : ''}
              onClick={() => onChangeToolMode('orbit')}
              title={`${t(lang, 'toolOrbit')} (1)`}
            >
              <Orbit size={12} />
            </button>
            <button
              type="button"
              className={toolMode === 'pan' ? 'active' : ''}
              onClick={() => onChangeToolMode('pan')}
              title={`${t(lang, 'toolPan')} (2)`}
            >
              <Hand size={12} />
            </button>
            <span className="vt-sep" />
          </>
        )}
        <button type="button" onClick={() => sceneRef.current?.setCameraAxis('x')}>X</button>
        <button type="button" onClick={() => sceneRef.current?.setCameraAxis('y')}>Y</button>
        <button type="button" onClick={() => sceneRef.current?.setCameraAxis('z')}>Z</button>
        <button type="button" onClick={() => sceneRef.current?.setCameraAxis('fit')} title={t(lang, 'fitView')}>
          <Maximize2 size={12} />
        </button>
        <span className="vt-sep" />
        {[0, 1, 2].map((slot) => {
          const saved = cameraSlots[slot];
          return (
            <button
              key={slot}
              type="button"
              className={saved ? 'active' : ''}
              title={
                saved
                  ? (lang === 'es'
                    ? `Vista ${slot + 1}: clic restaura · Shift+clic sobrescribe · Alt+clic borra`
                    : `View ${slot + 1}: click restores · Shift+click overwrites · Alt+click clears`)
                  : (lang === 'es'
                    ? `Guardar vista de cámara ${slot + 1}`
                    : `Save camera view ${slot + 1}`)
              }
              onClick={(e) => {
                if (e.altKey && saved) {
                  setCameraSlots((prev) => prev.map((v, i) => (i === slot ? null : v)));
                  return;
                }
                if (!saved || e.shiftKey) {
                  const pose = sceneRef.current?.getCameraPose() ?? null;
                  if (pose) setCameraSlots((prev) => prev.map((v, i) => (i === slot ? pose : v)));
                } else {
                  sceneRef.current?.setCameraPose(saved);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const pose = sceneRef.current?.getCameraPose() ?? null;
                if (pose) setCameraSlots((prev) => prev.map((v, i) => (i === slot ? pose : v)));
              }}
            >
              V{slot + 1}
            </button>
          );
        })}
        {onAlignPrincipalAxes && atoms.length >= 2 && (
          <button
            type="button"
            onClick={onAlignPrincipalAxes}
            title={t(lang, 'alignPrincipalAxes')}
          >
            <Compass size={12} />
          </button>
        )}
        <span className="vt-sep" />
        <button
          type="button"
          className={projection === 'perspective' ? 'active' : ''}
          onClick={() => onChangeProjection('perspective')}
          title={`${t(lang, 'perspective')} (O)`}
        >
          {t(lang, 'perspective')}
        </button>
        <button
          type="button"
          className={projection === 'orthographic' ? 'active' : ''}
          onClick={() => onChangeProjection('orthographic')}
          title={`${t(lang, 'orthographic')} (O)`}
        >
          {t(lang, 'orthographic')}
        </button>
        {onOptimizeUff && atoms.length >= 2 && (
          <>
            <span className="vt-sep" />
            <button
              type="button"
              className="vp-optimize-btn"
              onClick={onOptimizeUff}
              title={`${t(lang, 'optimizeUff')} (Shift+U)`}
            >
              <Sparkles size={12} />
              <span>{t(lang, 'optimizeShort')}</span>
            </button>
          </>
        )}
      </div>

      {/* Right-click contextual menu (solid surface, zero backdrop-filter over WebGL) */}
      {ctxMenu && ctxPos && (
        <div
          ref={ctxMenuRef}
          className="vp-context-menu"
          role="menu"
          style={{ left: `${ctxPos.left}px`, top: `${ctxPos.top}px` }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {ctxAtom && ctxMenu.atomIndex !== null && ctxAtomElInfo ? (
            <>
              <div className="ctx-head">
                <span className="ctx-el-dot" style={{ background: ctxAtomElInfo.cpkColor }} />
                <strong>
                  {ctxAtom.element}
                  {ctxMenu.atomIndex + 1}
                </strong>
                <span className="ctx-meta">
                  · {lang === 'es' ? ctxAtomElInfo.nameEs : ctxAtomElInfo.name}
                </span>
              </div>

              <div className="ctx-section-label">{t(lang, 'ctxChangeElement')}</div>
              <div className="ctx-el-row">
                {CTX_QUICK_ELEMENTS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    className={`ctx-el-btn ${ctxAtom.element === sym ? 'active' : ''}`}
                    onClick={() => {
                      onContextReplaceElement?.(ctxMenu.atomIndex!, sym);
                      setCtxMenu(null);
                    }}
                  >
                    {sym}
                  </button>
                ))}
              </div>

              <div className="ctx-divider" />

              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  onContextAttachAtom?.(ctxMenu.atomIndex!);
                  setCtxMenu(null);
                }}
              >
                <PlusCircle size={14} />
                <span>
                  {t(lang, 'ctxAttach')} {activeFragmentLabel ?? activeElement}
                </span>
              </button>

              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  onContextToggleFreeze?.(ctxMenu.atomIndex!);
                  setCtxMenu(null);
                }}
              >
                <Snowflake size={14} />
                <span>{ctxAtomFrozen ? t(lang, 'ctxUnfreeze') : t(lang, 'ctxFreeze')}</span>
              </button>

              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  onContextSelectAtom?.(ctxMenu.atomIndex!);
                  setCtxMenu(null);
                }}
              >
                <Ruler size={14} />
                <span>{t(lang, 'ctxMeasure')}</span>
              </button>

              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  sceneRef.current?.focusAtom(ctxMenu.atomIndex!);
                  setCtxMenu(null);
                }}
              >
                <Crosshair size={14} />
                <span>{t(lang, 'ctxFocusAtom')}</span>
              </button>

              <div className="ctx-divider" />

              <button
                type="button"
                className="ctx-item danger"
                onClick={() => {
                  onContextDeleteAtom?.(ctxMenu.atomIndex!);
                  setCtxMenu(null);
                }}
              >
                <Trash2 size={14} />
                <span>{t(lang, 'ctxDeleteAtom')}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="ctx-item"
                onClick={() => {
                  setCtxMenu(null);
                  onContextPasteXyz?.();
                }}
              >
                <ClipboardPaste size={14} />
                <span>{t(lang, 'ctxPasteXyz')}</span>
              </button>
              {onOpenImport && (
                <button
                  type="button"
                  className="ctx-item"
                  onClick={() => {
                    setCtxMenu(null);
                    onOpenImport();
                  }}
                >
                  <Globe size={14} />
                  <span>{t(lang, 'ctxImportMol')}</span>
                </button>
              )}
              {atoms.length > 0 && (
                <>
                  <div className="ctx-divider" />
                  <button
                    type="button"
                    className="ctx-item"
                    onClick={() => {
                      setCtxMenu(null);
                      onAutoH?.();
                    }}
                  >
                    <PlusCircle size={14} />
                    <span>{t(lang, 'autoH')}</span>
                  </button>
                  <button
                    type="button"
                    className="ctx-item"
                    onClick={() => {
                      setCtxMenu(null);
                      onOptimizeUff?.();
                    }}
                  >
                    <Sparkles size={14} />
                    <span>{t(lang, 'optimizeUff')}</span>
                  </button>
                  <button
                    type="button"
                    className="ctx-item"
                    onClick={() => {
                      setCtxMenu(null);
                      sceneRef.current?.setCameraAxis('fit');
                    }}
                  >
                    <Maximize2 size={14} />
                    <span>{t(lang, 'fitView')}</span>
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {showEmptyOverlay && atoms.length === 0 && !dragOver && (
        <div className="empty-stage-overlay">
          <div className="empty-card">
            <div className="empty-card-head">
              <h3>{t(lang, 'emptyTitle')}</h3>
              <p>{t(lang, 'emptySub')}</p>
            </div>
            <div className="empty-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={() => emptyFileInputRef.current?.click()}
              >
                <FolderOpen size={15} />
                <span>{t(lang, 'openFile')}</span>
              </button>
              {onOpenImport && (
                <button
                  type="button"
                  className="mini-btn empty-secondary-btn"
                  onClick={onOpenImport}
                >
                  <Globe size={15} />
                  <span>{t(lang, 'importTitle')}</span>
                </button>
              )}
              {onStartBuilding && (
                <button
                  type="button"
                  className="mini-btn empty-secondary-btn"
                  onClick={onStartBuilding}
                >
                  <AtomIcon size={15} />
                  <span>{t(lang, 'startBuilding')}</span>
                </button>
              )}
              <input
                ref={emptyFileInputRef}
                type="file"
                accept=".log,.out,.xyz,.cube,.cub,.mol,.sdf,.pdb,.cif,.molden,.fchk,.fch,.txt"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onDropFile(f);
                  e.target.value = '';
                }}
              />
            </div>
            {onLoadDemo && (
              <div className="empty-demos-section">
                <span className="empty-demos-label">{t(lang, 'quickDemos')}</span>
                <div className="empty-demo-grid">
                  {DEMOS.map((demo) => {
                    const descKey =
                      demo.id === 'sn2'
                        ? 'demoSn2Desc'
                        : demo.id === 'scan'
                          ? 'demoScanDesc'
                          : demo.id === 'elf'
                            ? 'demoElfDesc'
                            : demo.id === 'pna'
                              ? 'demoPnaDesc'
                              : 'demoCubeDesc';
                    const Icon = demo.id === 'sn2' ? Activity : demo.id === 'scan' ? TrendingUp : demo.id === 'elf' ? Sparkles : demo.id === 'pna' ? Activity : Waves;
                    return (
                      <button
                        key={demo.id}
                        type="button"
                        className="empty-demo-btn"
                        onClick={() => onLoadDemo(demo.id)}
                      >
                        <div className="empty-demo-title">
                          <Icon size={14} />
                          <span>{t(lang, demo.labelKey)}</span>
                        </div>
                        <span className="empty-demo-desc">{t(lang, descKey)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {cube && settings.showIso && (liveEspRange ?? cube.espColorRange) && (
        <div className="esp-colorbar" aria-label={t(lang, 'espLegendLabel')}>
          <div className="esp-colorbar-head">
            <span>{t(lang, 'espLegendLabel')}</span>
            <span className="mono-sm">a.u.</span>
          </div>
          <div className="esp-colorbar-bar" />
          <div className="esp-colorbar-ticks mono-sm">
            <span>{(liveEspRange ?? cube.espColorRange!)[0].toFixed(3)}</span>
            <span>0.000</span>
            <span>+{(liveEspRange ?? cube.espColorRange!)[1].toFixed(3)}</span>
          </div>
          {liveEspExtrema && (
            <div
              className="esp-colorbar-ticks mono-sm"
              style={{ opacity: 0.8, fontSize: '0.66rem', marginTop: 2 }}
              title={`V_s,min = ${(liveEspExtrema[0] * HARTREE_TO_KCAL).toFixed(1)} kcal/mol · V_s,max = ${(liveEspExtrema[1] * HARTREE_TO_KCAL).toFixed(1)} kcal/mol`}
            >
              <span>V<sub>s</sub>: {liveEspExtrema[0].toFixed(3)}</span>
              <span>{liveEspExtrema[1] >= 0 ? `+${liveEspExtrema[1].toFixed(3)}` : liveEspExtrema[1].toFixed(3)}</span>
            </div>
          )}
          <div className="esp-colorbar-note">
            {cube.espSource === 'qm-exact' || cube.title.includes('exact QM')
              ? t(lang, 'espExactQmNote')
              : cube.title.includes('exact ρ')
                ? (cube.title.includes('Pauling') ? t(lang, 'espExactRhoPaulingNote') : t(lang, 'espExactRhoPointNote'))
                : (cube.title.includes('Pauling') ? t(lang, 'espApproxPaulingNote') : t(lang, 'espApproxPointNote'))}
          </div>
        </div>
      )}

      {cube?.kind === 'elf' && (settings.showIso || settings.showElfSlice) && (
        <div className="esp-colorbar" aria-label={t(lang, 'elfLegendLabel')}>
          <div className="esp-colorbar-head">
            <span>{t(lang, 'elfLegendLabel')}</span>
            <span className="mono-sm">
              {settings.showIso ? `η = ${settings.isoValue.toFixed(2)}` : '0 – 1'}
            </span>
          </div>
          {settings.showElfSlice && (
            <>
              <div className={`esp-colorbar-bar elf-bar elf-bar-${settings.elfSlicePalette ?? 'rainbow'}`} />
              <div className="esp-colorbar-ticks mono-sm">
                <span>0.00</span>
                <span>0.50</span>
                <span>1.00</span>
              </div>
            </>
          )}
          {settings.showIso && settings.elfColorMode === 'basins' && (
            <div className="elf-basin-legend compact">
              <span><i className="elf-dot elf-dot-core" />{t(lang, 'elfBasinCore')}</span>
              <span><i className="elf-dot elf-dot-lone" />{t(lang, 'elfBasinLone')}</span>
              <span><i className="elf-dot elf-dot-bond" />{t(lang, 'elfBasinBond')}</span>
            </div>
          )}
        </div>
      )}

      {chargeLegend && !(settings.showIso && cube?.espColorRange) && !(cube?.kind === 'elf' && (settings.showIso || settings.showElfSlice)) && (
        <div className="esp-colorbar" aria-label={t(lang, 'chargeLegendLabel')}>
          <div className="esp-colorbar-head">
            <span>{t(lang, 'chargeLegendLabel')}</span>
            <span className="mono-sm">{chargeLegend.isEstimated ? 'q (est.)' : 'q (e)'}</span>
          </div>
          <div className="esp-colorbar-bar charge-bar" />
          <div className="esp-colorbar-ticks mono-sm">
            <span>-{chargeLegend.maxAbs.toFixed(2)}</span>
            <span>0.00</span>
            <span>+{chargeLegend.maxAbs.toFixed(2)}</span>
          </div>
        </div>
      )}

      <div className="viewport-hint">
        <span>{atoms.length} {t(lang, 'atomsCount')}</span>
        <span>·</span>
        <span>{toolHintText}</span>
      </div>

      {dragOver && (
        <div className="drop-overlay">
          <Upload size={26} />
          <span>{t(lang, 'dropOverlay')}</span>
        </div>
      )}
    </div>
  );
});
