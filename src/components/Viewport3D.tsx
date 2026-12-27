import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Activity, Atom as AtomIcon, FolderOpen, Hand, Maximize2, Orbit, TrendingUp, Upload, Waves } from 'lucide-react';
import { DEMOS, type DemoEntry } from '../demos';
import { t } from '../i18n';
import { MoleculeScene, type SelectionBoxRect } from '../renderer/MoleculeScene';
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
  ProjectedLabel,
  RenderSettings,
  ToolMode,
  Vec3,
  VibrationalMode,
} from '../types';

export interface Viewport3DHandle {
  exportPng: (opts: ExportOptions) => string | null;
  exportGif: (mode: GifExportMode, trajFrames?: Atom[][]) => Uint8Array | null;
  fitView: () => void;
}

interface Viewport3DProps {
  lang: Lang;
  effectiveTheme: 'dark' | 'light';
  accentColor: string;
  atoms: Atom[];
  bondsOverride: Bond[] | null;
  dipoleVector?: Vec3;
  cube: CubeVolume | null;
  fitKey: string;
  settings: RenderSettings;
  toolMode: ToolMode;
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
  onLoadDemo?: (demoId: DemoEntry['id']) => void;
  onStartBuilding?: () => void;
  showEmptyOverlay?: boolean;
}

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    lang,
    effectiveTheme,
    accentColor,
    atoms,
    bondsOverride,
    dipoleVector,
    cube,
    fitKey,
    settings,
    toolMode,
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
    onLoadDemo,
    onStartBuilding,
    showEmptyOverlay = false,
  },
  ref
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const emptyFileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneRef = useRef<MoleculeScene | null>(null);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);
  const [boxRect, setBoxRect] = useState<SelectionBoxRect | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const lastFitKeyRef = useRef('');

  const callbacksRef = useRef({ onAtomClick, onAtomsMoveEnd, onAddAtomEmpty, onBoxSelectEnd });
  callbacksRef.current = { onAtomClick, onAtomsMoveEnd, onAddAtomEmpty, onBoxSelectEnd };

  useImperativeHandle(ref, () => ({
    exportPng: (opts: ExportOptions) => sceneRef.current?.exportPng(opts) ?? null,
    exportGif: (mode: GifExportMode, trajFrames?: Atom[][]) => sceneRef.current?.exportGif(mode, trajFrames) ?? null,
    fitView: () => sceneRef.current?.setCameraAxis('fit'),
  }));

  useEffect(() => {
    if (!hostRef.current) return;
    const scene = new MoleculeScene(hostRef.current, settings, effectiveTheme, {
      onAtomClick: (idx, shiftKey, direction) => callbacksRef.current.onAtomClick(idx, shiftKey, direction),
      onAtomsMoveEnd: (updates) => callbacksRef.current.onAtomsMoveEnd(updates),
      onAddAtomEmpty: (pos, direction) => callbacksRef.current.onAddAtomEmpty(pos, direction),
      onBoxSelectRect: (rect) => setBoxRect(rect),
      onBoxSelectEnd: (indices, additive) => callbacksRef.current.onBoxSelectEnd(indices, additive),
      onProjectedLabels: (next) => setLabels(next),
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const shouldFit = lastFitKeyRef.current !== fitKey;
    lastFitKeyRef.current = fitKey;
    sceneRef.current?.setGeometry(atoms, dipoleVector, shouldFit, bondsOverride);
  }, [atoms, bondsOverride, dipoleVector, fitKey]);

  useEffect(() => {
    sceneRef.current?.setCube(cube);
  }, [cube]);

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

  return (
    <div
      className={`viewport-wrap ${isLightViewport ? 'vp-light' : 'vp-dark'}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onDropFile(file);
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
              title={`${t(lang, 'toolPan')} (7)`}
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
        <button
          type="button"
          className={projection === 'perspective' ? 'active' : ''}
          onClick={() => onChangeProjection('perspective')}
        >
          {t(lang, 'perspective')}
        </button>
        <button
          type="button"
          className={projection === 'orthographic' ? 'active' : ''}
          onClick={() => onChangeProjection('orthographic')}
        >
          {t(lang, 'orthographic')}
        </button>
      </div>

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
                          : 'demoCubeDesc';
                    const Icon = demo.id === 'sn2' ? Activity : demo.id === 'scan' ? TrendingUp : Waves;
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

      <div className="viewport-hint">
        <span>{atoms.length} {t(lang, 'atomsCount')}</span>
        <span>•</span>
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
