import { sanitizeFilename } from './dataExport';

export type TableCell = string | number | boolean | null | undefined;

export interface TableExportColumn {
  key: string;
  label: string;
  numeric?: boolean;
  decimals?: number;
  align?: 'l' | 'c' | 'r';
}

export interface TableExportSpec {
  id: string;
  title: string;
  filenameBase: string;
  sheetName?: string;
  caption?: string;
  latexLabel?: string;
  columns: TableExportColumn[];
  rows: TableCell[][];
}

export type TableExportFormat = 'excel' | 'latex' | 'csv';
export type LatexTableStyle = 'booktabs' | 'grid' | 'plain';
export type LatexAlignMode = 'auto' | 'center' | 'left';

export interface TableExportOptions {
  format: TableExportFormat;
  includedColumns: boolean[];
  decimals: number | 'auto';
  latexStyle: LatexTableStyle;
  latexAlign: LatexAlignMode;
  latexWrapTable: boolean;
  caption: string;
  latexLabel: string;
  csvDelimiter: ',' | ';' | '\t';
  excelBoldHeader: boolean;
  excelFreezeHeader: boolean;
  excelZebraRows: boolean;
  sheetName: string;
}

export function createDefaultTableExportOptions(spec: TableExportSpec): TableExportOptions {
  return {
    format: 'excel',
    includedColumns: spec.columns.map(() => true),
    decimals: 'auto',
    latexStyle: 'booktabs',
    latexAlign: 'auto',
    latexWrapTable: true,
    caption: spec.caption ?? spec.title,
    latexLabel: spec.latexLabel ?? `tab:${sanitizeFilename(spec.id, 'table')}`,
    csvDelimiter: ',',
    excelBoldHeader: true,
    excelFreezeHeader: true,
    excelZebraRows: true,
    sheetName: (spec.sheetName ?? spec.title).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Data',
  };
}

export function getActiveColumns(spec: TableExportSpec, opts: TableExportOptions): {
  col: TableExportColumn;
  idx: number;
}[] {
  const active = spec.columns
    .map((col, idx) => ({ col, idx }))
    .filter(({ idx }) => opts.includedColumns[idx] !== false);
  return active.length > 0 ? active : spec.columns.map((col, idx) => ({ col, idx }));
}

export function formatCellValue(
  value: TableCell,
  col: TableExportColumn,
  decimals: number | 'auto'
): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    if (decimals === 'auto') {
      if (col.decimals !== undefined) return value.toFixed(col.decimals);
      return Number.isInteger(value) ? String(value) : String(value);
    }
    if (Number.isInteger(value) && col.decimals === 0) return String(value);
    return value.toFixed(decimals);
  }
  return String(value);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeLatex(str: string): string {
  return str
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/Δ/g, '$\\Delta$')
    .replace(/σ/g, '$\\sigma$')
    .replace(/δ/g, '$\\delta$')
    .replace(/ν/g, '$\\nu$')
    .replace(/λ/g, '$\\lambda$')
    .replace(/Å/g, '\\AA{}')
    .replace(/°/g, '$^\\circ$')
    .replace(/⁻¹/g, '$^{-1}$')
    .replace(/·/g, '$\\cdot$');
}

export function buildExcelXml(spec: TableExportSpec, opts: TableExportOptions): string {
  const cols = getActiveColumns(spec, opts);
  const safeSheet = escapeXml((opts.sheetName || spec.title || 'Data').replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Data');
  const numFormatStr =
    opts.decimals === 'auto'
      ? ''
      : opts.decimals === 0
        ? '0'
        : `0.${'0'.repeat(opts.decimals)}`;

  const colWidths = cols.map(({ col, idx }) => {
    let maxLen = col.label.length + 3;
    for (let r = 0; r < Math.min(spec.rows.length, 200); r += 1) {
      const txt = formatCellValue(spec.rows[r][idx], col, opts.decimals);
      if (txt.length + 2 > maxLen) maxLen = txt.length + 2;
    }
    return Math.min(260, Math.max(58, Math.round(maxLen * 6.8)));
  });

  const colDefs = colWidths
    .map((w) => `      <Column ss:AutoFitWidth="0" ss:Width="${w}"/>`)
    .join('\n');

  const headerCells = cols
    .map(
      ({ col }) =>
        `        <Cell ss:StyleID="${opts.excelBoldHeader ? 'sHeader' : 'sPlainHeader'}"><Data ss:Type="String">${escapeXml(col.label)}</Data></Cell>`
    )
    .join('\n');

  const dataRows = spec.rows
    .map((row, rIdx) => {
      const zebra = opts.excelZebraRows && rIdx % 2 === 1;
      const cells = cols
        .map(({ col, idx }) => {
          const raw = row[idx];
          const isNumeric = typeof raw === 'number' && Number.isFinite(raw);
          const styleId = isNumeric
            ? zebra
              ? 'sNumAlt'
              : 'sNum'
            : zebra
              ? 'sTxtAlt'
              : 'sTxt';
          if (isNumeric) {
            const rounded =
              opts.decimals === 'auto'
                ? col.decimals !== undefined
                  ? Number(raw.toFixed(col.decimals))
                  : raw
                : col.decimals === 0 && Number.isInteger(raw)
                  ? raw
                  : Number(raw.toFixed(opts.decimals));
            return `        <Cell ss:StyleID="${styleId}"><Data ss:Type="Number">${rounded}</Data></Cell>`;
          }
          const txt = formatCellValue(raw, col, opts.decimals);
          return `        <Cell ss:StyleID="${styleId}"><Data ss:Type="String">${escapeXml(txt)}</Data></Cell>`;
        })
        .join('\n');
      return `      <Row>\n${cells}\n      </Row>`;
    })
    .join('\n');

  const freezePaneXml = opts.excelFreezeHeader
    ? `    <WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">
      <FreezePanes/>
      <FrozenNoSplit/>
      <SplitHorizontal>1</SplitHorizontal>
      <TopRowBottomPane>1</TopRowBottomPane>
      <ActivePane>2</ActivePane>
    </WorksheetOptions>`
    : '';

  const numFmtTag = numFormatStr ? `\n      <NumberFormat ss:Format="${escapeXml(numFormatStr)}"/>` : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#111827"/>
    </Style>
    <Style ss:ID="sHeader">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#0F172A"/>
      <Interior ss:Color="#EEF2F7" ss:Pattern="Solid"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
      </Borders>
    </Style>
    <Style ss:ID="sPlainHeader">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#0F172A"/>
      <Borders>
        <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
      </Borders>
    </Style>
    <Style ss:ID="sTxt">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#111827"/>
    </Style>
    <Style ss:ID="sTxtAlt">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#111827"/>
      <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="sNum">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#111827"/>
      <Alignment ss:Horizontal="Right"/>${numFmtTag}
    </Style>
    <Style ss:ID="sNumAlt">
      <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#111827"/>
      <Alignment ss:Horizontal="Right"/>
      <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>${numFmtTag}
    </Style>
  </Styles>
  <Worksheet ss:Name="${safeSheet}">
    <Table>
${colDefs}
      <Row>
${headerCells}
      </Row>
${dataRows}
    </Table>
${freezePaneXml}
  </Worksheet>
</Workbook>
`;
}

export function buildLatexTable(spec: TableExportSpec, opts: TableExportOptions): string {
  const cols = getActiveColumns(spec, opts);
  const aligns = cols.map(({ col }) => {
    if (opts.latexAlign === 'center') return 'c';
    if (opts.latexAlign === 'left') return 'l';
    if (col.align) return col.align;
    return col.numeric ? 'r' : 'l';
  });

  const colSpec = opts.latexStyle === 'grid' ? `|${aligns.join('|')}|` : aligns.join('');
  const headerLine = `${cols.map(({ col }) => `\\textbf{${escapeLatex(col.label)}}`).join(' & ')} \\\\`;
  const bodyLines = spec.rows.map((row) => {
    const cells = cols.map(({ col, idx }) => {
      const txt = formatCellValue(row[idx], col, opts.decimals);
      return txt === '' ? '---' : escapeLatex(txt);
    });
    return `${cells.join(' & ')} \\\\`;
  });

  const indent = opts.latexWrapTable ? '  ' : '';
  const tabLines: string[] = [];
  if (opts.latexStyle === 'booktabs') {
    tabLines.push(`${indent}\\begin{tabular}{${colSpec}}`);
    tabLines.push(`${indent}  \\toprule`);
    tabLines.push(`${indent}  ${headerLine}`);
    tabLines.push(`${indent}  \\midrule`);
    for (const line of bodyLines) tabLines.push(`${indent}  ${line}`);
    tabLines.push(`${indent}  \\bottomrule`);
    tabLines.push(`${indent}\\end{tabular}`);
  } else if (opts.latexStyle === 'grid') {
    tabLines.push(`${indent}\\begin{tabular}{${colSpec}}`);
    tabLines.push(`${indent}  \\hline`);
    tabLines.push(`${indent}  ${headerLine}`);
    tabLines.push(`${indent}  \\hline`);
    for (const line of bodyLines) {
      tabLines.push(`${indent}  ${line}`);
      tabLines.push(`${indent}  \\hline`);
    }
    tabLines.push(`${indent}\\end{tabular}`);
  } else {
    tabLines.push(`${indent}\\begin{tabular}{${colSpec}}`);
    tabLines.push(`${indent}  ${headerLine}`);
    tabLines.push(`${indent}  \\hline`);
    for (const line of bodyLines) tabLines.push(`${indent}  ${line}`);
    tabLines.push(`${indent}\\end{tabular}`);
  }

  if (!opts.latexWrapTable) {
    return `${tabLines.join('\n')}\n`;
  }

  const lines: string[] = [];
  if (opts.latexStyle === 'booktabs') {
    lines.push('% Requires \\usepackage{booktabs}');
  }
  lines.push('\\begin{table}[htbp]');
  lines.push('  \\centering');
  if (opts.caption.trim()) {
    lines.push(`  \\caption{${escapeLatex(opts.caption.trim())}}`);
  }
  if (opts.latexLabel.trim()) {
    lines.push(`  \\label{${opts.latexLabel.trim()}}`);
  }
  lines.push(...tabLines);
  lines.push('\\end{table}');
  return `${lines.join('\n')}\n`;
}

export function buildDelimitedCsv(spec: TableExportSpec, opts: TableExportOptions): string {
  const cols = getActiveColumns(spec, opts);
  const sep = opts.csvDelimiter;
  const escapeCell = (val: string) => {
    if (val.includes(sep) || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const lines = [
    cols.map(({ col }) => escapeCell(col.label)).join(sep),
    ...spec.rows.map((row) =>
      cols.map(({ col, idx }) => escapeCell(formatCellValue(row[idx], col, opts.decimals))).join(sep)
    ),
  ];
  return `\uFEFF${lines.join('\n')}\n`;
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function downloadExcelTable(spec: TableExportSpec, opts: TableExportOptions) {
  const base = sanitizeFilename(spec.filenameBase, 'eigenblick_table');
  const xml = buildExcelXml(spec, opts);
  triggerDownload(`${base}.xls`, xml, 'application/vnd.ms-excel;charset=utf-8');
}

export function downloadLatexTable(spec: TableExportSpec, opts: TableExportOptions) {
  const base = sanitizeFilename(spec.filenameBase, 'eigenblick_table');
  const tex = buildLatexTable(spec, opts);
  triggerDownload(`${base}.tex`, tex, 'application/x-tex;charset=utf-8');
}

export function downloadCustomCsv(spec: TableExportSpec, opts: TableExportOptions) {
  const base = sanitizeFilename(spec.filenameBase, 'eigenblick_table');
  const ext = opts.csvDelimiter === '\t' ? 'tsv' : 'csv';
  const csv = buildDelimitedCsv(spec, opts);
  triggerDownload(`${base}.${ext}`, csv, 'text/csv;charset=utf-8');
}
