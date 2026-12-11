// Server-side conversions: Office <-> PDF through LibreOffice, PDF -> Excel through pdf.js text layout.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ExcelJS from 'exceljs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const run = promisify(execFile);
const SOFFICE = process.env.SOFFICE_PATH || 'soffice';

// tool -> accepted input extensions, output extension, LibreOffice import filter (for PDF input)
export const SERVER_TOOLS = {
  'word-to-pdf':  { accept: ['.doc', '.docx', '.odt', '.rtf', '.txt'], out: 'pdf' },
  'excel-to-pdf': { accept: ['.xls', '.xlsx', '.ods', '.csv'], out: 'pdf' },
  'ppt-to-pdf':   { accept: ['.ppt', '.pptx', '.odp'], out: 'pdf' },
  'pdf-to-word':  { accept: ['.pdf'], out: 'docx', filter: 'writer_pdf_import' },
  'pdf-to-ppt':   { accept: ['.pdf'], out: 'pptx', filter: 'impress_pdf_import' },
  'pdf-to-excel': { accept: ['.pdf'], out: 'xlsx' },
  'compress-pdf': { accept: ['.pdf'], out: 'pdf' },
};

const GS_LEVELS = { low: '/printer', medium: '/ebook', high: '/screen' };

/** Shrink a PDF with Ghostscript (downsamples images, subsets fonts). */
async function compress(inputPath, level) {
  const work = await mkdtemp(path.join(tmpdir(), 'paperkit-gs-'));
  try {
    const out = path.join(work, 'out.pdf');
    await run(process.env.GS_PATH || 'gs', [
      '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.5', `-dPDFSETTINGS=${GS_LEVELS[level] || GS_LEVELS.medium}`,
      '-dNOPAUSE', '-dQUIET', '-dBATCH', '-dSAFER', `-sOutputFile=${out}`, inputPath,
    ], { timeout: 120_000 });
    const [before, after] = await Promise.all([readFile(inputPath), readFile(out)]);
    return after.length < before.length ? after : before; // never hand back a bigger file
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** Convert one file with LibreOffice; returns the output Buffer. */
async function libreoffice(inputPath, outExt, filter) {
  const work = await mkdtemp(path.join(tmpdir(), 'paperkit-lo-'));
  try {
    const args = [
      '--headless', '--norestore', '--nolockcheck',
      // private profile per job so conversions can run in parallel
      `-env:UserInstallation=file://${work}/profile`,
      ...(filter ? [`--infilter=${filter}`] : []),
      '--convert-to', outExt, '--outdir', work, inputPath,
    ];
    await run(SOFFICE, args, { timeout: 120_000 });
    const produced = (await readdir(work)).find(f => f.endsWith('.' + outExt));
    if (!produced) throw new Error('LibreOffice did not produce an output file');
    return await readFile(path.join(work, produced));
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/**
 * Rebuild table structure from a PDF's text positions: rows by y, columns by clustered x.
 * shortcut: works for text-based PDFs with column-aligned tables; scanned PDFs need OCR.
 */
export async function pdfToExcel(buffer) {
  const pdf = await getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false }).promise;
  const book = new ExcelJS.Workbook();
  book.creator = 'Paperkit';
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const items = (await page.getTextContent()).items
      .filter(i => i.str && i.str.trim())
      .map(i => ({ str: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width }));
    const sheet = book.addWorksheet(`Page ${p}`);
    if (!items.length) { sheet.addRow(['(no extractable text on this page)']); continue; }

    // rows: group items whose baseline is within 3pt
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows = [];
    for (const it of items) {
      const row = rows.at(-1);
      if (row && Math.abs(row.y - it.y) <= 3) row.items.push(it);
      else rows.push({ y: it.y, items: [it] });
    }
    // merge fragments that touch horizontally into one cell
    for (const row of rows) {
      row.items.sort((a, b) => a.x - b.x);
      const cells = [];
      for (const it of row.items) {
        const last = cells.at(-1);
        if (last && it.x - (last.x + last.w) < 6) { last.str += (it.x - (last.x + last.w) > 1 ? ' ' : '') + it.str; last.w = it.x + it.w - last.x; }
        else cells.push({ ...it });
      }
      row.cells = cells;
    }
    // columns: cluster cell start positions within 12pt
    const anchors = [];
    for (const x of rows.flatMap(r => r.cells.map(c => c.x)).sort((a, b) => a - b)) {
      if (!anchors.length || x - anchors.at(-1) > 12) anchors.push(x);
    }
    const colOf = x => { let i = 0; while (i + 1 < anchors.length && anchors[i + 1] <= x + 0.5) i++; return i; };
    for (const row of rows) {
      const values = [];
      for (const c of row.cells) {
        const i = colOf(c.x);
        const num = /^-?[\d,]+(\.\d+)?$/.test(c.str) ? Number(c.str.replace(/,/g, '')) : null;
        values[i] = values[i] != null ? `${values[i]} ${c.str}` : (num ?? c.str);
      }
      sheet.addRow(values);
    }
    sheet.columns.forEach(col => { col.width = Math.min(50, Math.max(10, ...col.values.filter(Boolean).map(v => String(v).length + 2))); });
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

/** Run a server tool on an uploaded file. */
export async function convert(tool, inputPath, opts = {}) {
  const spec = SERVER_TOOLS[tool];
  if (tool === 'compress-pdf') return compress(inputPath, opts.level);
  if (tool === 'pdf-to-excel') return pdfToExcel(await readFile(inputPath));
  return libreoffice(inputPath, spec.out, spec.filter);
}
