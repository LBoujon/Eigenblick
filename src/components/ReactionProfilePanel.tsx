import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  convertHartreeDelta,
  energyUnitSuffix,
  type ComparisonRow,
} from '../chemistry/thermochemistry';
import { sanitizeFilename } from '../export/dataExport';
import {
  buildReactionProfileSvg,
  DEFAULT_REACTION_PATHWAYS,
  type ReactionPathwayStyle,
  type ReactionProfileState,
} from '../export/reactionProfileSvg';
import { t } from '../i18n';
import type { EnergyUnit, Lang } from '../types';

interface ReactionProfilePanelProps {
  lang: Lang;
  comparisonRows: ComparisonRow[];
  energyUnit: EnergyUnit;
  onNotify: (msg: string) => void;
}

function buildInitialStates(
  rows: ComparisonRow[],
  metric: 'G' | 'H' | 'E',
  energyUnit: EnergyUnit
): ReactionProfileState[] {
  const getDelta = (row: ComparisonRow): number => {
    const ha =
      metric === 'G'
        ? row.deltaGHa ?? row.deltaEHa
        : metric === 'H'
          ? row.deltaHHa ?? row.deltaEHa
          : row.deltaEHa;
    return ha !== undefined ? Number(convertHartreeDelta(ha, energyUnit).toFixed(2)) : 0;
  };
  return rows.map((row, idx) => ({
    id: row.id,
    label: row.name.replace(/\.[^.]+$/, '').slice(0, 18),
    energy: getDelta(row),
    stepIndex: idx,
    pathway: 0,
    isTs: row.imaginaryCount > 0,
  }));
}

export function ReactionProfilePanel({
  lang,
  comparisonRows,
  energyUnit,
  onNotify,
}: ReactionProfilePanelProps) {
  const [metric, setMetric] = useState<'G' | 'H' | 'E'>(() =>
    comparisonRows.some((r) => r.deltaGHa !== undefined) ? 'G' : 'E'
  );
  const [states, setStates] = useState<ReactionProfileState[]>(() =>
    buildInitialStates(comparisonRows, metric, energyUnit)
  );
  const [pathways, setPathways] = useState<ReactionPathwayStyle[]>(() =>
    DEFAULT_REACTION_PATHWAYS.map((p) => ({ ...p }))
  );
  const [title, setTitle] = useState('');
  const [xAxisLabel, setXAxisLabel] = useState(() => t(lang, 'rxnCoordAxis'));
  const [yAxisLabel, setYAxisLabel] = useState('');
  const [connectorStyle, setConnectorStyle] = useState<'dashed' | 'curved'>('dashed');
  const [showValues, setShowValues] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [transparentBg, setTransparentBg] = useState(false);

  // Sync automatically when the set of open comparison tabs changes
  const rowIdsSig = comparisonRows.map((r) => r.id).join('|');
  useEffect(() => {
    setStates((prev) => {
      const prevMap = new Map(prev.map((s) => [s.id, s]));
      const next = buildInitialStates(comparisonRows, metric, energyUnit);
      return next.map((st) => {
        const existing = prevMap.get(st.id);
        if (!existing) return st;
        return {
          ...st,
          label: existing.label,
          stepIndex: existing.stepIndex,
          pathway: existing.pathway,
          isTs: existing.isTs,
        };
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowIdsSig, metric, energyUnit]);

  const svgMarkup = useMemo(
    () =>
      buildReactionProfileSvg(states, pathways, {
        width: 820,
        height: 410,
        title,
        yAxisLabel,
        xAxisLabel,
        energyUnit,
        energyMetric: metric,
        showValues,
        showGrid,
        showLegend: true,
        connectorStyle,
        theme,
        transparentBg,
      }),
    [states, pathways, title, yAxisLabel, xAxisLabel, energyUnit, metric, showValues, showGrid, connectorStyle, theme, transparentBg]
  );

  const usedPathways = useMemo(
    () => Array.from(new Set(states.map((s) => s.pathway))).sort((a, b) => a - b),
    [states]
  );

  const updateState = (id: string, patch: Partial<ReactionProfileState>) => {
    setStates((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const addManualState = () => {
    const maxStep = states.reduce((m, s) => Math.max(m, s.stepIndex), -1);
    setStates((prev) => [
      ...prev,
      {
        id: `manual-${Date.now().toString(36)}`,
        label: `INT${prev.length + 1}`,
        energy: 0,
        stepIndex: maxStep + 1,
        pathway: 0,
        isTs: false,
      },
    ]);
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(title || 'reaction_profile')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(t(lang, 'exportedSvgToast'));
  };

  const handleDownloadPng = async () => {
    try {
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.decoding = 'async';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG load failed'));
        img.src = url;
      });
      const scale = 3;
      const canvas = document.createElement('canvas');
      canvas.width = 820 * scale;
      canvas.height = 410 * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, 820, 410);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${sanitizeFilename(title || 'reaction_profile')}.png`;
      a.click();
      onNotify(t(lang, 'chartExportedPngToast'));
    } catch {
      onNotify(t(lang, 'chartExportError'));
    }
  };

  return (
    <div className="rxn-profile-panel">
      {/* Live publication-grade SVG preview */}
      <div
        className={`rxn-preview-frame ${theme === 'dark' ? 'is-dark' : 'is-light'}`}
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />

      {/* Compact controls bar */}
      <div className="rxn-controls-bar">
        <div className="seg-group">
          {(['G', 'H', 'E'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`seg-btn ${metric === m ? 'active' : ''}`}
              onClick={() => setMetric(m)}
            >
              Δ{m}
            </button>
          ))}
        </div>

        <div className="seg-group">
          <button
            type="button"
            className={`seg-btn ${connectorStyle === 'dashed' ? 'active' : ''}`}
            onClick={() => setConnectorStyle('dashed')}
          >
            {t(lang, 'rxnConnDashed')}
          </button>
          <button
            type="button"
            className={`seg-btn ${connectorStyle === 'curved' ? 'active' : ''}`}
            onClick={() => setConnectorStyle('curved')}
          >
            {t(lang, 'rxnConnCurved')}
          </button>
        </div>

        <div className="seg-group">
          <button
            type="button"
            className={`seg-btn ${theme === 'light' ? 'active' : ''}`}
            onClick={() => setTheme('light')}
          >
            {t(lang, 'themeLight')}
          </button>
          <button
            type="button"
            className={`seg-btn ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => setTheme('dark')}
          >
            {t(lang, 'themeDark')}
          </button>
        </div>

        <label className="mini-check">
          <input type="checkbox" checked={showValues} onChange={(e) => setShowValues(e.target.checked)} />
          <span>{t(lang, 'rxnShowValues')}</span>
        </label>
        <label className="mini-check">
          <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
          <span>{t(lang, 'chartExportGrid')}</span>
        </label>
        <label className="mini-check">
          <input
            type="checkbox"
            checked={transparentBg}
            onChange={(e) => setTransparentBg(e.target.checked)}
          />
          <span>{t(lang, 'exportTransparent')}</span>
        </label>

        <div className="rxn-export-actions">
          <button
            type="button"
            className="mini-btn"
            onClick={() => {
              void navigator.clipboard?.writeText(svgMarkup).then(() => {
                onNotify(t(lang, 'chartExportCopiedSvg'));
              }).catch(() => {});
            }}
          >
            <Copy size={12} />
            <span>SVG</span>
          </button>
          <button type="button" className="mini-btn" onClick={handleDownloadSvg}>
            <Download size={12} />
            <span>.svg</span>
          </button>
          <button type="button" className="primary-btn" onClick={() => void handleDownloadPng()}>
            <Download size={12} />
            <span>PNG</span>
          </button>
        </div>
      </div>

      {/* Labels & Pathway colors */}
      <div className="rxn-meta-row">
        <input
          type="text"
          className="rxn-text-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t(lang, 'chartExportChartTitle')}
        />
        <input
          type="text"
          className="rxn-text-input"
          value={xAxisLabel}
          onChange={(e) => setXAxisLabel(e.target.value)}
          placeholder={t(lang, 'chartExportXAxis')}
        />
        <input
          type="text"
          className="rxn-text-input"
          value={yAxisLabel}
          onChange={(e) => setYAxisLabel(e.target.value)}
          placeholder={`Δ${metric} (${energyUnitSuffix(energyUnit)})`}
        />
      </div>

      {usedPathways.length > 0 && (
        <div className="rxn-pathways-row">
          {usedPathways.map((pIdx) => {
            const p = pathways[pIdx] ?? DEFAULT_REACTION_PATHWAYS[pIdx];
            return (
              <div key={pIdx} className="rxn-pathway-chip">
                <input
                  type="color"
                  value={p.color}
                  onChange={(e) =>
                    setPathways((prev) =>
                      prev.map((item, i) => (i === pIdx ? { ...item, color: e.target.value } : item))
                    )
                  }
                />
                <input
                  type="text"
                  className="rxn-pathway-name"
                  value={p.name}
                  onChange={(e) =>
                    setPathways((prev) =>
                      prev.map((item, i) => (i === pIdx ? { ...item, name: e.target.value } : item))
                    )
                  }
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Editable states table */}
      <div className="rxn-states-head">
        <span className="sub-label">{t(lang, 'rxnStatesTitle')}</span>
        <div className="log-head-actions">
          <button
            type="button"
            className="mini-btn"
            onClick={() => setStates(buildInitialStates(comparisonRows, metric, energyUnit))}
          >
            <RotateCcw size={12} />
            <span>{t(lang, 'rxnResetFromTabs')}</span>
          </button>
          <button type="button" className="mini-btn" onClick={addManualState}>
            <Plus size={12} />
            <span>{t(lang, 'rxnAddState')}</span>
          </button>
        </div>
      </div>

      <div className="log-table-scroll">
        <table className="log-table rxn-states-table">
          <thead>
            <tr>
              <th>{t(lang, 'rxnStateLabel')}</th>
              <th>{t(lang, 'rxnStepCol')}</th>
              <th>{t(lang, 'rxnPathwayCol')}</th>
              <th>Δ{metric} ({energyUnitSuffix(energyUnit)})</th>
              <th>TS (‡)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {states.map((st) => (
              <tr key={st.id}>
                <td>
                  <input
                    type="text"
                    className="rxn-cell-input"
                    value={st.label}
                    onChange={(e) => updateState(st.id, { label: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={1}
                    className="rxn-cell-num mono-sm"
                    value={st.stepIndex}
                    onChange={(e) => updateState(st.id, { stepIndex: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                  />
                </td>
                <td>
                  <select
                    className="rxn-cell-select"
                    value={st.pathway}
                    onChange={(e) => updateState(st.id, { pathway: Number(e.target.value) })}
                  >
                    <option value={0}>{pathways[0]?.name || 'Path A'}</option>
                    <option value={1}>{pathways[1]?.name || 'Path B'}</option>
                    <option value={2}>{pathways[2]?.name || 'Path C'}</option>
                  </select>
                </td>
                <td>
                  <input
                    type="number"
                    step={0.1}
                    className="rxn-cell-num mono-sm"
                    value={st.energy}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) updateState(st.id, { energy: v });
                    }}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    checked={st.isTs}
                    onChange={(e) => updateState(st.id, { isTs: e.target.checked })}
                  />
                </td>
                <td className="ta-right">
                  <button
                    type="button"
                    className="icon-xs danger"
                    onClick={() => setStates((prev) => prev.filter((x) => x.id !== st.id))}
                    disabled={states.length <= 1}
                    title={t(lang, 'deleteSelected')}
                  >
                    <Trash2 size={12} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
