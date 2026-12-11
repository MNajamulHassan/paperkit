# Paperkit — simple online file converter & PDF editor

Paperkit is a free, no-sign-up web app for converting and editing documents, inspired by tools like iLovePDF and TinyWow but built from scratch. Pick a tool, drop a file, download the result.

> Web Application Development — Assignment 2 · Muhammad Najam-ul-Hassan · BS Software Engineering, Riphah International University

![Home](docs/screenshots/home.png)

## Tools (16)

| Category | Tools | Runs on |
|---|---|---|
| **Convert to PDF** | Word → PDF, Excel → PDF, PowerPoint → PDF, JPG/PNG → PDF | Server (LibreOffice) / browser |
| **Convert from PDF** | PDF → Word, PDF → Excel, PDF → PowerPoint, PDF → JPG | Server / browser |
| **Images** | JPG → PNG, PNG → JPG (quality slider) | Browser |
| **Organize** | Compress PDF, Merge PDF (re-orderable), Split PDF (page ranges), Rotate PDF | Server (Ghostscript) / browser |
| **Edit** | **PDF editor**, Add watermark, Add page numbers | Browser |

### PDF editor

A full in-browser editor (`#/tool/edit-pdf`):

- **Add text** (multi-line, any colour/size), **draw** freehand, **highlight**, **rectangles**, **white-out** to cover existing content, and **insert images**
- **Select, move and delete** any edit; double-click text to change it
- **Delete / restore pages**
- **Undo** (Ctrl+Z) and keyboard shortcuts (Delete, Escape)
- Edits are written into the real PDF with `pdf-lib`, so the downloaded file opens in any PDF reader

## How it works

```
Browser (HTML/CSS/vanilla JS modules)
 ├─ pdf.js      → renders PDF pages (editor, PDF→JPG)
 ├─ pdf-lib     → merge, split, rotate, watermark, page numbers, image→PDF, editor save
 └─ <canvas>    → JPG ⇄ PNG re-encoding
        │  fetch POST /api/convert/:tool  (multipart upload)
        ▼
Node.js + Express server
 ├─ LibreOffice (headless) → Word/Excel/PPT → PDF, PDF → Word/PPT
 ├─ pdf.js text layout     → PDF → Excel (rows by baseline, columns by clustered x-positions)
 └─ Ghostscript            → Compress PDF
```

Files are processed in a private temp folder and **deleted immediately** after the response is sent. Image and most PDF tools never leave the browser.

## UI/UX principles applied

- **One clear path**: choose tool → upload → options → download. Every step has one primary button
- **Familiar patterns**: searchable tool grid with category filters, drag-and-drop upload zone, progress spinner, success screen with auto-download
- **Recognition over recall**: each tool's icon shows its *from → to* formats in colour (red PDF, blue Word, green Excel, orange PowerPoint)
- **Error prevention**: wrong file types and files over 50 MB are rejected with a clear message before upload; page ranges are validated
- **Feedback**: toasts for errors and success, compression savings shown ("62% smaller · 4.1 MB → 1.6 MB")
- **Responsive**: works from phones (tap to pick files, stacked layout) to wide desktops
- **Accessible**: keyboard reachable, labelled controls, ARIA live regions, visible focus, reduced-motion support

## Run locally

Requirements: **Node.js 20+**, **LibreOffice** (`soffice` on PATH) and **Ghostscript** (`gs`) for the server-side tools.

```bash
npm install
npm start          # http://localhost:3000
npm test           # API + conversion tests (node:test)
```

Environment variables (optional): `PORT`, `MAX_UPLOAD_MB` (default 50), `SOFFICE_PATH`, `GS_PATH`.

## Project structure

```
├── server/
│   ├── index.js      # Express app: static files, upload validation, /api/convert/:tool
│   └── convert.js    # LibreOffice, Ghostscript and PDF→Excel conversions
├── public/
│   ├── index.html
│   ├── css/app.css
│   └── js/
│       ├── app.js     # router, home grid, upload → options → result flow
│       ├── tools.js   # tool registry and in-browser conversions
│       ├── editor.js  # PDF editor
│       └── ranges.js  # page-range parser ("1-3, 5, 8-")
├── tests/server.test.js
└── docs/screenshots/
```

## Screenshots

| Tool page | Mobile |
|---|---|
| ![Tool](docs/screenshots/tool.png) | <img src="docs/screenshots/mobile.png" width="260"> |

## License

MIT © Muhammad Najam-ul-Hassan
