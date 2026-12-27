export type CsvCell = string | number | boolean | null | undefined;

export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: CsvCell[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}\r\n`;
}

export function sanitizeFilename(raw: string, fallback = 'eigenblick'): string {
  const cleaned = raw.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 600);
}

export function downloadCsv(filename: string, headers: string[], rows: CsvCell[][]): void {
  const csv = buildCsv(headers, rows);
  const finalName = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`;
  downloadTextFile(finalName, csv, 'text/csv;charset=utf-8');
}

export function downloadSvg(filename: string, svgMarkup: string): void {
  const finalName = filename.toLowerCase().endsWith('.svg') ? filename : `${filename}.svg`;
  const withHeader = svgMarkup.trim().startsWith('<?xml')
    ? svgMarkup
    : `<?xml version="1.0" encoding="UTF-8"?>\n${svgMarkup}`;
  downloadTextFile(finalName, withHeader, 'image/svg+xml;charset=utf-8');
}
