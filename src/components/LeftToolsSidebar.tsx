import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  FlipHorizontal2,
  Link2,
  MousePointer2,
  Move,
  Orbit,
  PlusCircle,
  RotateCcw,
  RotateCw,
  Search,
  Snowflake,
  Sparkles,
  Trash2,
  Upload,
  X,
  Pin,
} from 'lucide-react';
import { getElement, searchElements } from '../chemistry/elements';
import {
  FRAGMENT_TEMPLATES,
  type CustomFragmentTemplate,
  type FragmentCategory,
} from '../chemistry/fragments';
import type { ValenceWarning } from '../chemistry/uffOptimizer';
import { t } from '../i18n';
import { NumericSlider } from './NumericSlider';
import { OutputPresetsGrid } from './OutputPresetsGrid';
import type { CustomOutputPreset } from '../renderer/customOutputPresets';
import {
  CANVAS_BG_ORDER,
  CANVAS_BGS,
  PRESET_ORDER,
  RENDER_PRESETS,
  resolveCanvasBgHex,
} from '../renderer/presets';
import type {
  Atom,
  BondToolKind,
  CanvasBgId,
  CubeVolume,
  Lang,
  OutputPresetId,
  RenderPresetId,
  RenderSettings,
  ToolMode,
} from '../types';

export const DEFAULT_PINNED_ELEMENTS = ['C', 'H', 'N', 'O', 'F', 'P', 'S', 'Cl', 'Br', 'I', 'Fe', 'Cu'];

interface LeftToolsSidebarProps {
  lang: Lang;
  atoms: Atom[];
  cube: CubeVolume | null;
  toolMode: ToolMode;
  onChangeToolMode: (m: ToolMode) => void;
  bondToolKind: BondToolKind;
  onChangeBondToolKind: (k: BondToolKind) => void;
  activeElement: string;
  onChangeActiveElement: (el: string) => void;
  pinnedElements: string[];
  onTogglePinElement: (el: string) => void;
  selectedCount: number;
  selectedAtoms?: number[];
  frozenCount: number;
  onToggleFreezeSelected: () => void;
  onClearFrozen: () => void;
  activeFragment: string | null;
  onSelectFragment: (id: string | null) => void;
  customFragments?: CustomFragmentTemplate[];
  onSaveCustomFragment?: (name: string) => void;
  onDeleteCustomFragment?: (id: string) => void;
  onReplaceSelectedElement: (el: string) => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
  onAutoH: () => void;
  autoAdjustH: boolean;
  onToggleAutoAdjustH: () => void;
  onOptimizeUff: () => void;
  onCenterMolecule: () => void;
  onAlignPrincipalAxes: () => void;
  onInvertEnantiomer: () => void;
  settings: RenderSettings;
  onChangeSettings: (patch: Partial<RenderSettings>) => void;
  onSelectOutputPreset: (op: OutputPresetId) => void;
  onSelectCanvasBg: (bg: CanvasBgId, customHex?: string) => void;
  onSelectPreset: (p: RenderPresetId) => void;
  customPresets: CustomOutputPreset[];
  activeCustomPresetId: string | null;
  onSaveCustomPreset: (name: string) => void;
  onApplyCustomPreset: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onCollapse: () => void;
  collapseShortcut?: string;
  dipoleDebye?: number;
  hasDipoleVector: boolean;
  valenceWarnings?: ValenceWarning[];
  onFocusAtom?: (idx: number) => void;
  onRotateSelectedBond?: (deltaDeg: number) => void;
  onLoadElfBasinCube?: (file: File) => void;
  onExportElfCube?: () => void;
}

export function LeftToolsSidebar({
  lang,
  atoms,
  cube,
  toolMode,
  onChangeToolMode,
  bondToolKind,
  onChangeBondToolKind,
  activeElement,
  onChangeActiveElement,
  pinnedElements,
  onTogglePinElement,
  selectedCount,
  selectedAtoms = [],
  frozenCount,
  onToggleFreezeSelected,
  onClearFrozen,
  activeFragment,
  onSelectFragment,
  customFragments = [],
  onSaveCustomFragment,
  onDeleteCustomFragment,
  onReplaceSelectedElement,
  onDeleteSelected,
  onClearSelection,
  onAutoH,
  autoAdjustH,
  onToggleAutoAdjustH,
  onOptimizeUff,
  onCenterMolecule,
  onAlignPrincipalAxes,
  onInvertEnantiomer,
  settings,
  onChangeSettings,
  onSelectOutputPreset,
  onSelectCanvasBg,
  onSelectPreset,
  customPresets,
  activeCustomPresetId,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
  onCollapse,
  collapseShortcut,
  dipoleDebye,
  hasDipoleVector,
  valenceWarnings = [],
  onFocusAtom,
  onRotateSelectedBond,
  onLoadElfBasinCube,
  onExportElfCube,
}: LeftToolsSidebarProps) {
  const basinInputRef = useRef<HTMLInputElement | null>(null);
  const [openSec, setOpenSec] = useState({
    tools: true,
    style: false,
    visual: false,
    orbital: true,
  });
  const [elQuery, setElQuery] = useState('');
  const [fragCategory, setFragCategory] = useState<FragmentCategory>('organic');
  const [customFragName, setCustomFragName] = useState('');
  const [geomMenuOpen, setGeomMenuOpen] = useState(false);
  const [dismissedWarnKey, setDismissedWarnKey] = useState('');
  const geomMenuRef = useRef<HTMLDivElement | null>(null);

  const visibleFragments = useMemo(
    () =>
      fragCategory === 'custom'
        ? customFragments
        : FRAGMENT_TEMPLATES.filter((fr) => fr.category === fragCategory),
    [fragCategory, customFragments]
  );

  const warnSignature = useMemo(
    () => valenceWarnings.map((w) => `${w.atomIndex}:${w.element}:${w.currentValence}`).join(','),
    [valenceWarnings]
  );
  const showValenceWarn = valenceWarnings.length > 0 && dismissedWarnKey !== warnSignature;

  useEffect(() => {
    if (!geomMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (geomMenuRef.current && !geomMenuRef.current.contains(e.target as Node)) {
        setGeomMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [geomMenuOpen]);

  const toggleSec = (k: keyof typeof openSec) =>
    setOpenSec((prev) => ({ ...prev, [k]: !prev[k] }));

  const searchHits = useMemo(() => searchElements(elQuery, 8), [elQuery]);
  const uniqueElements = Array.from(new Set(atoms.map((a) => a.element))).sort();
  const dipoleZero = !hasDipoleVector || (dipoleDebye !== undefined && Math.abs(dipoleDebye) < 0.02);

  const tools: {
    id: ToolMode;
    icon: typeof MousePointer2;
    labelKey: 'toolOrbit' | 'toolSelect' | 'toolMove' | 'toolAdd' | 'toolBond' | 'toolDelete';
  }[] = [
    { id: 'orbit', icon: Orbit, labelKey: 'toolOrbit' },
    { id: 'select', icon: MousePointer2, labelKey: 'toolSelect' },
    { id: 'move', icon: Move, labelKey: 'toolMove' },
    { id: 'add', icon: PlusCircle, labelKey: 'toolAdd' },
    { id: 'bond', icon: Link2, labelKey: 'toolBond' },
    { id: 'delete', icon: Trash2, labelKey: 'toolDelete' },
  ];

  const bondKinds: { id: BondToolKind; glyph: string; labelKey: 'bondSingle' | 'bondDouble' | 'bondTriple' | 'bondPartial' | 'bondRemove' }[] = [
    { id: 'single', glyph: '—', labelKey: 'bondSingle' },
    { id: 'double', glyph: '=', labelKey: 'bondDouble' },
    { id: 'triple', glyph: '≡', labelKey: 'bondTriple' },
    { id: 'partial', glyph: '⋯', labelKey: 'bondPartial' },
    { id: 'remove', glyph: '×', labelKey: 'bondRemove' },
  ];

  return (
    <aside className="sidebar sidebar-left">
      <div className="sidebar-head">
        <span>{t(lang, 'toolsPanel')}</span>
        <button
          type="button"
          className="icon-xs"
          onClick={onCollapse}
          title={collapseShortcut ? `${t(lang, 'collapsePanel')} (${collapseShortcut})` : t(lang, 'collapsePanel')}
        >
          <ChevronLeft size={15} />
        </button>
      </div>
      <div className="sidebar-scroll">
        {/* 3D Tools */}
        <section className="panel-section">
          <button type="button" className="section-toggle" onClick={() => toggleSec('tools')}>
            <span className="section-title">
              {t(lang, 'buildTools')}
            </span>
            {openSec.tools ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          {openSec.tools && (
            <div className="section-body">
              <div className="tool-grid-6">
                {tools.map(({ id, icon: Icon, labelKey }) => (
                  <button
                    key={id}
                    type="button"
                    className={`tool-btn ${toolMode === id ? 'active' : ''}`}
                    onClick={() => onChangeToolMode(id)}
                    title={t(lang, labelKey)}
                  >
                    <Icon size={15} />
                    <span>{t(lang, labelKey)}</span>
                  </button>
                ))}
              </div>

              {/* Contextual selection actions bar */}
              {selectedCount > 0 && (
                <div className="sel-bar">
                  <span className="sel-count">{selectedCount} {t(lang, 'selectedCount')}</span>
                  <div className="sel-actions">
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={onToggleFreezeSelected}
                      title={t(lang, 'freezeSelected')}
                    >
                      <Snowflake size={12} />
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => onReplaceSelectedElement(activeElement)}
                      title={`${t(lang, 'replaceSelected')} ${activeElement}`}
                    >
                      → {activeElement}
                    </button>
                    <button
                      type="button"
                      className="mini-btn danger-btn"
                      onClick={onDeleteSelected}
                      title={t(lang, 'deleteSelected')}
                    >
                      <Trash2 size={11} />
                    </button>
                    <button
                      type="button"
                      className="icon-xs"
                      onClick={onClearSelection}
                      title={t(lang, 'clearSelection')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              )}

              {selectedCount === 2 && onRotateSelectedBond && (
                <div className="sel-twist-bar" title={t(lang, 'twistBondHint')}>
                  <span className="sel-twist-label">{t(lang, 'twistBondLabel')}</span>
                  <div className="sel-twist-btns">
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => onRotateSelectedBond(-30)}
                      title="-30°"
                    >
                      <RotateCcw size={11} />
                      <span>30°</span>
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => onRotateSelectedBond(30)}
                      title="+30°"
                    >
                      <RotateCw size={11} />
                      <span>30°</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Contextual Bond Type Selector: shown only when Bond tool is active */}
              {toolMode === 'bond' && (
                <div className="bond-selector-block">
                  <div className="sub-label">{t(lang, 'bondOptions')}</div>
                  <div className="bond-kind-grid">
                    {bondKinds.map((bk) => (
                      <button
                        key={bk.id}
                        type="button"
                        className={`bond-kind-btn ${bondToolKind === bk.id ? 'active' : ''}`}
                        onClick={() => {
                          onChangeBondToolKind(bk.id);
                          onChangeToolMode('bond');
                        }}
                        title={t(lang, bk.labelKey)}
                      >
                        <span className="bond-glyph">{bk.glyph}</span>
                        <span>{t(lang, bk.labelKey)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Contextual Elements & Fragments: shown when Add tool is active or atoms are selected */}
              {(toolMode === 'add' || selectedCount > 0) && (
                <>
                  <div className="el-palette">
                    {pinnedElements.map((sym) => {
                      const isDefault = DEFAULT_PINNED_ELEMENTS.includes(sym);
                      return (
                        <div key={sym} className="el-btn-wrap">
                          <button
                            type="button"
                            className={`el-btn ${activeElement === sym && !activeFragment ? 'active' : ''}`}
                            onClick={() => {
                              onSelectFragment(null);
                              onChangeActiveElement(sym);
                              if (toolMode === 'orbit') onChangeToolMode('add');
                            }}
                            title={`${sym} — ${lang === 'es' ? getElement(sym).nameEs : getElement(sym).name}`}
                          >
                            {sym}
                          </button>
                          {!isDefault && (
                            <button
                              type="button"
                              className="el-unpin"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePinElement(sym);
                              }}
                              title={t(lang, 'unpinElement')}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Any-element Periodic Table Search & Pin */}
                  <div className="el-search-wrap">
                    <label className="el-search-box">
                      <Search size={13} />
                      <input
                        type="text"
                        value={elQuery}
                        onChange={(e) => setElQuery(e.target.value)}
                        placeholder={t(lang, 'searchElement')}
                      />
                      {elQuery && (
                        <button type="button" className="icon-xs" onClick={() => setElQuery('')}>
                          <X size={12} />
                        </button>
                      )}
                    </label>

                    {searchHits.length > 0 && (
                      <div className="el-search-results">
                        {searchHits.map((el) => {
                          const pinned = pinnedElements.includes(el.symbol);
                          return (
                            <div key={el.z} className="el-hit-row">
                              <button
                                type="button"
                                className="el-hit-main"
                                onClick={() => {
                                  onSelectFragment(null);
                                  onChangeActiveElement(el.symbol);
                                  if (toolMode === 'orbit') onChangeToolMode('add');
                                  setElQuery('');
                                }}
                              >
                                <span className="el-hit-dot" style={{ background: el.cpkColor }} />
                                <strong>{el.symbol}</strong>
                                <span className="el-hit-name">
                                  {lang === 'es' ? el.nameEs : el.name}
                                </span>
                                <span className="mono-sm el-hit-z">Z={el.z}</span>
                              </button>
                              <button
                                type="button"
                                className={`icon-xs ${pinned ? 'pinned-active' : ''}`}
                                onClick={() => onTogglePinElement(el.symbol)}
                                title={pinned ? t(lang, 'unpinElement') : t(lang, 'pinElement')}
                              >
                                <Pin size={12} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Quick 3D Fragments: shown only when Add tool is active */}
              {toolMode === 'add' && (
                <div className="bond-selector-block">
                  <div className="frag-head-row">
                    <div className="sub-label">{t(lang, 'quickFragments')}</div>
                    <div className="frag-cat-tabs" role="tablist">
                      {(['organic', 'rings', 'ligands', 'custom'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          role="tab"
                          aria-selected={fragCategory === cat}
                          className={`frag-cat-btn ${fragCategory === cat ? 'active' : ''}`}
                          onClick={() => setFragCategory(cat)}
                        >
                          {t(
                            lang,
                            cat === 'organic'
                              ? 'fragCatOrganic'
                              : cat === 'rings'
                                ? 'fragCatRings'
                                : cat === 'ligands'
                                  ? 'fragCatLigands'
                                  : 'fragCatCustom'
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                  {fragCategory === 'custom' && onSaveCustomFragment && (
                    <form
                      className="custom-frag-save-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (atoms.length === 0) return;
                        const label = customFragName.trim() || `Ligand ${customFragments.length + 1}`;
                        onSaveCustomFragment(label);
                        setCustomFragName('');
                      }}
                    >
                      <input
                        type="text"
                        className="custom-frag-input"
                        value={customFragName}
                        maxLength={24}
                        onChange={(e) => setCustomFragName(e.target.value)}
                        placeholder={t(lang, 'customFragNamePlaceholder')}
                      />
                      <button
                        type="submit"
                        className="mini-btn"
                        disabled={atoms.length === 0}
                        title={t(lang, 'customFragSaveHint')}
                      >
                        {t(lang, 'customFragSave')}
                      </button>
                    </form>
                  )}
                  {fragCategory === 'custom' && visibleFragments.length === 0 ? (
                    <p className="hint-text">{t(lang, 'customFragEmpty')}</p>
                  ) : (
                    <div className="frag-grid">
                      {visibleFragments.map((fr) => {
                        const fullName = lang === 'es' ? fr.nameEs ?? fr.nameEn : fr.nameEn ?? fr.nameEs;
                        const meta = [fullName, fr.formula].filter(Boolean).join(' · ');
                        return (
                        <div key={fr.id} className="frag-btn-wrap">
                          <button
                            type="button"
                            className={`frag-btn ${activeFragment === fr.id ? 'active' : ''}`}
                            onClick={() => {
                              if (activeFragment === fr.id) {
                                onSelectFragment(null);
                              } else {
                                onSelectFragment(fr.id);
                                onChangeToolMode('add');
                              }
                            }}
                            title={
                              meta
                                ? `${meta} — ${t(lang, 'fragmentHint')}`
                                : `${fr.label} (${fr.atoms.length}) — ${t(lang, 'fragmentHint')}`
                            }
                          >
                            {fr.label}
                          </button>
                          {fr.category === 'custom' && onDeleteCustomFragment && (
                            <button
                              type="button"
                              className="el-unpin"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteCustomFragment(fr.id);
                              }}
                              title={t(lang, 'deleteSelected')}
                            >
                              ×
                            </button>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {frozenCount > 0 && (
                <div className="frozen-pill-row">
                  <span>
                    <Snowflake size={12} /> {frozenCount} {t(lang, 'frozenLabel')}
                  </span>
                  <button type="button" className="link-btn" onClick={onClearFrozen}>
                    {t(lang, 'unfreezeAll')}
                  </button>
                </div>
              )}

              <div className="quick-actions-row">
                <button type="button" className="mini-btn" onClick={onAutoH} title={t(lang, 'autoH')}>
                  <PlusCircle size={12} />
                  <span>{t(lang, 'autoH')}</span>
                </button>
                <button
                  type="button"
                  className="mini-btn mini-btn-accent"
                  onClick={onOptimizeUff}
                  title={`${t(lang, 'optimizeUff')} (Shift+U)`}
                >
                  <Sparkles size={12} />
                  <span>{t(lang, 'optimizeShort')}</span>
                </button>
                <div className="geom-menu-wrap" ref={geomMenuRef}>
                  <button
                    type="button"
                    className={`mini-btn ${geomMenuOpen ? 'active' : ''}`}
                    onClick={() => setGeomMenuOpen((v) => !v)}
                    title={t(lang, 'geomMenuTitle')}
                    aria-expanded={geomMenuOpen}
                  >
                    <Crosshair size={12} />
                    <ChevronDown size={11} />
                  </button>
                  {geomMenuOpen && (
                    <div className="geom-popover" role="menu">
                      <button
                        type="button"
                        className="ctx-item"
                        onClick={() => {
                          setGeomMenuOpen(false);
                          onCenterMolecule();
                        }}
                      >
                        <Crosshair size={13} />
                        <span>{t(lang, 'centerMol')}</span>
                      </button>
                      <button
                        type="button"
                        className="ctx-item"
                        onClick={() => {
                          setGeomMenuOpen(false);
                          onAlignPrincipalAxes();
                        }}
                      >
                        <Compass size={13} />
                        <span>{t(lang, 'alignPrincipalAxes')}</span>
                      </button>
                      <button
                        type="button"
                        className="ctx-item"
                        onClick={() => {
                          setGeomMenuOpen(false);
                          onInvertEnantiomer();
                        }}
                      >
                        <FlipHorizontal2 size={13} />
                        <span>{t(lang, 'invertEnantiomer')}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <label className="switch-row" title={t(lang, 'autoAdjustHHint')}>
                <span>{t(lang, 'autoAdjustH')}</span>
                <input
                  type="checkbox"
                  checked={autoAdjustH}
                  onChange={onToggleAutoAdjustH}
                />
              </label>

              {showValenceWarn && (
                <div className="valence-warn-box" role="status">
                  <div className="valence-warn-head">
                    <span className="valence-warn-title">
                      <AlertTriangle size={12} />
                      <span>{t(lang, 'valenceWarnTitle')}</span>
                    </span>
                    <button
                      type="button"
                      className="icon-xs"
                      onClick={() => setDismissedWarnKey(warnSignature)}
                      title={t(lang, 'valenceDismiss')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <p className="valence-warn-hint">{t(lang, 'valenceWarnHint')}</p>
                  <div className="valence-warn-chips">
                    {valenceWarnings.slice(0, 6).map((w) => (
                      <button
                        key={`${w.atomIndex}-${w.element}`}
                        type="button"
                        className="valence-chip mono-sm"
                        onClick={() => onFocusAtom?.(w.atomIndex)}
                        title={`${w.element}${w.atomIndex + 1}: ${w.currentValence}/${w.maxValence}`}
                      >
                        {w.element}{w.atomIndex + 1} · {w.currentValence}/{w.maxValence}
                      </button>
                    ))}
                    {valenceWarnings.length > 6 && (
                      <span className="valence-more mono-sm">+{valenceWarnings.length - 6}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Style: output preset + canvas background + atom style in one section */}
        <section className="panel-section">
          <button type="button" className="section-toggle" onClick={() => toggleSec('style')}>
            <span className="section-title">
              {t(lang, 'styleSection')}
            </span>
            {openSec.style ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          {openSec.style && (
            <div className="section-body">
              <div className="sub-label">{t(lang, 'style')}</div>
              <div className="preset-grid">
                {PRESET_ORDER.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`preset-btn ${settings.preset === id ? 'active' : ''}`}
                    onClick={() => onSelectPreset(id)}
                  >
                    {t(lang, RENDER_PRESETS[id].labelKey)}
                  </button>
                ))}
              </div>

              <div className="sub-label">{t(lang, 'canvasBgTitle')}</div>
              <div className="preset-grid">
                {CANVAS_BG_ORDER.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className={`preset-btn bg-btn ${settings.canvasBgId === id ? 'active' : ''}`}
                    onClick={() => onSelectCanvasBg(id)}
                  >
                    <span className="bg-dot" style={{ background: CANVAS_BGS[id].hex }} />
                    <span>{t(lang, CANVAS_BGS[id].labelKey)}</span>
                  </button>
                ))}
              </div>
              <label className="custom-bg-row">
                <span>HEX</span>
                <input
                  type="color"
                  value={resolveCanvasBgHex(settings.canvasBgId, settings.canvasBgOverride)}
                  onChange={(e) => onSelectCanvasBg('custom', e.target.value)}
                />
                <span className="mono-sm">
                  {resolveCanvasBgHex(settings.canvasBgId, settings.canvasBgOverride).toUpperCase()}
                </span>
              </label>

              <div className="sub-label">{t(lang, 'outputPreset')}</div>
              <OutputPresetsGrid
                lang={lang}
                gridClassName="preset-grid"
                activeOutputPreset={settings.outputPreset}
                onSelectOutputPreset={onSelectOutputPreset}
                customPresets={customPresets}
                activeCustomPresetId={activeCustomPresetId}
                onSaveCustomPreset={onSaveCustomPreset}
                onApplyCustomPreset={onApplyCustomPreset}
                onDeleteCustomPreset={onDeleteCustomPreset}
              />
            </div>
          )}
        </section>

        {/* Visual Adjustments */}
        <section className="panel-section">
          <button type="button" className="section-toggle" onClick={() => toggleSec('visual')}>
            <span className="section-title">
              {t(lang, 'visualControls')}
            </span>
            {openSec.visual ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          {openSec.visual && (
            <div className="section-body">
              <NumericSlider
                label={t(lang, 'atomRadius')}
                value={settings.atomScale}
                min={0.18}
                max={1.15}
                step={0.02}
                decimals={2}
                inputMin={0.05}
                inputMax={3}
                onChange={(atomScale) => onChangeSettings({ atomScale })}
              />

              {(RENDER_PRESETS[settings.preset] ?? RENDER_PRESETS['glossy-ball-stick']).showBonds && (
                <>
                  <NumericSlider
                    label={t(lang, 'bondRadius')}
                    value={settings.bondScale}
                    min={0.04}
                    max={0.22}
                    step={0.005}
                    decimals={3}
                    inputMin={0.005}
                    inputMax={0.6}
                    onChange={(bondScale) => onChangeSettings({ bondScale })}
                  />
                  {!(RENDER_PRESETS[settings.preset] ?? RENDER_PRESETS['glossy-ball-stick']).splitBonds && (
                    <div className="custom-bg-row">
                      <span>{t(lang, 'bondColor')}</span>
                      <input
                        type="color"
                        value={
                          settings.bondColorOverride ||
                          (RENDER_PRESETS[settings.preset] ?? RENDER_PRESETS['glossy-ball-stick']).bondColorLight
                        }
                        onChange={(e) => onChangeSettings({ bondColorOverride: e.target.value })}
                      />
                      <span className="mono-sm">
                        {(
                          settings.bondColorOverride ||
                          (RENDER_PRESETS[settings.preset] ?? RENDER_PRESETS['glossy-ball-stick']).bondColorLight
                        ).toUpperCase()}
                      </span>
                      {settings.bondColorOverride && (
                        <button
                          type="button"
                          className="bond-color-reset"
                          title={t(lang, 'resetColors')}
                          onClick={() => onChangeSettings({ bondColorOverride: null })}
                        >
                          <RotateCcw size={11} />
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {settings.preset === 'paper-ink' && (
                <NumericSlider
                  label={t(lang, 'outlineWidth')}
                  value={settings.outlineWidth}
                  min={0}
                  max={0.08}
                  step={0.004}
                  decimals={3}
                  inputMin={0}
                  inputMax={0.25}
                  onChange={(outlineWidth) => onChangeSettings({ outlineWidth })}
                />
              )}

              <NumericSlider
                label={t(lang, 'ambientLight')}
                value={settings.ambientIntensity}
                min={0.15}
                max={1.4}
                step={0.05}
                decimals={2}
                inputMin={0}
                inputMax={3}
                onChange={(ambientIntensity) => onChangeSettings({ ambientIntensity })}
              />

              <NumericSlider
                label={t(lang, 'keyLight')}
                value={settings.lightIntensity}
                min={0.3}
                max={2.0}
                step={0.05}
                decimals={2}
                inputMin={0}
                inputMax={4}
                onChange={(lightIntensity) => onChangeSettings({ lightIntensity })}
              />

              <label className="switch-row">
                <span>{t(lang, 'labels')}</span>
                <input
                  type="checkbox"
                  checked={settings.showLabels}
                  onChange={(e) => onChangeSettings({ showLabels: e.target.checked })}
                />
              </label>

              {settings.showLabels && (
                <div className="kv-row compact-select">
                  <span>{t(lang, 'labelMode')}</span>
                  <select
                    value={settings.labelMode}
                    onChange={(e) => onChangeSettings({ labelMode: e.target.value as RenderSettings['labelMode'] })}
                  >
                    <option value="symbol-index">C1, H2</option>
                    <option value="symbol">C, H</option>
                    <option value="index">1, 2</option>
                    <option value="charge">{t(lang, 'labelCharge')}</option>
                  </select>
                </div>
              )}

              <label className="switch-row" title={t(lang, 'colorByChargeHint')}>
                <span>{t(lang, 'colorByCharge')}</span>
                <input
                  type="checkbox"
                  checked={settings.colorByCharge}
                  onChange={(e) => onChangeSettings({ colorByCharge: e.target.checked })}
                />
              </label>

              <label className="switch-row" title={t(lang, 'showHBondsHint')}>
                <span>{t(lang, 'showHBonds')}</span>
                <input
                  type="checkbox"
                  checked={settings.showHBonds}
                  onChange={(e) => onChangeSettings({ showHBonds: e.target.checked })}
                />
              </label>

              <label className="switch-row" title={t(lang, 'depthCueingHint')}>
                <span>{t(lang, 'depthCueing')}</span>
                <input
                  type="checkbox"
                  checked={settings.depthCueing ?? false}
                  onChange={(e) => onChangeSettings({ depthCueing: e.target.checked })}
                />
              </label>

              <label className="switch-row" title={t(lang, 'studioShadowsHint')}>
                <span>{t(lang, 'studioShadows')}</span>
                <input
                  type="checkbox"
                  checked={settings.studioShadows ?? true}
                  onChange={(e) => onChangeSettings({ studioShadows: e.target.checked })}
                />
              </label>

              <label
                className={`switch-row ${dipoleZero ? 'is-disabled' : ''}`}
                title={dipoleZero ? t(lang, hasDipoleVector ? 'dipoleZeroHint' : 'dipoleUnavailable') : undefined}
              >
                <span className="switch-label-group">
                  <span>{t(lang, 'dipole')}</span>
                  {dipoleZero && (
                    <em className="inline-note">
                      {t(lang, hasDipoleVector ? 'dipoleZeroHint' : 'dipoleUnavailable')}
                    </em>
                  )}
                </span>
                <input
                  type="checkbox"
                  checked={!dipoleZero && settings.showDipole}
                  disabled={dipoleZero}
                  onChange={(e) => onChangeSettings({ showDipole: e.target.checked })}
                />
              </label>

              {/* CPK Element Colors */}
              <div className="cpk-colors-section">
                <div className="sub-label">{t(lang, 'elementColors')}</div>
                {Object.keys(settings.customColors).length > 0 && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onChangeSettings({ customColors: {} })}
                  >
                    {t(lang, 'resetColors')}
                  </button>
                )}
                <div className="element-colors-grid">
                  {uniqueElements.map((el) => {
                    const info = getElement(el);
                    const val = settings.customColors[el] ?? info.cpkColor;
                    return (
                      <label key={el} className="el-color-chip">
                        <input
                          type="color"
                          value={val}
                          onChange={(e) =>
                            onChangeSettings({
                              customColors: { ...settings.customColors, [el]: e.target.value },
                            })
                          }
                        />
                        <span>{el}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Molecular Orbital / ELF Surface */}
        {cube && (
          <section className="panel-section">
            <button type="button" className="section-toggle" onClick={() => toggleSec('orbital')}>
              <span className="section-title">
                {cube.kind === 'elf' ? t(lang, 'elfSurfaceTitle') : t(lang, 'orbital')}
              </span>
              {openSec.orbital ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {openSec.orbital && (
              <div className="section-body">
                <label className="switch-row">
                  <span>{t(lang, 'showSurface')}</span>
                  <input
                    type="checkbox"
                    checked={settings.showIso}
                    onChange={(e) => onChangeSettings({ showIso: e.target.checked })}
                  />
                </label>
                {(() => {
                  const isElfCube = cube.kind === 'elf';
                  const isMappedEspCube = cube.kind === 'esp-mapped';
                  const isExactRhoEsp = isMappedEspCube && cube.title.includes('exact ρ');
                  const isoMin = isElfCube
                    ? 0.05
                    : isExactRhoEsp
                      ? 0.0005
                      : isMappedEspCube
                        ? 0.05
                        : Math.max(0.004, cube.maxAbs * 0.04);
                  const isoMax = isElfCube
                    ? 0.99
                    : isExactRhoEsp
                      ? 0.05
                      : isMappedEspCube
                        ? 0.8
                        : Math.max(0.08, cube.maxAbs * 0.65);
                  const isoStep = isElfCube ? 0.01 : isExactRhoEsp ? 0.0005 : isMappedEspCube ? 0.01 : 0.002;
                  const isoLabel = isElfCube
                    ? `${t(lang, 'isoValue')} (η)`
                    : isExactRhoEsp
                      ? `${t(lang, 'isoValue')} (ρ)`
                      : t(lang, 'isoValue');
                  const isoMinDecimals = isElfCube || (isMappedEspCube && !isExactRhoEsp)
                    ? 2
                    : isExactRhoEsp
                      ? 4
                      : 3;
                  return (
                    <NumericSlider
                      label={isoLabel}
                      value={settings.isoValue}
                      min={isoMin}
                      max={isoMax}
                      step={isoStep}
                      decimals={isoMinDecimals}
                      maxDecimals={6}
                      inputMin={1e-5}
                      inputMax={isElfCube ? 0.999 : null}
                      strictPositive
                      resetKey={cube}
                      onChange={(isoValue) => onChangeSettings({ isoValue })}
                    />
                  );
                })()}
                <NumericSlider
                  label={t(lang, 'isoOpacity')}
                  value={settings.isoOpacity}
                  min={0.15}
                  max={0.95}
                  step={0.05}
                  decimals={0}
                  maxDecimals={1}
                  displayScale={100}
                  suffix="%"
                  inputMin={0}
                  inputMax={1}
                  onChange={(isoOpacity) => onChangeSettings({ isoOpacity })}
                />

                {cube.kind === 'elf' ? (
                  <>
                    <div className="kv-row esp-mode-row">
                      <span>{t(lang, 'elfColorMode')}</span>
                      <div className="seg-group">
                        <button
                          type="button"
                          className={`seg-btn ${settings.elfColorMode === 'basins' ? 'active' : ''}`}
                          onClick={() => onChangeSettings({ elfColorMode: 'basins' })}
                        >
                          {t(lang, 'elfModeBasins')}
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${settings.elfColorMode === 'solid' ? 'active' : ''}`}
                          onClick={() => onChangeSettings({ elfColorMode: 'solid' })}
                        >
                          {t(lang, 'elfModeSolid')}
                        </button>
                      </div>
                    </div>

                    {settings.elfColorMode === 'basins' ? (
                      <>
                        <div className="elf-basin-legend">
                          <span><i className="elf-dot elf-dot-core" />{t(lang, 'elfBasinCore')}</span>
                          <span><i className="elf-dot elf-dot-lone" />{t(lang, 'elfBasinLone')}</span>
                          <span><i className="elf-dot elf-dot-bond" />{t(lang, 'elfBasinBond')}</span>
                        </div>
                        {cube.elfBasinSummary && (() => {
                          const s = cube.elfBasinSummary;
                          const assigned = s.assignedElectrons ?? (s.core.electrons + s.lone.electrons + s.bond.electrons);
                          const unassigned = s.unassignedElectrons ?? Math.max(0, s.totalElectrons - assigned);
                          return (
                            <div className="elf-pop-box" title={t(lang, 'elfPopToleranceHint')}>
                              <div className="elf-pop-head">
                                <span>{t(lang, 'elfPopTitle')}</span>
                                <span className="mono-sm">Σ {assigned.toFixed(2)} e⁻</span>
                              </div>
                              <div className="elf-pop-grid mono-sm">
                                <span><i className="elf-dot elf-dot-core" />{s.core.electrons.toFixed(2)} e⁻</span>
                                <span><i className="elf-dot elf-dot-lone" />{s.lone.electrons.toFixed(2)} e⁻</span>
                                <span><i className="elf-dot elf-dot-bond" />{s.bond.electrons.toFixed(2)} e⁻</span>
                              </div>
                              <div className="elf-pop-meta mono-sm" style={{ display: 'flex', justifyContent: 'space-between', opacity: 0.72, fontSize: '0.68rem', marginTop: 4 }}>
                                <span>{t(lang, 'elfPopBoxLabel')}: {s.totalElectrons.toFixed(2)} e⁻</span>
                                <span>η&lt;0.03: {unassigned.toFixed(3)}</span>
                              </div>
                              {s.basins && s.basins.length > 0 && (
                                <details className="elf-basin-details">
                                  <summary>{t(lang, 'elfBasinTableToggle')} ({s.basins.length})</summary>
                                  <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                                    <table className="elf-basin-table mono-sm">
                                      <thead>
                                        <tr>
                                          <th>{t(lang, 'elfBasinColId')}</th>
                                          <th>e⁻</th>
                                          <th title={t(lang, 'elfBasinColIsoVolHint')}>V<sub>0.7</sub></th>
                                          <th>η<sub>max</sub></th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {s.basins.map((b) => (
                                          <tr key={b.id}>
                                            <td>
                                              <i className={`elf-dot elf-dot-${b.kind}`} />
                                              {b.label}
                                            </td>
                                            <td>{b.electrons.toFixed(2)}</td>
                                            <td title={`${t(lang, 'elfBasinColFullVol')}: ${(b.basinVolumeAng3 ?? b.volumeAng3).toFixed(3)} Å³`}>
                                              {b.volumeAng3.toFixed(2)}
                                            </td>
                                            <td>{b.peakElf.toFixed(3)}</td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </details>
                              )}
                            </div>
                          );
                        })()}
                        <div className="elf-io-row">
                          {onLoadElfBasinCube && (
                            <>
                              <button
                                type="button"
                                className="btn-soft sm full"
                                onClick={() => basinInputRef.current?.click()}
                              >
                                <Upload size={12} />
                                <span>
                                  {cube.elfBasinSource === 'cube'
                                    ? `${t(lang, 'elfLoadBasins')} ✓`
                                    : t(lang, 'elfLoadBasins')}
                                </span>
                              </button>
                              <input
                                ref={basinInputRef}
                                type="file"
                                accept=".cube,.cub,.txt"
                                style={{ display: 'none' }}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) onLoadElfBasinCube(file);
                                  e.target.value = '';
                                }}
                              />
                            </>
                          )}
                          {onExportElfCube && (
                            <button
                              type="button"
                              className="btn-soft sm full"
                              onClick={onExportElfCube}
                            >
                              <Download size={12} />
                              <span>{t(lang, 'elfExportCube')}</span>
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="color-pair">
                        <label>
                          <span>{t(lang, 'posLobe')}</span>
                          <input
                            type="color"
                            value={settings.isoPosColor}
                            onChange={(e) => onChangeSettings({ isoPosColor: e.target.value })}
                          />
                        </label>
                      </div>
                    )}

                    <label className="switch-row">
                      <span>{t(lang, 'elfSliceToggle')}</span>
                      <input
                        type="checkbox"
                        checked={settings.showElfSlice}
                        onChange={(e) => onChangeSettings({ showElfSlice: e.target.checked })}
                      />
                    </label>

                    {settings.showElfSlice && (
                      <>
                        <div className="kv-row esp-mode-row">
                          <span>{t(lang, 'elfSlicePlane')}</span>
                          <div className="seg-group">
                            {(['xy', 'xz', 'yz'] as const).map((ax) => (
                              <button
                                key={ax}
                                type="button"
                                className={`seg-btn ${settings.elfSliceAxis === ax ? 'active' : ''}`}
                                onClick={() => onChangeSettings({ elfSliceAxis: ax })}
                              >
                                {ax.toUpperCase()}
                              </button>
                            ))}
                            {atoms.length >= 3 && (
                              <button
                                type="button"
                                className={`seg-btn ${settings.elfSliceAxis === 'atoms' ? 'active' : ''}`}
                                title={t(lang, 'elfSliceAtomsHint')}
                                onClick={() => {
                                  const picked: [number, number, number] =
                                    selectedAtoms.length >= 3
                                      ? [selectedAtoms[0], selectedAtoms[1], selectedAtoms[2]]
                                      : settings.elfSliceAtoms ?? [0, 1, 2];
                                  onChangeSettings({
                                    elfSliceAxis: 'atoms',
                                    elfSliceAtoms: picked,
                                    elfSliceOffset: 0.5,
                                  });
                                }}
                              >
                                {t(lang, 'elfSlice3Atom')}
                              </button>
                            )}
                          </div>
                        </div>
                        {settings.elfSliceAxis === 'atoms' && atoms.length >= 3 && (() => {
                          const cur: [number, number, number] = settings.elfSliceAtoms ?? [0, 1, 2];
                          const updateAtomAt = (slot: 0 | 1 | 2, nextIdx: number) => {
                            const updated: [number, number, number] = [cur[0], cur[1], cur[2]];
                            updated[slot] = nextIdx;
                            onChangeSettings({ elfSliceAtoms: updated });
                          };
                          return (
                            <div className="elf-slice-atoms-wrap" title={t(lang, 'elfSliceAtomsHint')}>
                              <div className="elf-slice-atoms-row">
                                {([0, 1, 2] as const).map((slot) => (
                                  <select
                                    key={slot}
                                    className="elf-slice-atom-select mono-sm"
                                    value={Math.min(atoms.length - 1, Math.max(0, cur[slot]))}
                                    onChange={(e) => updateAtomAt(slot, Number(e.target.value))}
                                  >
                                    {atoms.map((a, idx) => (
                                      <option key={idx} value={idx}>
                                        {a.element}{idx + 1}
                                      </option>
                                    ))}
                                  </select>
                                ))}
                                {selectedAtoms.length >= 3 && (
                                  <button
                                    type="button"
                                    className="seg-btn"
                                    onClick={() =>
                                      onChangeSettings({
                                        elfSliceAtoms: [selectedAtoms[0], selectedAtoms[1], selectedAtoms[2]],
                                        elfSliceOffset: 0.5,
                                      })
                                    }
                                  >
                                    {t(lang, 'elfSliceUseSelected')}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                        <div className="kv-row esp-mode-row">
                          <span>{t(lang, 'elfSlicePalette')}</span>
                          <div className="seg-group">
                            {(['rainbow', 'viridis', 'grayscale'] as const).map((pal) => (
                              <button
                                key={pal}
                                type="button"
                                className={`seg-btn ${(settings.elfSlicePalette ?? 'rainbow') === pal ? 'active' : ''}`}
                                onClick={() => onChangeSettings({ elfSlicePalette: pal })}
                              >
                                {t(lang, pal === 'rainbow' ? 'elfPalRainbow' : pal === 'viridis' ? 'elfPalViridis' : 'elfPalGray')}
                              </button>
                            ))}
                          </div>
                        </div>
                        <NumericSlider
                          label={t(lang, 'elfSlicePos')}
                          value={settings.elfSliceOffset}
                          min={0}
                          max={1}
                          step={0.02}
                          decimals={0}
                          maxDecimals={1}
                          displayScale={100}
                          suffix="%"
                          inputMin={0}
                          inputMax={1}
                          onChange={(elfSliceOffset) => onChangeSettings({ elfSliceOffset })}
                        />
                      </>
                    )}
                  </>
                ) : (
                  <div className="color-pair">
                    <label>
                      <span>{t(lang, 'posLobe')}</span>
                      <input
                        type="color"
                        value={settings.isoPosColor}
                        onChange={(e) => onChangeSettings({ isoPosColor: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>{t(lang, 'negLobe')}</span>
                      <input
                        type="color"
                        value={settings.isoNegColor}
                        onChange={(e) => onChangeSettings({ isoNegColor: e.target.value })}
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
              </div>

    </aside>
  );
}
