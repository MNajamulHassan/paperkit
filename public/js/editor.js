// PDF editor: pdf.js renders pages, an SVG overlay holds edits (in PDF points), pdf-lib writes them on save.
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { pdfjs } from 'pk/tools.js';
import { toast } from 'pk/app.js';

const NS = 'http://www.w3.org/2000/svg';
const TOOLS = [
  ['select', 'Select / move', '<path d="M5 3l14 8-6 2-3 6z"/>'],
  ['text', 'Add text', '<path d="M5 5h14M12 5v14"/>'],
  ['draw', 'Draw', '<path d="M4 20c4-1 4-6 8-8s5-6 8-8"/>'],
  ['highlight', 'Highlight', '<path d="M4 15h16v4H4zM8 15l4-10 4 10"/>'],
  ['rect', 'Rectangle', '<rect x="4" y="6" width="16" height="12" rx="1"/>'],
  ['whiteout', 'White-out (cover content)', '<rect x="4" y="6" width="16" height="12" rx="1" fill="currentColor" opacity=".25"/><path d="M8 12h8"/>'],
  ['image', 'Insert image', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 5 5 3-3 5 5"/>'],
];
const hexToRgb = h => rgb(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));

export async function openEditor(host, file, onClose) {
  const bytes = await file.arrayBuffer();
  let pdf;
  try { pdf = await pdfjs.getDocument({ data: bytes.slice(0) }).promise; }
  catch { toast('Could not open this PDF. It may be damaged or password-protected.', 'error'); return; }

  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    const vp = p.getViewport({ scale: 1 });
    pages.push({ p, w: vp.width, h: vp.height, deleted: false, annots: [] });
  }
  let tool = 'select', selected = null; // selected = { page, annot }
  const history = [];
  const snapshot = () => { history.push(JSON.stringify(pages.map(pg => ({ d: pg.deleted, a: pg.annots })))); if (history.length > 50) history.shift(); };

  host.innerHTML = `
    <section class="editor">
      <div class="ed-bar" role="toolbar" aria-label="Editing tools">
        <div class="ed-group">
          ${TOOLS.map(([id, label, svg]) => `<button class="tbtn" data-tool="${id}" aria-pressed="${id === tool}" title="${label}" aria-label="${label}"><svg viewBox="0 0 24 24" aria-hidden="true">${svg}</svg></button>`).join('')}
        </div>
        <div class="ed-group">
          <label class="tbtn color" title="Colour"><input type="color" id="edColor" value="#e5484d" aria-label="Colour"></label>
          <label class="ed-size" title="Text size / line width">Size <input type="number" id="edSize" min="4" max="96" value="16" aria-label="Text size or line width"></label>
          <button class="tbtn" id="edUndo" title="Undo (Ctrl+Z)" aria-label="Undo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button>
          <button class="tbtn" id="edDel" title="Delete selected (Del)" aria-label="Delete selected"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
        </div>
        <div class="ed-group right">
          <span class="ed-name" title="${file.name}">${file.name}</span>
          <button class="btn btn-ghost" id="edClose">Close</button>
          <button class="btn btn-primary" id="edSave">Download PDF</button>
        </div>
      </div>
      <p class="ed-hint" id="edHint"></p>
      <div class="ed-pages" id="edPages"></div>
      <input type="file" id="edImg" accept="image/png,image/jpeg" hidden>
    </section>`;
  const $ = s => host.querySelector(s);
  const color = () => $('#edColor').value;
  const size = () => Math.max(4, Math.min(96, +$('#edSize').value || 16));
  const hints = {
    select: 'Click an item to select it, drag to move. Double-click text to edit it. Press Delete to remove.',
    text: 'Click on a page where you want to type. Click outside the box to finish.',
    draw: 'Press and drag to draw freehand. "Size" sets line width.',
    highlight: 'Drag a box over text to highlight it.',
    rect: 'Drag to draw a rectangle outline.',
    whiteout: 'Drag over content to cover it with white, then add new text on top.',
    image: 'Click on a page to place an image there.',
  };
  function setTool(t) {
    tool = t;
    host.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t));
    $('#edHint').textContent = hints[t];
    host.querySelector('.ed-pages').dataset.tool = t;
    select(null);
  }

  // ----- render pages
  const container = $('#edPages');
  const views = [];
  for (const [i, pg] of pages.entries()) {
    const wrap = document.createElement('div');
    wrap.className = 'ed-page';
    wrap.innerHTML = `<div class="ed-page-head"><span>Page ${i + 1}</span><button class="link" data-delpage="${i}">Delete page</button></div>
      <div class="ed-sheet" style="aspect-ratio:${pg.w}/${pg.h}"><canvas></canvas></div>`;
    container.append(wrap);
    const sheet = wrap.querySelector('.ed-sheet');
    const canvas = wrap.querySelector('canvas');
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${pg.w} ${pg.h}`);
    sheet.append(svg);
    views.push({ wrap, sheet, canvas, svg });
    wireSheet(i);
  }
  // render lazily at the displayed width for sharpness
  const ro = new IntersectionObserver(entries => entries.forEach(async e => {
    if (!e.isIntersecting) return;
    const i = views.findIndex(v => v.sheet === e.target);
    ro.unobserve(e.target);
    const pg = pages[i], v = views[i];
    const scale = (v.sheet.clientWidth / pg.w) * (devicePixelRatio || 1);
    const vp = pg.p.getViewport({ scale });
    v.canvas.width = vp.width; v.canvas.height = vp.height;
    await pg.p.render({ canvasContext: v.canvas.getContext('2d'), viewport: vp }).promise;
  }), { rootMargin: '400px' });
  views.forEach(v => ro.observe(v.sheet));

  // ----- draw annotations into a page's SVG
  function paint(i) {
    const { svg } = views[i];
    svg.replaceChildren();
    for (const a of pages[i].annots) {
      let el;
      if (a.type === 'text') {
        el = document.createElementNS(NS, 'text');
        el.setAttribute('font-family', 'Helvetica, Arial, sans-serif');
        el.setAttribute('font-size', a.size);
        el.setAttribute('fill', a.color);
        a.text.split('\n').forEach((line, k) => {
          const t = document.createElementNS(NS, 'tspan');
          t.setAttribute('x', a.x); t.setAttribute('y', a.y + a.size + k * a.size * 1.2);
          t.textContent = line || ' ';
          el.append(t);
        });
      } else if (a.type === 'draw') {
        el = document.createElementNS(NS, 'polyline');
        el.setAttribute('points', a.points.map(p => p.join(',')).join(' '));
        Object.entries({ fill: 'none', stroke: a.color, 'stroke-width': a.width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }).forEach(([k, v]) => el.setAttribute(k, v));
      } else if (a.type === 'image') {
        el = document.createElementNS(NS, 'image');
        el.setAttribute('href', a.src);
        el.setAttribute('preserveAspectRatio', 'none');
      } else {
        el = document.createElementNS(NS, 'rect');
        const style = { highlight: { fill: a.color, 'fill-opacity': 0.35 }, whiteout: { fill: '#ffffff' }, rect: { fill: 'none', stroke: a.color, 'stroke-width': a.width } }[a.type];
        Object.entries(style).forEach(([k, v]) => el.setAttribute(k, v));
      }
      if ('w' in a) ['x', 'y', 'w', 'h'].forEach(k => el.setAttribute(k === 'w' ? 'width' : k === 'h' ? 'height' : k, a[k]));
      el.__annot = a;
      svg.append(el);
      if (selected?.annot === a) {
        const b = el.getBBox();
        const box = document.createElementNS(NS, 'rect');
        Object.entries({ x: b.x - 3, y: b.y - 3, width: b.width + 6, height: b.height + 6, class: 'sel' }).forEach(([k, v]) => box.setAttribute(k, v));
        svg.append(box);
      }
    }
  }
  const paintAll = () => pages.forEach((_, i) => paint(i));
  function select(sel) { selected = sel; paintAll(); }

  // ----- pointer interaction per page
  function wireSheet(i) {
    const { svg, sheet } = views[i];
    const pt = e => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * pages[i].w / r.width, (e.clientY - r.top) * pages[i].h / r.height]; };
    let drag = null;
    svg.addEventListener('pointerdown', e => {
      if (pages[i].deleted || e.button) return;
      e.preventDefault(); // stop native text selection / drag from stealing the gesture
      const [x, y] = pt(e);
      if (tool === 'select') {
        const a = e.target.closest('text, polyline, rect:not(.sel), image')?.__annot;
        select(a ? { page: i, annot: a } : null);
        if (a) { snapshot(); drag = { kind: 'move', a, x, y }; svg.setPointerCapture(e.pointerId); }
      } else if (tool === 'text') {
        editText(i, { type: 'text', x, y: y - size() * 0.8, text: '', size: size(), color: color() }, true);
      } else if (tool === 'image') {
        $('#edImg').onchange = () => placeImage(i, x, y, $('#edImg').files[0]);
        $('#edImg').value = '';
        $('#edImg').click();
      } else {
        snapshot();
        const a = tool === 'draw'
          ? { type: 'draw', points: [[x, y]], color: color(), width: Math.max(1, size() / 4) }
          : { type: tool, x, y, w: 0, h: 0, color: color(), width: Math.max(1, size() / 8) };
        pages[i].annots.push(a);
        drag = { kind: 'create', a, x, y };
        svg.setPointerCapture(e.pointerId);
      }
    });
    svg.addEventListener('pointermove', e => {
      if (!drag) return;
      const [x, y] = pt(e);
      const a = drag.a;
      if (drag.kind === 'move') {
        const dx = x - drag.x, dy = y - drag.y;
        if (a.type === 'draw') a.points = a.points.map(([px, py]) => [px + dx, py + dy]); else { a.x += dx; a.y += dy; }
        drag.x = x; drag.y = y;
      } else if (a.type === 'draw') a.points.push([x, y]);
      else Object.assign(a, { x: Math.min(x, drag.x), y: Math.min(y, drag.y), w: Math.abs(x - drag.x), h: Math.abs(y - drag.y) });
      paint(i);
    });
    svg.addEventListener('pointerup', () => {
      if (drag?.kind === 'create' && (drag.a.type === 'draw' ? drag.a.points.length < 2 : drag.a.w < 3 || drag.a.h < 3)) {
        pages[i].annots.pop(); history.pop(); paint(i); // ignore accidental clicks
      }
      drag = null;
    });
    svg.addEventListener('dblclick', e => {
      const a = e.target.closest('text')?.__annot;
      if (a) editText(i, a, false);
    });
  }

  // floating textarea for adding / editing text
  function editText(i, a, isNew) {
    const { sheet } = views[i];
    const k = sheet.clientWidth / pages[i].w;
    const ta = document.createElement('textarea');
    ta.className = 'ed-input';
    ta.value = a.text;
    Object.assign(ta.style, { left: a.x * k + 'px', top: a.y * k + 'px', fontSize: a.size * k + 'px', color: a.color });
    sheet.append(ta);
    if (!isNew) { snapshot(); pages[i].annots = pages[i].annots.filter(x => x !== a); paint(i); }
    setTimeout(() => ta.focus());
    const finish = () => {
      ta.remove();
      const text = ta.value.replace(/\s+$/, '');
      if (!text) { if (!isNew) paint(i); return; }
      if (isNew) snapshot();
      a.text = text;
      pages[i].annots.push(a);
      select({ page: i, annot: a });
    };
    ta.addEventListener('blur', finish, { once: true });
    ta.addEventListener('keydown', e => { if (e.key === 'Escape' || (e.key === 'Enter' && e.ctrlKey)) ta.blur(); });
  }

  async function placeImage(i, x, y, f) {
    if (!f) return;
    const src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
    const img = new Image(); img.src = src; await img.decode();
    const w = Math.min(200, pages[i].w * 0.4), h = w * img.naturalHeight / img.naturalWidth;
    snapshot();
    const a = { type: 'image', x: x - w / 2, y: y - h / 2, w, h, src, mime: f.type };
    pages[i].annots.push(a);
    setTool('select');
    select({ page: i, annot: a });
  }

  // ----- toolbar actions
  function removeSelected() {
    if (!selected) return;
    snapshot();
    pages[selected.page].annots = pages[selected.page].annots.filter(a => a !== selected.annot);
    select(null);
  }
  function undo() {
    const s = history.pop();
    if (!s) return toast('Nothing to undo');
    JSON.parse(s).forEach((st, i) => { pages[i].deleted = st.d; pages[i].annots = st.a; views[i].wrap.classList.toggle('deleted', st.d); syncPageBtn(i); });
    select(null);
  }
  function syncPageBtn(i) { host.querySelector(`[data-delpage="${i}"]`).textContent = pages[i].deleted ? 'Restore page' : 'Delete page'; }

  host.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  host.querySelectorAll('[data-delpage]').forEach(b => b.onclick = () => {
    const i = +b.dataset.delpage;
    if (!pages[i].deleted && pages.filter(p => !p.deleted).length === 1) return toast('A PDF needs at least one page', 'error');
    snapshot();
    pages[i].deleted = !pages[i].deleted;
    views[i].wrap.classList.toggle('deleted', pages[i].deleted);
    syncPageBtn(i);
  });
  $('#edUndo').onclick = undo;
  $('#edDel').onclick = removeSelected;
  $('#edClose').onclick = () => { removeEventListener('keydown', keys); onClose(); };
  $('#edSave').onclick = save;
  $('#edColor').oninput = () => { if (selected && 'color' in selected.annot) { snapshot(); selected.annot.color = color(); paintAll(); } };
  function keys(e) {
    if (e.target.matches('input, textarea')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') removeSelected();
    else if (e.key === 'Escape') select(null);
  }
  addEventListener('keydown', keys);
  addEventListener('hashchange', () => removeEventListener('keydown', keys), { once: true });
  setTool('select');

  // ----- write edits into the PDF
  async function save() {
    const btn = $('#edSave');
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const docPages = doc.getPages();
      for (const [i, pg] of pages.entries()) {
        if (pg.deleted) continue;
        const page = docPages[i];
        // shortcut: assumes unrotated pages; rotated pages would need the coordinates turned too
        const box = page.getCropBox();
        const X = x => box.x + x, Y = y => box.y + box.height - y;
        for (const a of pg.annots) {
          if (a.type === 'text') {
            a.text.split('\n').forEach((line, k) => page.drawText(line, { x: X(a.x), y: Y(a.y + a.size + k * a.size * 1.2), size: a.size, font, color: hexToRgb(a.color) }));
          } else if (a.type === 'draw') {
            for (let k = 1; k < a.points.length; k++) {
              const [x1, y1] = a.points[k - 1], [x2, y2] = a.points[k];
              page.drawLine({ start: { x: X(x1), y: Y(y1) }, end: { x: X(x2), y: Y(y2) }, thickness: a.width, color: hexToRgb(a.color), lineCap: 1 });
            }
          } else if (a.type === 'image') {
            const data = await fetch(a.src).then(r => r.arrayBuffer());
            const img = a.mime === 'image/png' ? await doc.embedPng(data) : await doc.embedJpg(data);
            page.drawImage(img, { x: X(a.x), y: Y(a.y + a.h), width: a.w, height: a.h });
          } else {
            const r = { x: X(a.x), y: Y(a.y + a.h), width: a.w, height: a.h };
            if (a.type === 'highlight') page.drawRectangle({ ...r, color: hexToRgb(a.color), opacity: 0.35 });
            else if (a.type === 'whiteout') page.drawRectangle({ ...r, color: rgb(1, 1, 1) });
            else page.drawRectangle({ ...r, borderColor: hexToRgb(a.color), borderWidth: a.width });
          }
        }
      }
      for (let i = pages.length - 1; i >= 0; i--) if (pages[i].deleted) doc.removePage(i);
      const blob = new Blob([await doc.save()], { type: 'application/pdf' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name.replace(/\.pdf$/i, '') + '-edited.pdf' });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      toast('Edited PDF downloaded', 'ok');
    } catch (err) {
      console.error(err);
      toast(/WinAnsi/.test(err.message) ? 'Text contains characters the built-in font cannot write (use Latin letters).' : 'Could not save the PDF: ' + err.message, 'error');
    } finally {
      btn.disabled = false; btn.textContent = 'Download PDF';
    }
  }
}
