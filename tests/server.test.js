import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import ExcelJS from 'exceljs';
import app from '../server/index.js';
import { parseRanges } from '../public/js/ranges.js';

let server, base;
before(() => new Promise(r => { server = app.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); }); }));
after(() => server.close());

const post = (tool, name, data) => {
  const fd = new FormData();
  fd.append('file', new Blob([data]), name);
  return fetch(`${base}/api/convert/${tool}`, { method: 'POST', body: fd });
};

test('parseRanges handles single pages, ranges and open ends', () => {
  assert.deepEqual(parseRanges('1-3, 5, 8-', 9), [[0, 1, 2], [4], [7, 8]]);
  assert.throws(() => parseRanges('4-2', 9));
  assert.throws(() => parseRanges('12', 9));
  assert.throws(() => parseRanges('abc', 9));
});

test('rejects unknown tools and wrong file types', async () => {
  assert.equal((await post('nope', 'a.pdf', 'x')).status, 404);
  assert.equal((await post('word-to-pdf', 'a.exe', 'x')).status, 415);
});

test('word-to-pdf converts a document with LibreOffice', { timeout: 120_000 }, async () => {
  const res = await post('word-to-pdf', 'notes.txt', 'Hello from Paperkit');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /notes\.pdf/);
  const pdf = await PDFDocument.load(await res.arrayBuffer());
  assert.equal(pdf.getPageCount(), 1);
});

test('pdf-to-excel rebuilds rows and columns from a table PDF', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([600, 400]);
  const rows = [['Item', 'Qty', 'Price'], ['Apples', '3', '1.50'], ['Pears', '12', '2.25']];
  rows.forEach((r, i) => r.forEach((cell, j) => page.drawText(cell, { x: 50 + j * 150, y: 350 - i * 20, size: 12, font })));
  const res = await post('pdf-to-excel', 'table.pdf', await doc.save());
  assert.equal(res.status, 200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await res.arrayBuffer());
  const sheet = book.getWorksheet('Page 1');
  assert.deepEqual(sheet.getRow(1).values.slice(1), ['Item', 'Qty', 'Price']);
  assert.deepEqual(sheet.getRow(3).values.slice(1), ['Pears', 12, 2.25]);
});

test('compress-pdf never returns a larger file', { timeout: 60_000 }, async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 5; i++) doc.addPage().drawText(`Page ${i + 1}`, { x: 50, y: 700, size: 24, font });
  const input = await doc.save({ useObjectStreams: false });
  const res = await post('compress-pdf', 'big.pdf', input);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /big-compressed\.pdf/);
  const out = new Uint8Array(await res.arrayBuffer());
  assert.ok(out.length <= input.length);
  assert.equal((await PDFDocument.load(out)).getPageCount(), 5);
});
