import { TOOLS, CATEGORIES } from 'pk/tools.js';
import { openEditor } from 'pk/editor.js';

const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtSize = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const MAX_BYTES = 50 * 1024 * 1024;

export function toast(msg, kind = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

// Format badge icon: "DOC → PDF" as two overlapping file shapes
const CAT_LABEL = { convert: 'Convert', organize: 'Organize', edit: 'Edit' };
const COLORS = { PDF: '#e5484d', DOC: '#2b6cff', XLS: '#1f9d55', PPT: '#f76b15', JPG: '#c99400', PNG: '#8e4ec6' };
const GLYPHS = {
  merge: '<path d="M4 4h6v7H4zM14 4h6v7h-6zM7 11v2h10v-2M12 13v7M9 17l3 3 3-3"/>',
  split: '<path d="M12 4v6M12 10l-5 8M12 10l5 8"/>',
  rotate: '<path d="M19 12a7 7 0 1 1-2.05-4.95M19 5v4h-4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  stamp: '<path d="M9 4h6l-1 7h4v4H6v-4h4zM5 20h14"/>',
  numbers: '<path d="M10 4 8 20M16 4l-2 16M5 9h15M4 15h15"/>',
  compress: '<path d="M8 3v5h8V3M8 21v-5h8v5M12 8v3M12 16v-3M9 11l3 2 3-2"/>',
};
export function icon(t) {
  if (t.icon) {
    return `<span class="ticon glyph" style="--c:${COLORS.PDF}"><svg viewBox="0 0 24 24" aria-hidden="true">${GLYPHS[t.icon]}</svg></span>`;
  }
  return `<span class="ticon" aria-hidden="true"><b style="--c:${COLORS[t.from]}">${t.from}</b><b style="--c:${COLORS[t.to]}">${t.to}</b></span>`;
}

// ---------- Home ----------
function renderHome(cat = 'all', q = '') {
  document.title = 'Paperkit · Convert and edit PDF, Office and image files';
  app.innerHTML = `
    <section class="hero">
      <h1>Free file tools, <span>no sign-up</span></h1>
      <p>Convert, compress and edit PDF, Word, Excel, PowerPoint and image files in a few clicks.</p>
      <label class="search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input id="q" type="search" placeholder="Search tools, e.g. “excel”" value="${esc(q)}" aria-label="Search tools">
      </label>
    </section>
    <div class="chips" role="tablist" aria-label="Categories">
      ${CATEGORIES.map(([id, label]) => `<button role="tab" class="chip" data-cat="${id}" aria-selected="${id === cat}">${label}</button>`).join('')}
    </div>
    <section class="grid" id="grid" aria-live="polite"></section>
    <section class="why">
      <div><h3>Private by design</h3><p>Image and PDF tools never leave your device. Office files are converted and deleted on the spot.</p></div>
      <div><h3>Real conversions</h3><p>LibreOffice powers Office formats, so layouts, fonts and tables survive the trip.</p></div>
      <div><h3>Works on any device</h3><p>Drag and drop on desktop, tap to pick files on your phone. Same tools everywhere.</p></div>
    </section>`;
  const grid = app.querySelector('#grid');
  const draw = () => {
    const term = app.querySelector('#q').value.trim().toLowerCase();
    const list = TOOLS.filter(t => (cat === 'all' || t.cat === cat) && (!term || (t.name + ' ' + t.desc).toLowerCase().includes(term)));
    grid.innerHTML = list.length ? list.map(t => `
      <a class="card" href="#/tool/${t.id}">
        ${icon(t)}
        <span class="card-text">
          <h2>${t.name}</h2>
          <span class="cat cat-${t.cat}">${CAT_LABEL[t.cat]}</span>
          <p>${t.desc}</p>
        </span>
      </a>`).join('') : `<p class="empty">No tools match “${esc(term)}”. Try “pdf”, “word” or “image”.</p>`;
  };
  app.querySelector('#q').addEventListener('input', draw);
  app.querySelectorAll('.chip').forEach(b => b.addEventListener('click', () => {
    cat = b.dataset.cat;
    app.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-selected', c === b));
    draw();
  }));
  draw();
}

// ---------- Tool page ----------
function renderTool(tool) {
  document.title = `${tool.name} · Paperkit`;
  let files = [];
  app.innerHTML = `
    <section class="tool">
      <a class="back" href="#/">← All tools</a>
      <header class="tool-head">${icon(tool)}<div><h1>${tool.name}</h1><p>${tool.desc}</p></div></header>
      <div class="stage" id="stage"></div>
      ${tool.note ? `<p class="note">${tool.note}</p>` : ''}
    </section>`;
  const stage = app.querySelector('#stage');

  function accepts(f) {
    return tool.accept.split(',').some(a => a.startsWith('.') ? f.name.toLowerCase().endsWith(a) : a.endsWith('/*') ? f.type.startsWith(a.slice(0, -1)) : f.type === a);
  }
  function add(list) {
    const ok = [...list].filter(f => {
      if (!accepts(f)) { toast(`${f.name} is not a supported file for ${tool.name}`, 'error'); return false; }
      if (f.size > MAX_BYTES) { toast(`${f.name} is larger than 50 MB`, 'error'); return false; }
      return true;
    });
    files = tool.multiple ? files.concat(ok) : ok.length ? [ok[0]] : files;
    if (tool.editor && files.length) return openEditor(app, files[0], () => (location.hash = '#/'));
    drawFiles();
  }

  function drawUpload() {
    stage.innerHTML = `
      <label class="drop" id="drop">
        <input type="file" accept="${tool.accept}" ${tool.multiple ? 'multiple' : ''} hidden>
        <span class="btn btn-primary btn-lg">Select ${tool.from} file${tool.multiple ? 's' : ''}</span>
        <span class="muted">or drop ${tool.multiple ? 'them' : 'it'} here · up to 50 MB</span>
      </label>`;
    wireDrop(stage.querySelector('#drop'));
  }
  function wireDrop(zone) {
    const input = zone.querySelector('input');
    input.addEventListener('change', () => { add(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('over'); }));
    zone.addEventListener('drop', e => add(e.dataTransfer.files));
  }

  function drawFiles() {
    if (!files.length) return drawUpload();
    const opts = tool.options || [];
    stage.innerHTML = `
      <div class="work">
        <div>
          <ul class="files" id="files">
            ${files.map((f, i) => `
              <li class="file">
                <span class="fbadge" style="--c:${COLORS[tool.from]}">${esc(f.name.split('.').pop().toUpperCase())}</span>
                <span class="fname"><b>${esc(f.name)}</b><small>${fmtSize(f.size)}</small></span>
                ${tool.sortable ? `<button class="ibtn" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(f.name)} up">↑</button>
                <button class="ibtn" data-down="${i}" ${i === files.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(f.name)} down">↓</button>` : ''}
                <button class="ibtn" data-rm="${i}" aria-label="Remove ${esc(f.name)}">✕</button>
              </li>`).join('')}
          </ul>
          ${tool.multiple ? `<label class="drop small"><input type="file" accept="${tool.accept}" multiple hidden><span>+ Add more files</span></label>` : ''}
        </div>
        <aside class="panel">
          <h2>Options</h2>
          ${opts.length ? '' : '<p class="muted">No options needed. Just hit the button.</p>'}
          ${opts.map(o => optionField(o)).join('')}
          <button class="btn btn-primary btn-lg go" id="go">${tool.name} →</button>
          ${tool.min && files.length < tool.min ? `<p class="muted">Add at least ${tool.min} files.</p>` : ''}
        </aside>
      </div>`;
    if (tool.min) stage.querySelector('#go').disabled = files.length < tool.min;
    const more = stage.querySelector('.drop.small');
    if (more) wireDrop(more);
    stage.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { files.splice(+b.dataset.rm, 1); drawFiles(); });
    stage.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; [files[i - 1], files[i]] = [files[i], files[i - 1]]; drawFiles(); });
    stage.querySelectorAll('[data-down]').forEach(b => b.onclick = () => { const i = +b.dataset.down; [files[i + 1], files[i]] = [files[i], files[i + 1]]; drawFiles(); });
    stage.querySelectorAll('input[type=range]').forEach(r => r.oninput = () => (r.nextElementSibling.textContent = r.value + r.dataset.unit));
    stage.querySelector('#go').onclick = process;
  }

  async function process() {
    const opts = Object.fromEntries((tool.options || []).map(o => [o.id, stage.querySelector(`#opt-${o.id}`).value]));
    stage.innerHTML = `<div class="busy" role="status"><span class="spinner"></span><h2>${tool.server ? 'Uploading and converting' : 'Processing'}…</h2><p class="muted">${files.length} file${files.length > 1 ? 's' : ''}. This can take a few seconds for big files.</p></div>`;
    try {
      const results = await tool.run(files, opts);
      results.forEach((r, i) => { r.before = files[i]?.size; });
      drawDone(results);
    } catch (err) {
      console.error(err);
      toast(err.message || 'Something went wrong', 'error');
      drawFiles();
    }
  }

  function drawDone(results) {
    const urls = results.map(r => URL.createObjectURL(r.blob));
    stage.innerHTML = `
      <div class="done">
        <div class="check" aria-hidden="true">✓</div>
        <h2>${results.length > 1 ? `${results.length} files are` : 'Your file is'} ready</h2>
        ${tool.id === 'compress-pdf' ? savings(results) : ''}
        <div class="dl">
          ${results.map((r, i) => `<a class="btn ${i ? 'btn-ghost' : 'btn-primary btn-lg'}" href="${urls[i]}" download="${esc(r.name)}">↓ ${esc(r.name)} <small>${fmtSize(r.blob.size)}</small></a>`).join('')}
        </div>
        <div class="after">
          <button class="btn btn-ghost" id="again">Convert more files</button>
          <a class="btn btn-ghost" href="#/">Use another tool</a>
        </div>
      </div>`;
    if (results.length === 1) stage.querySelector('.dl a').click(); // auto-download a single result
    stage.querySelector('#again').onclick = () => { urls.forEach(URL.revokeObjectURL); files = []; drawUpload(); };
  }

  drawUpload();
}

function savings(results) {
  const before = results.reduce((n, r) => n + (r.before || 0), 0), after = results.reduce((n, r) => n + r.blob.size, 0);
  if (!before) return '';
  const pct = Math.round((1 - after / before) * 100);
  return `<p class="saved">${pct > 0 ? `${pct}% smaller` : 'Already well compressed'} · ${fmtSize(before)} → ${fmtSize(after)}</p>`;
}

function optionField(o) {
  const id = `opt-${o.id}`;
  if (o.type === 'select') return `<label class="field" for="${id}">${o.label}<select id="${id}">${o.choices.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>`;
  if (o.type === 'range') return `<label class="field" for="${id}">${o.label}<span class="range"><input id="${id}" type="range" min="${o.min}" max="${o.max}" value="${o.value}" data-unit="${o.unit}"><output>${o.value}${o.unit}</output></span></label>`;
  return `<label class="field" for="${id}">${o.label}<input id="${id}" type="text" value="${esc(o.value)}"></label>`;
}

// ---------- Router ----------
function route() {
  const [path, query] = location.hash.slice(1).split('?');
  const tool = TOOLS.find(t => path === `/tool/${t.id}`);
  if (tool) renderTool(tool);
  else renderHome(new URLSearchParams(query).get('cat') || 'all');
  document.querySelectorAll('.topnav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === location.hash));
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
