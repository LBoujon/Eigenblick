import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, RotateCcw, X } from 'lucide-react';
import {
  buildPublicationChartSvg,
  CHART_STYLE_PRESETS,
  getDefaultChartExportConfig,
  getDefaultPesYLabel,
  rasterizeSvgToPng,
  type ChartExportConfig,
  type ChartExportContext,
} from '../export/chartSvg';
import { downloadSvg } from '../export/dataExport';
import { t } from '../i18n';
import type { EnergyUnit, Lang } from '../types';

interface ChartExportModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  context: ChartExportContext | null;
  defaultEnergyUnit: EnergyUnit;
  onNotify?: (msg: string) => void;
}

const SIZE_PRESETS = [
  { id: 'wide', label: '880 × 460', width: 880, height: 460 },
  { id: 'pub', label: '1000 × 520', width: 1000, height: 520 },
  { id: 'classic', label: '760 × 500', width: 760, height: 500 },
  { id: 'compact', label: '680 × 420', width: 680, height: 420 },
] as const;

export function ChartExportModal({
  open,
  onClose,
  lang,
  context,
  defaultEnergyUnit,
  onNotify,
}: ChartExportModalProps) {
  const [config, setConfig] = useState<ChartExportConfig | null>(null);
  const [busy, setBusy] = useState(false);

  // Initialize fresh defaults whenever the modal opens for a chart context
  useEffect(() => {
    if (open && context) {
      setConfig(getDefaultChartExportConfig(context, lang, defaultEnergyUnit));
    }
  }, [open, context, lang, defaultEnergyUnit]);

  // Escape key closes the modal
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const result = useMemo(() => {
    if (!open || !context || !config) return null;
    return buildPublicationChartSvg(context, config, lang);
  }, [open, context, config, lang]);

  // Safe object URL preview (no dangerouslySetInnerHTML)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!result) {
      setPreviewUrl(null);
      return;
    }
    const blob = new Blob([result.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  if (!open || !context || !config || !result) return null;

  const update = (patch: Partial<ChartExportConfig>) => {
    setConfig((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleChangeUnit = (nextUnit: EnergyUnit) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const oldDefaultY = getDefaultPesYLabel(prev.energyUnit, lang);
      const shouldUpdateY = prev.yLabel.trim() === '' || prev.yLabel === oldDefaultY;
      return {
        ...prev,
        energyUnit: nextUnit,
        yLabel: shouldUpdateY ? getDefaultPesYLabel(nextUnit, lang) : prev.yLabel,
      };
    });
  };

  const handleCopySvg = async () => {
    try {
      await navigator.clipboard.writeText(result.svg);
      onNotify?.(t(lang, 'chartExportCopiedSvg'));
    } catch {
      onNotify?.(t(lang, 'chartExportCopiedSvg'));
    }
  };

  const handleDownload = async () => {
    if (config.format === 'svg') {
      downloadSvg(`${result.suggestedFilename}.svg`, result.svg);
      onNotify?.(t(lang, 'exportedSvgToast'));
      onClose();
      return;
    }

    setBusy(true);
    try {
      const pngBlob = await rasterizeSvgToPng(result.svg, config.width, config.height, config.pngScale);
      const url = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${result.suggestedFilename}_${config.pngScale}x.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 600);
      onNotify?.(t(lang, 'chartExportedPngToast'));
      onClose();
    } catch {
      onNotify?.(t(lang, 'chartExportError'));
    } finally {
      setBusy(false);
    }
  };

  const activeSizeId =
    SIZE_PRESETS.find((s) => s.width === config.width && s.height === config.height)?.id ?? 'wide';

  const supportsArea = context.kind === 'pes' || context.kind === 'ir' || context.kind === 'uv' || context.kind === 'nmr';

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="chart-export-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'chartExportTitle')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2>{t(lang, 'chartExportTitle')}</h2>
          <div className="ce-head-actions">
            <button
              type="button"
              className="mini-btn"
              onClick={() => setConfig(getDefaultChartExportConfig(context, lang, defaultEnergyUnit))}
              title={t(lang, 'chartExportReset')}
            >
              <RotateCcw size={12} />
              <span>{t(lang, 'chartExportReset')}</span>
            </button>
            <button type="button" className="icon-xs" onClick={onClose} aria-label={t(lang, 'close')}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ce-body">
          {/* Left: Style presets + Live SVG Preview */}
          <div className="ce-preview-col">
            <div className="ce-presets-row">
              <span className="ce-micro-label">{t(lang, 'chartExportPresets')}</span>
              <div className="ce-preset-chips">
                {CHART_STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="mini-btn"
                    onClick={() => update(preset.patch)}
                  >
                    <span
                      className="ce-preset-dot"
                      style={{
                        background: preset.patch.lineColor,
                        borderColor: preset.patch.bgColor,
                      }}
                    />
                    <span>{lang === 'es' ? preset.nameEs : preset.nameEn}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={`ce-preview-stage ${config.transparentBg ? 'checker' : ''}`}>
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt={config.title || t(lang, 'chartExportTitle')}
                  className="ce-preview-img"
                />
              )}
            </div>

            <div className="ce-preview-meta mono-sm">
              {config.format === 'svg'
                ? `${config.width} × ${config.height} px · SVG Vector`
                : `${config.width * config.pngScale} × ${config.height * config.pngScale} px · PNG (${config.pngScale}×)`}
            </div>
          </div>

          {/* Right: Customization Controls */}
          <div className="ce-controls-col">
            {/* Labels & Units */}
            <div className="ce-section">
              <div className="ce-section-title">{t(lang, 'chartExportLabels')}</div>
              <label className="ce-field">
                <div className="ce-field-head">
                  <span>{t(lang, 'chartExportChartTitle')}</span>
                  <label className="ce-inline-check">
                    <input
                      type="checkbox"
                      checked={config.showTitle}
                      onChange={(e) => update({ showTitle: e.target.checked })}
                    />
                    <span>{t(lang, 'chartExportShowTitle')}</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={config.title}
                  disabled={!config.showTitle}
                  onChange={(e) => update({ title: e.target.value })}
                />
              </label>

              <div className="ce-two-col">
                <label className="ce-field">
                  <span>{t(lang, 'chartExportXAxis')}</span>
                  <input
                    type="text"
                    value={config.xLabel}
                    onChange={(e) => update({ xLabel: e.target.value })}
                  />
                </label>
                <label className="ce-field">
                  <span>{t(lang, 'chartExportYAxis')}</span>
                  <input
                    type="text"
                    value={config.yLabel}
                    onChange={(e) => update({ yLabel: e.target.value })}
                  />
                </label>
              </div>

              {context.kind === 'pes' && (
                <div className="ce-field">
                  <span>{t(lang, 'chartExportUnits')}</span>
                  <div className="seg-group">
                    {(['kcal', 'kj', 'ev', 'hartree'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        className={`seg-btn ${config.energyUnit === u ? 'active' : ''}`}
                        onClick={() => handleChangeUnit(u)}
                      >
                        {u === 'kcal' ? 'kcal/mol' : u === 'kj' ? 'kJ/mol' : u === 'ev' ? 'eV' : 'Ha'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Style toggles */}
            <div className="ce-section">
              <div className="ce-section-title">{t(lang, 'chartExportAppearance')}</div>
              <div className="ce-checks-grid">
                <label className="pop-check">
                  <input
                    type="checkbox"
                    checked={config.showGrid}
                    onChange={(e) => update({ showGrid: e.target.checked })}
                  />
                  <span>{t(lang, 'chartExportGrid')}</span>
                </label>
                <label className="pop-check">
                  <input
                    type="checkbox"
                    checked={config.showFrame}
                    onChange={(e) => update({ showFrame: e.target.checked })}
                  />
                  <span>{t(lang, 'chartExportBoxFrame')}</span>
                </label>
                <label className="pop-check">
                  <input
                    type="checkbox"
                    checked={config.showMarkers}
                    onChange={(e) => update({ showMarkers: e.target.checked })}
                  />
                  <span>{t(lang, 'chartExportMarkers')}</span>
                </label>
                {supportsArea && (
                  <label className="pop-check">
                    <input
                      type="checkbox"
                      checked={config.showArea}
                      onChange={(e) => update({ showArea: e.target.checked })}
                    />
                    <span>{t(lang, 'chartExportAreaFill')}</span>
                  </label>
                )}
                <label className="pop-check">
                  <input
                    type="checkbox"
                    checked={config.transparentBg}
                    onChange={(e) => update({ transparentBg: e.target.checked })}
                  />
                  <span>{t(lang, 'exportTransparent')}</span>
                </label>
              </div>
            </div>

            {/* Colors */}
            <div className="ce-section">
              <div className="ce-section-title">{t(lang, 'chartExportColors')}</div>
              <div className="ce-colors-grid">
                <label className="ce-color-chip">
                  <input
                    type="color"
                    value={config.lineColor}
                    onChange={(e) => update({ lineColor: e.target.value })}
                  />
                  <span>{t(lang, 'chartExportColorCurve')}</span>
                </label>
                <label className="ce-color-chip">
                  <input
                    type="color"
                    value={config.accentColor}
                    onChange={(e) => update({ accentColor: e.target.value })}
                  />
                  <span>{t(lang, 'chartExportColorAccent')}</span>
                </label>
                <label className="ce-color-chip">
                  <input
                    type="color"
                    value={config.textColor}
                    onChange={(e) => update({ textColor: e.target.value })}
                  />
                  <span>{t(lang, 'chartExportColorText')}</span>
                </label>
                <label className={`ce-color-chip ${config.transparentBg ? 'is-disabled' : ''}`}>
                  <input
                    type="color"
                    value={config.bgColor}
                    disabled={config.transparentBg}
                    onChange={(e) => update({ bgColor: e.target.value })}
                  />
                  <span>{t(lang, 'chartExportColorBg')}</span>
                </label>
                <label className={`ce-color-chip ${!config.showGrid ? 'is-disabled' : ''}`}>
                  <input
                    type="color"
                    value={config.gridColor}
                    disabled={!config.showGrid}
                    onChange={(e) => update({ gridColor: e.target.value })}
                  />
                  <span>{t(lang, 'chartExportColorGrid')}</span>
                </label>
              </div>
            </div>

            {/* Typography & Size */}
            <div className="ce-section">
              <div className="ce-section-title">{t(lang, 'chartExportSizeFormat')}</div>
              <div className="ce-two-col">
                <label className="ce-slider-field">
                  <div className="ce-field-head">
                    <span>{t(lang, 'chartExportFontSize')}</span>
                    <span className="mono-sm">{config.fontSize} px</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={17}
                    step={1}
                    value={config.fontSize}
                    onChange={(e) => update({ fontSize: Number(e.target.value) })}
                  />
                </label>
                <label className="ce-slider-field">
                  <div className="ce-field-head">
                    <span>{t(lang, 'chartExportLineWidth')}</span>
                    <span className="mono-sm">{config.lineWidth.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={1.2}
                    max={3.6}
                    step={0.2}
                    value={config.lineWidth}
                    onChange={(e) => update({ lineWidth: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="ce-two-col">
                <label className="ce-field">
                  <span>{t(lang, 'chartExportDimensions')}</span>
                  <select
                    value={activeSizeId}
                    onChange={(e) => {
                      const found = SIZE_PRESETS.find((s) => s.id === e.target.value);
                      if (found) update({ width: found.width, height: found.height });
                    }}
                  >
                    {SIZE_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} px
                      </option>
                    ))}
                  </select>
                </label>
                <div className="ce-field">
                  <span>{t(lang, 'chartExportFormat')}</span>
                  <div className="ce-format-row">
                    <div className="seg-group">
                      <button
                        type="button"
                        className={`seg-btn ${config.format === 'svg' ? 'active' : ''}`}
                        onClick={() => update({ format: 'svg' })}
                      >
                        SVG
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${config.format === 'png' ? 'active' : ''}`}
                        onClick={() => update({ format: 'png' })}
                      >
                        PNG
                      </button>
                    </div>
                    {config.format === 'png' && (
                      <div className="seg-group">
                        {([2, 3, 4] as const).map((sc) => (
                          <button
                            key={sc}
                            type="button"
                            className={`seg-btn ${config.pngScale === sc ? 'active' : ''}`}
                            onClick={() => update({ pngScale: sc })}
                          >
                            {sc}×
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="ce-footer">
          <button type="button" className="mini-btn" onClick={() => void handleCopySvg()}>
            <Copy size={13} />
            <span>{t(lang, 'chartExportCopySvg')}</span>
          </button>
          <div className="cc-footer-right">
            <button type="button" className="mini-btn" onClick={onClose}>
              {t(lang, 'cancel')}
            </button>
            <button
              type="button"
              className="primary-btn"
              disabled={busy}
              onClick={() => void handleDownload()}
            >
              <Download size={14} />
              <span>
                {config.format === 'svg'
                  ? t(lang, 'chartExportDownloadSvg')
                  : `${t(lang, 'chartExportDownloadPng')} (${config.pngScale}×)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
