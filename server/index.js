import express from 'express';
import multer from 'multer';
import { mkdtemp, rm, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_TOOLS, convert } from './convert.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.env.PORT || 3000;
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 50);

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(root, 'public')));
// Browser libraries served from node_modules so the app works offline
app.use('/vendor/pdf-lib', express.static(path.join(root, 'node_modules/pdf-lib/dist')));
app.use('/vendor/pdfjs', express.static(path.join(root, 'node_modules/pdfjs-dist/build')));

const upload = multer({ dest: tmpdir(), limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 } });

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/convert/:tool', upload.single('file'), async (req, res) => {
  const spec = SERVER_TOOLS[req.params.tool];
  const file = req.file;
  let work;
  try {
    if (!spec) return res.status(404).json({ error: 'Unknown tool' });
    if (!file) return res.status(400).json({ error: 'No file uploaded' });
    const ext = path.extname(file.originalname).toLowerCase();
    if (!spec.accept.includes(ext)) {
      return res.status(415).json({ error: `This tool accepts ${spec.accept.join(', ')} files` });
    }
    // keep the original extension: LibreOffice picks its import filter from it
    work = await mkdtemp(path.join(tmpdir(), 'paperkit-up-'));
    const safeBase = path.basename(file.originalname, ext).replace(/[^\w.-]+/g, '_').slice(0, 80) || 'file';
    const input = path.join(work, safeBase + ext);
    await rename(file.path, input);

    const output = await convert(req.params.tool, input, { level: String(req.body?.level || '') });
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeBase}${req.params.tool === 'compress-pdf' ? '-compressed' : ''}.${spec.out}"`,
    }).send(output);
  } catch (err) {
    console.error(`[${req.params.tool}]`, err.message);
    res.status(500).json({ error: 'Conversion failed. Check the file is not corrupted or password-protected.' });
  } finally {
    if (file) await rm(file.path, { force: true });
    if (work) await rm(work, { recursive: true, force: true });
  }
});

// Upload-size and other multer errors
app.use((err, _req, res, _next) => {
  const msg = err.code === 'LIMIT_FILE_SIZE' ? `File is larger than ${MAX_MB} MB` : 'Upload failed';
  res.status(400).json({ error: msg });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => console.log(`Paperkit running at http://localhost:${PORT}`));
}
export default app;
