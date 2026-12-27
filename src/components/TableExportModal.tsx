import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, FileCode2, FileSpreadsheet, Table2, X } from 'lucide-react';
import {
  buildDelimitedCsv,
  buildLatexTable,
  createDefaultTableExportOptions,
  downloadCustomCsv,
  downloadExcelTable,
  downloadLatexTable,
  formatCellValue,
  getActiveColumns,
  type LatexAlignMode,
  type LatexTableStyle,
  type TableExportFormat,
  type TableExportOptions,
  type TableExportSpec,
} from '../export/tableExport';
import { t } from '../i18n';
import type { Lang } from '../types';

interface TableExportModalProps {
  spec: TableExportSpec | null;
  lang: Lang;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

const PREVIEW_ROW_LIMIT = 40;

export function TableExportModal({ spec, lang, onClose, onNotify }: TableExportModalProps) {
  const [opts, setOpts] = useState<TableExportOptions | null>(null);

  useEffect(() => {
    if (!spec) {
      setOpts(null);
      return;
    }
    setOpts(createDefaultTableExportOptions(spec));
  }, [spec]);

  useEffect(() => {
    if (!spec) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spec, onClose]);

  const activeCols = useMemo(
    () => (spec && opts ? getActiveColumns(spec, opts) : []),
    [spec, opts]
  );

  const latexPreview = useMemo(
    () => (spec && opts && opts.format === 'latex' ? buildLatexTable(spec, opts) : ''),
    [spec, opts]
  );

  if (!spec || !opts) return null;

  const update = (patch: Partial<TableExportOptions>) =>
    setOpts((prev) => (prev ? { ...prev, ...patch } : prev));

  const toggleColumn = (idx: number) => {
    const next = [...opts.includedColumns];
    const currentEnabled = next.filter(Boolean).length;
    if (next[idx] && currentEnabled <= 1) return; // keep at least 1 column
    next[idx] = !next[idx];
    update({ includedColumns: next });
  };

  const handleDownload = () => {
    if (opts.format === 'excel') {
      downloadExcelTable(spec, opts);
      onNotify(t(lang, 'exportedExcelToast'));
    } else if (opts.format === 'latex') {
      downloadLatexTable(spec, opts);
      onNotify(t(lang, 'exportedLatexToast'));
    } else {
      downloadCustomCsv(spec, opts);
      onNotify(t(lang, 'exportedCsvToast'));
    }
  };

  const handleCopy = async () => {
    const content =
      opts.format === 'latex'
        ? buildLatexTable(spec, opts)
        : buildDelimitedCsv(spec, { ...opts, csvDelimiter: opts.format === 'excel' ? '\t' : opts.csvDelimiter }).replace(/^\uFEFF/, '');
    try {
      await navigator.clipboard.writeText(content);
      onNotify(opts.format === 'latex' ? t(lang, 'latexCopiedToast') : t(lang, 'tableCopiedToast'));
    } catch {
      onNotify(opts.format === 'latex' ? t(lang, 'latexCopiedToast') : t(lang, 'tableCopiedToast'));
    }
  };

  const previewRows = spec.rows.slice(0, PREVIEW_ROW_LIMIT);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="table-export-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'tableExportTitle')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="import-modal-head">
          <div className="shortcuts-title-wrap">
            <Table2 size={16} />
            <h3>{t(lang, 'tableExportTitle')}</h3>
            <span className="mono-sm muted-meta">· {spec.title}</span>
          </div>
          <button type="button" className="icon-xs" onClick={onClose} title={t(lang, 'close')}>
            <X size={15} />
          </button>
        </div>

        <div className="table-export-body">
          {/* Left: Live Preview */}
          <div className="table-export-preview-pane">
            <div className="table-export-preview-head">
              <span className="muted-meta">{t(lang, 'tablePreview')}</span>
              <span className="mono-sm muted-meta">
                {spec.rows.length} × {activeCols.length}
              </span>
            </div>

            {opts.format === 'latex' ? (
              <pre className="table-latex-pre mono-sm">{latexPreview}</pre>
            ) : (
              <div className="table-preview-scroll">
                <table className={`log-table table-preview-grid ${opts.excelZebraRows && opts.format === 'excel' ? 'has-zebra' : ''}`}>
                  <thead>
                    <tr className={opts.excelBoldHeader || opts.format === 'csv' ? 'is-bold-head' : ''}>
                      {activeCols.map(({ col }) => (
                        <th key={col.key} className={col.numeric ? 'ta-right' : ''}>
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((row, rIdx) => (
                      <tr key={rIdx}>
                        {activeCols.map(({ col, idx }) => (
                          <td key={col.key} className={col.numeric ? 'mono-sm ta-right' : ''}>
                            {formatCellValue(row[idx], col, opts.decimals) || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {spec.rows.length > PREVIEW_ROW_LIMIT && (
                  <div className="table-preview-more mono-sm muted-meta">
                    +{spec.rows.length - PREVIEW_ROW_LIMIT} {t(lang, 'tableMoreRows')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Customization Controls */}
          <div className="table-export-controls">
            <div className="te-section">
              <span className="te-label">{t(lang, 'tableFormat')}</span>
              <div className="seg-group full-w">
                {(
                  [
                    ['excel', 'Excel (.xls)'],
                    ['latex', 'LaTeX (.tex)'],
                    ['csv', 'CSV'],
                  ] as [TableExportFormat, string][]
                ).map(([fmt, label]) => (
                  <button
                    key={fmt}
                    type="button"
                    className={`seg-btn ${opts.format === fmt ? 'active' : ''}`}
                    onClick={() => update({ format: fmt })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="te-section">
              <span className="te-label">{t(lang, 'tableDecimals')}</span>
              <div className="seg-group full-w">
                {(['auto', 2, 3, 4, 6] as const).map((dec) => (
                  <button
                    key={String(dec)}
                    type="button"
                    className={`seg-btn ${opts.decimals === dec ? 'active' : ''}`}
                    onClick={() => update({ decimals: dec })}
                  >
                    {dec === 'auto' ? 'Auto' : dec}
                  </button>
                ))}
              </div>
            </div>

            <div className="te-section">
              <span className="te-label">{t(lang, 'tableColumns')}</span>
              <div className="te-col-list">
                {spec.columns.map((col, idx) => (
                  <label key={col.key} className="te-check-row">
                    <input
                      type="checkbox"
                      checked={opts.includedColumns[idx] !== false}
                      onChange={() => toggleColumn(idx)}
                    />
                    <span>{col.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {opts.format === 'excel' && (
              <div className="te-section">
                <span className="te-label">{t(lang, 'tableExcelStyle')}</span>
                <label className="te-field">
                  <span>{t(lang, 'tableSheetName')}</span>
                  <input
                    type="text"
                    maxLength={31}
                    value={opts.sheetName}
                    onChange={(e) => update({ sheetName: e.target.value })}
                  />
                </label>
                <label className="te-check-row">
                  <input
                    type="checkbox"
                    checked={opts.excelBoldHeader}
                    onChange={(e) => update({ excelBoldHeader: e.target.checked })}
                  />
                  <span>{t(lang, 'tableBoldHeader')}</span>
                </label>
                <label className="te-check-row">
                  <input
                    type="checkbox"
                    checked={opts.excelFreezeHeader}
                    onChange={(e) => update({ excelFreezeHeader: e.target.checked })}
                  />
                  <span>{t(lang, 'tableFreezeHeader')}</span>
                </label>
                <label className="te-check-row">
                  <input
                    type="checkbox"
                    checked={opts.excelZebraRows}
                    onChange={(e) => update({ excelZebraRows: e.target.checked })}
                  />
                  <span>{t(lang, 'tableZebraRows')}</span>
                </label>
              </div>
            )}

            {opts.format === 'latex' && (
              <div className="te-section">
                <span className="te-label">{t(lang, 'tableLatexStyle')}</span>
                <div className="seg-group full-w">
                  {(
                    [
                      ['booktabs', 'Booktabs'],
                      ['grid', t(lang, 'tableStyleGrid')],
                      ['plain', t(lang, 'tableStylePlain')],
                    ] as [LatexTableStyle, string][]
                  ).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      className={`seg-btn ${opts.latexStyle === st ? 'active' : ''}`}
                      onClick={() => update({ latexStyle: st })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <span className="te-label" style={{ marginTop: 6 }}>{t(lang, 'tableAlignment')}</span>
                <div className="seg-group full-w">
                  {(
                    [
                      ['auto', 'Auto'],
                      ['center', t(lang, 'tableAlignCenter')],
                      ['left', t(lang, 'tableAlignLeft')],
                    ] as [LatexAlignMode, string][]
                  ).map(([al, lbl]) => (
                    <button
                      key={al}
                      type="button"
                      className={`seg-btn ${opts.latexAlign === al ? 'active' : ''}`}
                      onClick={() => update({ latexAlign: al })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <label className="te-check-row" style={{ marginTop: 6 }}>
                  <input
                    type="checkbox"
                    checked={opts.latexWrapTable}
                    onChange={(e) => update({ latexWrapTable: e.target.checked })}
                  />
                  <span>{t(lang, 'tableWrapEnv')}</span>
                </label>

                {opts.latexWrapTable && (
                  <>
                    <label className="te-field">
                      <span>{t(lang, 'tableCaption')}</span>
                      <input
                        type="text"
                        value={opts.caption}
                        onChange={(e) => update({ caption: e.target.value })}
                      />
                    </label>
                    <label className="te-field">
                      <span>\label</span>
                      <input
                        type="text"
                        className="mono-sm"
                        value={opts.latexLabel}
                        onChange={(e) => update({ latexLabel: e.target.value })}
                      />
                    </label>
                  </>
                )}
              </div>
            )}

            {opts.format === 'csv' && (
              <div className="te-section">
                <span className="te-label">{t(lang, 'tableCsvDelimiter')}</span>
                <div className="seg-group full-w">
                  {(
                    [
                      [',', ', (Comma)'],
                      [';', '; (EU)'],
                      ['\t', 'Tab'],
                    ] as const
                  ).map(([delim, lbl]) => (
                    <button
                      key={delim}
                      type="button"
                      className={`seg-btn ${opts.csvDelimiter === delim ? 'active' : ''}`}
                      onClick={() => update({ csvDelimiter: delim })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="settings-footer">
          <button type="button" className="mini-btn" onClick={() => void handleCopy()}>
            <Copy size={13} />
            <span>
              {opts.format === 'latex' ? t(lang, 'copyLatex') : t(lang, 'copyTable')}
            </span>
          </button>
          <button type="button" className="primary-btn" onClick={handleDownload}>
            {opts.format === 'excel' ? (
              <FileSpreadsheet size={14} />
            ) : opts.format === 'latex' ? (
              <FileCode2 size={14} />
            ) : (
              <Download size={14} />
            )}
            <span>
              {opts.format === 'excel'
                ? t(lang, 'downloadExcel')
                : opts.format === 'latex'
                  ? t(lang, 'downloadLatex')
                  : t(lang, 'downloadCsv')}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
