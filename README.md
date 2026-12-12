# 📄 Paperkit: free file converter & PDF editor

**Paperkit converts and edits documents in your browser, with no sign-up, no watermarks and no ads.** It handles Word, Excel and PowerPoint to and from PDF, JPG ⇄ PNG, merging, splitting, compressing and rotating PDFs, and editing a PDF directly. Pick a tool, drop a file, download the result.

<p align="center">
  <img alt="16 tools" src="https://img.shields.io/badge/tools-16-302CF5?style=for-the-badge&labelColor=0F0E2A">
  &nbsp;
  <img alt="Node.js 20+" src="https://img.shields.io/badge/node-20%2B-302CF5?style=for-the-badge&logo=nodedotjs&logoColor=white&labelColor=0F0E2A">
  &nbsp;
  <img alt="Tests: node:test" src="https://img.shields.io/badge/tests-node%3Atest-302CF5?style=for-the-badge&labelColor=0F0E2A">
  &nbsp;
  <img alt="Docker" src="https://img.shields.io/badge/docker-ready-302CF5?style=for-the-badge&logo=docker&logoColor=white&labelColor=0F0E2A">
  &nbsp;
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-302CF5?style=for-the-badge&labelColor=0F0E2A"></a>
</p>

![Paperkit home: a searchable grid of file tools grouped by category](docs/screenshots/home.png)

<table>
<tr>
<td><img src="docs/screenshots/editor.png" alt="The PDF editor: a toolbar for text, drawing, highlight, shapes, white-out and images over a rendered PDF page"></td>
<td><img src="docs/screenshots/tool.png" alt="A tool page with the drag-and-drop upload zone"></td>
<td width="20%"><img src="docs/screenshots/mobile.png" alt="Mobile layout"></td>
</tr>
<tr align="center"><td><b>PDF editor</b></td><td><b>Tool page</b> · drop a file</td><td><b>Mobile</b></td></tr>
</table>

## Why Paperkit

| | |
|---|---|
| ⚡ **Three steps, every time** | Choose a tool, drop a file, download. Each step has one primary button, and the result downloads by itself |
| 🔒 **Private by design** | Image and most PDF tools run entirely in your browser. Office conversions use a private temp folder that is **deleted as soon as the response is sent** |
| ✏️ **A real PDF editor** | Text, freehand drawing, highlight, rectangles, white-out, images, move/delete, delete pages, undo. Saved into the actual PDF |
| 📊 **PDF → Excel that keeps tables** | Rebuilds rows from text baselines and columns from clustered x-positions, and turns numbers back into numbers |
| 🗜️ **Compression that never backfires** | Three Ghostscript levels; if the result would be bigger, you get your original back |
| 🔍 **Find tools fast** | Search and category chips; every icon shows its *from → to* formats in colour |
| 📱 **Works on phones** | Tap to pick files, with a stacked layout and large targets |

## 🧰 Tools

| Category | Tools | Runs on |
|---|---|---|
| **Convert to PDF** | Word → PDF · Excel → PDF · PowerPoint → PDF · JPG/PNG → PDF | Server (LibreOffice) / browser |
| **Convert from PDF** | PDF → Word · PDF → Excel · PDF → PowerPoint · PDF → JPG | Server / browser |
| **Images** | JPG → PNG · PNG → JPG (quality slider) | Browser |
| **Organize** | Compress · Merge (drag to reorder) · Split (page ranges like `1-3, 5, 8-`) · Rotate | Server (Ghostscript) / browser |
| **Edit** | PDF editor · Watermark · Page numbers | Browser |

## 🚀 Quick start

**Just looking? Double-click `index.html`.** No install needed: the PDF editor and every image and PDF tool (merge, split, rotate, JPG ↔ PDF, PNG ↔ JPG and more) run right in the browser from the folder. Only the Office conversions and Compress PDF need the server below, because they use LibreOffice and Ghostscript.

**With Docker (recommended: LibreOffice and Ghostscript are included):**

```bash
docker build -t paperkit .
docker run -p 3000:3000 paperkit     # → http://localhost:3000
```

**Without Docker** you need Node.js 20+, LibreOffice (`soffice`) and Ghostscript (`gs`):

```bash
npm install
npm start      # → http://localhost:3000
npm test       # API and conversion tests
npm run build:offline   # after editing public/js: refreshes public/js/offline.js for the double-click version
```

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `MAX_UPLOAD_MB` | `50` | Upload size limit |
| `SOFFICE_PATH` | `soffice` | LibreOffice binary |
| `GS_PATH` | `gs` | Ghostscript binary |

## ⚙️ How it works

```
Browser (vanilla JS modules, no build step)
 ├─ pdf.js    → renders pages (editor, PDF → JPG)
 ├─ pdf-lib   → merge, split, rotate, watermark, page numbers, image → PDF, editor save
 └─ <canvas>  → JPG ⇄ PNG re-encoding
        │  POST /api/convert/:tool  (multipart)
        ▼
Node.js + Express 5
 ├─ LibreOffice (headless, per-job profile) → Word/Excel/PPT → PDF, PDF → Word/PPT
 ├─ pdf.js text layout                      → PDF → Excel
 └─ Ghostscript                             → Compress PDF
```

**Safety:** unknown tools return 404 and wrong file types 415. Uploads are capped at 50 MB, file names are sanitised, and temp files are removed in a `finally` block.

<details><summary>Project structure</summary>

```
├── server/
│   ├── index.js      # Express app: static files, upload validation, /api/convert/:tool
│   └── convert.js    # LibreOffice, Ghostscript and PDF → Excel
├── public/
│   ├── index.html
│   ├── css/app.css
│   └── js/
│       ├── app.js     # router, home grid, upload → options → result flow
│       ├── tools.js   # tool registry and in-browser conversions
│       ├── editor.js  # PDF editor
│       └── ranges.js  # page-range parser
├── tests/server.test.js
└── Dockerfile
```
</details>

## ❓ FAQ

**Are my files uploaded?** Only for Office conversions, PDF → Excel and Compress, which need LibreOffice or Ghostscript. Everything else stays in your browser.

**Why does PDF → Word look different from the original?** PDFs store positioned text, not paragraphs, so LibreOffice rebuilds the layout as closely as it can. Scanned PDFs (images of text) need OCR, which Paperkit doesn't do yet.

**Can I edit text that is already in the PDF?** Cover it with **white-out**, then add new text on top. That's the same approach most free editors take.

## Credits

[pdf.js](https://mozilla.github.io/pdf.js/) (Apache-2.0) · [pdf-lib](https://pdf-lib.js.org/) (MIT) · [ExcelJS](https://github.com/exceljs/exceljs) (MIT) · [LibreOffice](https://www.libreoffice.org/) (MPL-2.0) · [Ghostscript](https://www.ghostscript.com/) (AGPL) · Express · Multer. UI inspired by TinyWow and iLovePDF; built from scratch.

<sub>Built for Web Application Development, Assignment 2 · BS Software Engineering, Riphah International University</sub>

MIT © Muhammad Najam-ul-Hassan. If Paperkit saved you a trip to a paywalled converter, a ⭐ helps.
