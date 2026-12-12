// Tool registry. Each tool: id, name, desc, cat, from/to (icon formats), accept, multiple, server?, options?, run(files, opts)
import { PDFDocument, degrees, rgb, StandardFonts } from 'pdf-lib';
import * as pdfjs from 'pdfjs';
import { parseRanges } from 'pk/ranges.js';

pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
export { pdfjs };

const base = name => name.replace(/\.[^.]+$/, '');
const bytes = f => f.arrayBuffer();
const pdfBlob = u8 => new Blob([u8], { type: 'application/pdf' });

async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

async function reencode(file, type, quality, background) {
  const img = await loadImage(file);
  const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
  const ctx = c.getContext('2d');
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, c.width, c.height); } // JPG has no alpha
  ctx.drawImage(img, 0, 0);
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Encoding failed')), type, quality));
}

async function server(tool, file, opts = {}) {
  if (location.protocol === 'file:') throw new Error('This tool converts on the Paperkit server (LibreOffice / Ghostscript). Run npm install && npm start in the project folder, then open http://localhost:3000. Every other tool works right here.');
  const fd = new FormData();
  for (const [k, v] of Object.entries(opts)) fd.append(k, v);
  fd.append('file', file);
  const res = await fetch(`/api/convert/${tool}`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Server error ${res.status}`);
  const name = res.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] || 'converted';
  return { name, blob: await res.blob() };
}
const serverTool = id => async (files, opts) => Promise.all(files.map(f => server(id, f, opts)));

const OFFICE = 'Converted on the server with LibreOffice; your file is deleted right after.';

export const TOOLS = [
  // ---- Convert to PDF
  { id: 'word-to-pdf', name: 'Word to PDF', cat: 'convert', from: 'DOC', to: 'PDF', accept: '.doc,.docx,.odt,.rtf,.txt', multiple: true, server: true,
    desc: 'Turn DOC and DOCX documents into PDFs that look the same everywhere.', note: OFFICE, run: serverTool('word-to-pdf') },
  { id: 'excel-to-pdf', name: 'Excel to PDF', cat: 'convert', from: 'XLS', to: 'PDF', accept: '.xls,.xlsx,.ods,.csv', multiple: true, server: true,
    desc: 'Make spreadsheets easy to share and print as PDF.', note: OFFICE, run: serverTool('excel-to-pdf') },
  { id: 'ppt-to-pdf', name: 'PowerPoint to PDF', cat: 'convert', from: 'PPT', to: 'PDF', accept: '.ppt,.pptx,.odp', multiple: true, server: true,
    desc: 'Convert PPT and PPTX slideshows to PDF, one slide per page.', note: OFFICE, run: serverTool('ppt-to-pdf') },
  { id: 'image-to-pdf', name: 'JPG to PDF', cat: 'convert', from: 'JPG', to: 'PDF', accept: 'image/jpeg,image/png', multiple: true, sortable: true,
    desc: 'Combine JPG and PNG images into one PDF, in the order you choose.',
    options: [{ id: 'margin', label: 'Page margin', type: 'select', choices: [['0', 'None'], ['24', 'Small'], ['48', 'Large']] }],
    async run(files, o) {
      const doc = await PDFDocument.create();
      const m = +o.margin;
      for (const f of files) {
        const data = await bytes(f);
        const img = f.type === 'image/png' ? await doc.embedPng(data) : await doc.embedJpg(data);
        const page = doc.addPage([img.width + m * 2, img.height + m * 2]);
        page.drawImage(img, { x: m, y: m, width: img.width, height: img.height });
      }
      return [{ name: files.length > 1 ? 'images.pdf' : base(files[0].name) + '.pdf', blob: pdfBlob(await doc.save()) }];
    } },
  // ---- Convert from PDF
  { id: 'pdf-to-word', name: 'PDF to Word', cat: 'convert', from: 'PDF', to: 'DOC', accept: '.pdf', multiple: true, server: true,
    desc: 'Turn PDFs into editable DOCX documents.', note: OFFICE, run: serverTool('pdf-to-word') },
  { id: 'pdf-to-excel', name: 'PDF to Excel', cat: 'convert', from: 'PDF', to: 'XLS', accept: '.pdf', multiple: true, server: true,
    desc: 'Pull tables out of PDFs into Excel spreadsheets, one sheet per page.', note: 'Works on text-based PDFs; scanned pages need OCR first.', run: serverTool('pdf-to-excel') },
  { id: 'pdf-to-ppt', name: 'PDF to PowerPoint', cat: 'convert', from: 'PDF', to: 'PPT', accept: '.pdf', multiple: true, server: true,
    desc: 'Turn each PDF page into an editable PPTX slide.', note: OFFICE, run: serverTool('pdf-to-ppt') },
  { id: 'pdf-to-jpg', name: 'PDF to JPG', cat: 'convert', from: 'PDF', to: 'JPG', accept: '.pdf', multiple: false,
    desc: 'Save every page of a PDF as a high-quality JPG image.',
    options: [{ id: 'scale', label: 'Image quality', type: 'select', choices: [['1.5', 'Normal (108 dpi)'], ['2.5', 'High (180 dpi)'], ['4', 'Very high (288 dpi)']] }],
    async run([f], o) {
      const pdf = await pdfjs.getDocument({ data: await bytes(f) }).promise;
      const out = [];
      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const vp = page.getViewport({ scale: +o.scale });
        const c = Object.assign(document.createElement('canvas'), { width: vp.width, height: vp.height });
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        out.push({ name: `${base(f.name)}-page-${p}.jpg`, blob: await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)) });
      }
      return out;
    } },
  // ---- Image formats
  { id: 'jpg-to-png', name: 'JPG to PNG', cat: 'convert', from: 'JPG', to: 'PNG', accept: 'image/jpeg,image/webp', multiple: true,
    desc: 'Convert JPG photos to lossless PNG images.',
    run: files => Promise.all(files.map(async f => ({ name: base(f.name) + '.png', blob: await reencode(f, 'image/png') }))) },
  { id: 'png-to-jpg', name: 'PNG to JPG', cat: 'convert', from: 'PNG', to: 'JPG', accept: 'image/png,image/webp', multiple: true,
    desc: 'Convert PNG images to smaller JPG files. Transparent areas become white.',
    options: [{ id: 'quality', label: 'JPG quality', type: 'range', min: 50, max: 100, value: 90, unit: '%' }],
    run: (files, o) => Promise.all(files.map(async f => ({ name: base(f.name) + '.jpg', blob: await reencode(f, 'image/jpeg', o.quality / 100, '#fff') }))) },
  // ---- Organize
  { id: 'compress-pdf', name: 'Compress PDF', cat: 'organize', from: 'PDF', to: 'PDF', icon: 'compress', accept: '.pdf', multiple: true, server: true,
    desc: 'Make PDF files smaller so they are easy to email and upload.', note: 'Compressed on the server with Ghostscript; your file is deleted right after.',
    options: [{ id: 'level', label: 'Compression', type: 'select', choices: [['medium', 'Recommended (good quality)'], ['high', 'Extreme (smallest file)'], ['low', 'Light (best quality)']] }],
    run: serverTool('compress-pdf') },
  { id: 'merge-pdf', name: 'Merge PDF', cat: 'organize', from: 'PDF', to: 'PDF', icon: 'merge', accept: '.pdf', multiple: true, sortable: true, min: 2,
    desc: 'Combine several PDFs into one file, in the order you want.',
    async run(files) {
      const doc = await PDFDocument.create();
      for (const f of files) {
        const src = await PDFDocument.load(await bytes(f), { ignoreEncryption: true });
        (await doc.copyPages(src, src.getPageIndices())).forEach(p => doc.addPage(p));
      }
      return [{ name: 'merged.pdf', blob: pdfBlob(await doc.save()) }];
    } },
  { id: 'split-pdf', name: 'Split PDF', cat: 'organize', from: 'PDF', to: 'PDF', icon: 'split', accept: '.pdf', multiple: false,
    desc: 'Extract page ranges into separate PDF files.',
    options: [{ id: 'ranges', label: 'Page ranges (e.g. 1-3, 5, 8-)', type: 'text', value: '1-' }],
    async run([f], o) {
      const src = await PDFDocument.load(await bytes(f), { ignoreEncryption: true });
      const out = [];
      for (const idx of parseRanges(o.ranges, src.getPageCount())) {
        const doc = await PDFDocument.create();
        (await doc.copyPages(src, idx)).forEach(p => doc.addPage(p));
        const label = idx.length > 1 ? `${idx[0] + 1}-${idx.at(-1) + 1}` : `${idx[0] + 1}`;
        out.push({ name: `${base(f.name)}-pages-${label}.pdf`, blob: pdfBlob(await doc.save()) });
      }
      return out;
    } },
  { id: 'rotate-pdf', name: 'Rotate PDF', cat: 'organize', from: 'PDF', to: 'PDF', icon: 'rotate', accept: '.pdf', multiple: true,
    desc: 'Rotate all pages of your PDFs and save them that way.',
    options: [{ id: 'angle', label: 'Rotation', type: 'select', choices: [['90', '90° clockwise'], ['180', '180°'], ['270', '90° anticlockwise']] }],
    run: (files, o) => Promise.all(files.map(async f => {
      const doc = await PDFDocument.load(await bytes(f), { ignoreEncryption: true });
      doc.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + +o.angle) % 360)));
      return { name: base(f.name) + '-rotated.pdf', blob: pdfBlob(await doc.save()) };
    })) },
  // ---- Edit
  { id: 'edit-pdf', name: 'Edit PDF', cat: 'edit', from: 'PDF', to: 'PDF', icon: 'edit', accept: '.pdf', multiple: false, editor: true,
    desc: 'Add text, drawings, highlights, shapes and images to a PDF, or delete pages.' },
  { id: 'watermark-pdf', name: 'Add watermark', cat: 'edit', from: 'PDF', to: 'PDF', icon: 'stamp', accept: '.pdf', multiple: true,
    desc: 'Stamp text diagonally across every page of your PDF.',
    options: [
      { id: 'text', label: 'Watermark text', type: 'text', value: 'CONFIDENTIAL' },
      { id: 'opacity', label: 'Opacity', type: 'range', min: 10, max: 80, value: 25, unit: '%' },
    ],
    run: (files, o) => Promise.all(files.map(async f => {
      if (!o.text.trim()) throw new Error('Enter watermark text');
      const doc = await PDFDocument.load(await bytes(f), { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      for (const page of doc.getPages()) {
        const { width, height } = page.getSize();
        const size = Math.min(width, height) / Math.max(6, o.text.length * 0.6);
        const tw = font.widthOfTextAtSize(o.text, size);
        const a = Math.atan2(height, width);
        page.drawText(o.text, {
          x: width / 2 - (tw / 2) * Math.cos(a), y: height / 2 - (tw / 2) * Math.sin(a),
          size, font, color: rgb(0.85, 0.15, 0.15), opacity: o.opacity / 100, rotate: degrees((a * 180) / Math.PI),
        });
      }
      return { name: base(f.name) + '-watermarked.pdf', blob: pdfBlob(await doc.save()) };
    })) },
  { id: 'page-numbers', name: 'Add page numbers', cat: 'edit', from: 'PDF', to: 'PDF', icon: 'numbers', accept: '.pdf', multiple: true,
    desc: 'Number every page of your PDF at the bottom.',
    options: [{ id: 'pos', label: 'Position', type: 'select', choices: [['center', 'Bottom centre'], ['right', 'Bottom right'], ['left', 'Bottom left']] },
              { id: 'fmt', label: 'Format', type: 'select', choices: [['n', '1'], ['n/t', '1 / 10'], ['Page n of t', 'Page 1 of 10']] }],
    run: (files, o) => Promise.all(files.map(async f => {
      const doc = await PDFDocument.load(await bytes(f), { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pages = doc.getPages();
      pages.forEach((page, i) => {
        const label = o.fmt.replace('n', i + 1).replace('t', pages.length);
        const { width } = page.getSize();
        const tw = font.widthOfTextAtSize(label, 10);
        const x = o.pos === 'center' ? (width - tw) / 2 : o.pos === 'right' ? width - tw - 36 : 36;
        page.drawText(label, { x, y: 24, size: 10, font, color: rgb(0.25, 0.25, 0.3) });
      });
      return { name: base(f.name) + '-numbered.pdf', blob: pdfBlob(await doc.save()) };
    })) },
];

export const CATEGORIES = [['all', 'All tools'], ['convert', 'Convert'], ['organize', 'Organize'], ['edit', 'Edit']];
