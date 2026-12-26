/* Sem Dump — Finder-style file browser.
   Reads manifest.json (built by update.py) and renders it. The URL hash is the
   source of truth, so every folder and file has a shareable link:
   index.html#/Sem3/Physics/lecture1.pdf */

const $ = (s) => document.querySelector(s);
const FOLDER = '<svg class="folder"><use href="#i-folder"/></svg>';
const MINI_FOLDER = '<svg class="mini"><use href="#i-folder"/></svg>';

let root = null;
let query = '';
let selected = null;
let aboutReturn = '/';              // hash to restore when leaving the About page
const isAbout = () => !$('#about').hidden;

/* ───────── helpers ───────── */
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const kind = (ext) =>
  ext === 'link' ? 'link'
  : ext === 'pdf' ? 'pdf'
  : ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif'].includes(ext) ? 'img'
  : ['txt', 'md', 'csv', 'log'].includes(ext) ? 'txt'
  : 'other';
const fmtSize = (n) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
const fmtDate = (t) => t ? new Date(t * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function segsFromHash() {
  const h = location.hash.replace(/^#\/?/, '');
  if (!h) return [];
  return h.split('/').map((s) => {
    try { return decodeURIComponent(s); } catch { return s; }   // a broken link must not break the app
  });
}
const go = (segs) => { location.hash = '/' + segs.map(encodeURIComponent).join('/'); };

function resolve(segs) {
  if (!root) return null;                 // events can fire before manifest.json has loaded
  let node = root;
  const trail = [];
  for (const s of segs) {
    const next = (node.children || []).find((c) => c.name === s);
    if (!next) return null;
    node = next; trail.push(next);
  }
  return { node, trail };
}

function allFiles(node, out = []) {
  for (const c of node.children || []) c.type === 'folder' ? allFiles(c, out) : out.push(c);
  return out;
}

/* ───────── rendering ───────── */
function render() {
  if (!root) return;
  let segs = segsFromHash();
  if (segs.length === 1 && segs[0] === 'about') { renderAboutView(); return; }
  $('#about').hidden = true;
  $('#btnAbout').classList.remove('active');
  let hit = resolve(segs);
  if (!hit) { go([]); return; }
  if (hit.node.type === 'link') { go(segs.slice(0, -1)); return; }

  let folderSegs = segs, file = null;
  if (hit.node.type === 'file') { file = hit.node; folderSegs = segs.slice(0, -1); }
  const folder = resolve(folderSegs).node;

  renderSide(folderSegs);
  renderCrumbs(folderSegs);
  $('#title').textContent = folderSegs.length ? folderSegs[folderSegs.length - 1] : 'Sem Dump';
  document.title = (file ? file.name + ' — ' : folderSegs.length ? folderSegs[folderSegs.length - 1] + ' — ' : '') + 'Sem Dump';

  renderItems(folder, folderSegs);
  renderPreview(file, folder);

  $('#btnBack').disabled = folderSegs.length === 0 && !file;
}

function renderSide(folderSegs) {
  const home = '<button class="side-item ' + (folderSegs && folderSegs.length === 0 ? 'active' : '') + '" data-go="">' + MINI_FOLDER + 'All Notes</button>';
  const sems = root.children.filter((c) => c.type === 'folder').map((c) =>
    '<button class="side-item ' + (folderSegs && folderSegs[0] === c.name ? 'active' : '') + '" data-go="' + esc(c.name) + '">' + MINI_FOLDER + esc(c.name) + '</button>'
  ).join('');
  $('#side').innerHTML = home + sems;
}

/* ───────── about page ───────── */
function renderAboutView() {
  renderPreview(null, root);
  renderSide(null);
  $('#btnAbout').classList.add('active');
  $('#title').textContent = 'About';
  document.title = 'About — Sem Dump';
  $('#about').hidden = false;
}

function openAbout() {
  if (segsFromHash()[0] === 'about') return;
  if (!$('#contrib').hidden) closeContrib();
  aboutReturn = location.hash || '/';
  go(['about']);
}

function closeAbout() {
  const back = aboutReturn && aboutReturn !== '#/about' ? aboutReturn : '/';
  aboutReturn = '/';
  location.hash = back;
}

function renderCrumbs(folderSegs) {
  const parts = ['<button data-crumb="0">Sem Dump</button>'];
  folderSegs.forEach((s, i) => parts.push('<span class="sep">›</span><button data-crumb="' + (i + 1) + '">' + esc(s) + '</button>'));
  $('#crumbs').innerHTML = parts.join('');
}

function itemsFor(folder, folderSegs) {
  if (query) {
    const q = query.toLowerCase();
    const out = [];
    (function walk(n, p) {
      for (const c of n.children || []) {
        const cp = [...p, c.name];
        if (c.name.toLowerCase().includes(q)) out.push({ ...c, _segs: cp, _where: p.join(' / ') });
        if (c.type === 'folder') walk(c, cp);
      }
    })(root, []);
    return out;
  }
  return (folder.children || []).map((c) => ({ ...c, _segs: [...folderSegs, c.name] }));
}

function iconFor(it) {
  if (it.type === 'folder') return FOLDER;
  const k = kind(it.ext);
  if (k === 'img') return '<img class="thumb" loading="lazy" src="' + enc(it.path) + '" alt="">';
  return '<div class="doc ' + k + '"><div class="tag">' + esc((it.ext || 'file').slice(0, 4).toUpperCase()) + '</div></div>';
}

function renderItems(folder, folderSegs) {
  const items = itemsFor(folder, folderSegs);
  const body = $('#body');

  if (!items.length) {
    body.innerHTML = '<div class="empty"><div>' + (query
      ? '<b>No results</b>Nothing matches “' + esc(query) + '”.'
      : '<b>This folder is empty</b>Drop files into it, then run update.py.') + '</div></div>';
    $('#status').textContent = '0 items';
    return;
  }

  body.innerHTML = '<div class="grid">' + items.map((it, i) =>
    '<button class="item" style="animation-delay:' + Math.min(i * 18, 300) + 'ms" data-i="' + i + '" title="' + esc(it.type === 'link' ? it.url : (it._where ? it._where + ' / ' + it.name : it.name)) + '">' +
      '<div class="ico">' + iconFor(it) + '</div>' +
      '<div class="name">' + esc(it.name) + '</div>' +
      (query && it._where ? '<div class="sub">' + esc(it._where) + '</div>' : '') +
    '</button>').join('') + '</div>';

  body._items = items;
  const folders = items.filter((i) => i.type === 'folder').length;
  const files = items.length - folders;
  $('#status').textContent = items.length + (items.length === 1 ? ' item' : ' items') + (folders && files ? ' · ' + folders + ' folders, ' + files + ' files' : '');
}

/* ───────── preview ───────── */
let pdfCleanup = null;
let previewSeq = 0;                       // invalidates work started for an older preview
async function renderPreview(file, folder) {
  const pv = $('#preview');
  const disposePdf = () => { if (pdfCleanup) { try { pdfCleanup(); } catch {} pdfCleanup = null; } };

  if (!file) {
    previewSeq++;
    disposePdf();
    pv.hidden = true;
    pv.dataset.path = '';
    $('#pvName').textContent = '';
    $('#pvStage').innerHTML = '';
    return;
  }

  const url = enc(file.path);
  const dl = $('#pvDl');
  dl.href = url; dl.setAttribute('download', file.name);
  const siblings = (folder.children || []).filter((c) => c.type === 'file');
  const idx = siblings.findIndex((c) => c.path === file.path);
  pv._prev = siblings[idx - 1]; pv._next = siblings[idx + 1];
  $('#pvPrev').disabled = !pv._prev;
  $('#pvNext').disabled = !pv._next;

  /* Re-rendering the same file (e.g. on a search or resize re-render) must not restart the viewer. */
  if (!pv.hidden && pv.dataset.path === file.path) return;
  previewSeq++;
  const seq = previewSeq;
  const alive = () => seq === previewSeq && !pv.hidden && pv.dataset.path === file.path;

  pv.hidden = false;
  pv.dataset.path = file.path;
  $('#pvName').textContent = file.name;
  const stage = $('#pvStage');
  disposePdf();
  const k = kind(file.ext);
  if (k === 'pdf') {
    const frame = () => '<iframe title="' + esc(file.name) + '" src="' + url + '#view=FitH"></iframe>';
    const showFrame = () => { if (alive()) stage.innerHTML = frame(); };
    if (matchMedia('(max-width: 760px), (pointer: coarse)').matches) {
      /* phones/tablets: native iframes only show page 1 — use the in-page PDF.js viewer */
      import('./pdfviewer.js?v=4').then((m) => {
        if (!alive()) return;
        pdfCleanup = m.mountPdf(stage, url, file.name, {
          onFail: () => {
            if (alive()) stage.innerHTML = '<div class="nofile">Could not display this PDF here.<br><a class="btn-dl" href="' + url + '" target="_blank" rel="noopener">Open in new tab</a></div>';
          },
        });
      }).catch(() => { showFrame(); });
    } else {
      stage.innerHTML = frame();
    }
  } else if (k === 'img') {
    stage.innerHTML = '<img src="' + url + '" alt="' + esc(file.name) + '">';
  } else if (k === 'txt') {
    stage.innerHTML = '<pre>Loading…</pre>';
    try {
      const r = await fetch(url);
      const t = await r.text();
      if (alive()) stage.innerHTML = '<pre>' + esc(t) + '</pre>';
    } catch { if (alive()) stage.innerHTML = '<div class="nofile">Could not load this file.</div>'; }
  } else {
    stage.innerHTML = '<div class="nofile"><div class="doc"><div class="tag">' + esc((file.ext || 'file').toUpperCase().slice(0, 4)) + '</div></div>No preview available for this file type.<br>Use Download to open it.</div>';
  }
}

/* ───────── events ───────── */
const isTouch = matchMedia('(pointer: coarse)').matches;

function openItem(it) {
  if (it.type === 'link') {
    if (/^https?:\/\//i.test(it.url)) window.open(it.url, '_blank', 'noopener,noreferrer');
    return;
  }
  go(it._segs);
}

$('#body').addEventListener('click', (e) => {
  const el = e.target.closest('[data-i]');
  if (!el) { selected = null; document.querySelectorAll('.sel').forEach((n) => n.classList.remove('sel')); return; }
  const it = $('#body')._items[+el.dataset.i];
  document.querySelectorAll('.sel').forEach((n) => n.classList.remove('sel'));
  el.classList.add('sel'); selected = it;
  if (isTouch) openItem(it);
});
$('#body').addEventListener('dblclick', (e) => {
  const el = e.target.closest('[data-i]');
  if (el) openItem($('#body')._items[+el.dataset.i]);
});

$('#side').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  $('#q').value = ''; query = '';
  go(b.dataset.go ? [b.dataset.go] : []);
});
$('#crumbs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-crumb]');
  if (!b) return;
  query = ''; $('#q').value = '';
  const n = +b.dataset.crumb;
  const segs = segsFromHash();
  const hit = resolve(segs);
  const folderSegs = hit && hit.node.type === 'file' ? segs.slice(0, -1) : segs;
  go(folderSegs.slice(0, n));
});

$('#q').addEventListener('input', (e) => {
  query = e.target.value.trim();
  const segs = segsFromHash();
  const hit = resolve(segs);
  if (hit && hit.node.type === 'file') go(segs.slice(0, -1)); else render();
});

$('#btnBack').addEventListener('click', () => {
  const segs = segsFromHash();
  if (segs.length) go(segs.slice(0, -1));
});
$('#btnFwd').addEventListener('click', () => history.forward());

$('#btnHome').addEventListener('click', () => { query = ''; $('#q').value = ''; go([]); });
$('#btnMax').addEventListener('click', () => $('#win').classList.toggle('max'));
$('#btnAbout').addEventListener('click', openAbout);
$('#abBack').addEventListener('click', closeAbout);
$('#btnClose').addEventListener('click', () => isAbout() ? closeAbout() : closePreview());
$('#pvBack').addEventListener('click', closePreview);
$('#pvPrev').addEventListener('click', () => { const p = $('#preview')._prev; if (p) go(p.path.split('/').slice(1)); });
$('#pvNext').addEventListener('click', () => { const p = $('#preview')._next; if (p) go(p.path.split('/').slice(1)); });

function closePreview() {
  const segs = segsFromHash();
  const hit = resolve(segs);
  if (hit && hit.node.type === 'file') go(segs.slice(0, -1));
}

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
  const pv = $('#preview');
  if (e.key === 'Escape') {
    if (!$('#contrib').hidden) { closeContrib(); return; }
    if (isAbout()) { closeAbout(); return; }
    closePreview();
  }
  if (!pv.hidden && e.key === 'ArrowLeft' && pv._prev) go(pv._prev.path.split('/').slice(1));
  if (!pv.hidden && e.key === 'ArrowRight' && pv._next) go(pv._next.path.split('/').slice(1));
  if (e.key === 'Enter' && selected && pv.hidden && !isAbout()) openItem(selected);
  if (e.key === '/' && !isAbout()) { e.preventDefault(); $('#q').focus(); }
});

window.addEventListener('hashchange', render);

/* ───────── contribute ───────── */
function currentFolderSegs() {
  if (isAbout()) return [];
  const segs = segsFromHash();
  const hit = resolve(segs);
  return hit && hit.node.type === 'file' ? segs.slice(0, -1) : segs;
}
function openContrib() {
  const cfg = window.NOTES_CONFIG || {};
  const ok = cfg.githubUser && cfg.repo && !/^YOUR_/.test(cfg.githubUser + cfg.repo);
  const segs = currentFolderSegs();
  const repoUrl = 'https://github.com/' + cfg.githubUser + '/' + cfg.repo;
  $('#cPath').textContent = ['Notes', ...segs].join(' / ');
  $('#cWarn').hidden = !!ok;
  $('#cRepo').href = ok ? repoUrl : '#';
  $('#cUpload').href = ok
    ? repoUrl + '/upload/' + (cfg.branch || 'main') + '/notes' + segs.map((s) => '/' + encodeURIComponent(s)).join('')
    : '#';
  $('#contrib').hidden = false;
  $('#cUpload').focus();
}
function closeContrib() {
  $('#contrib').hidden = true;
  (isAbout() ? $('#btnContrib2') || $('#btnContrib') : $('#btnContrib')).focus();
}
$('#btnContrib').addEventListener('click', openContrib);
$('#cClose').addEventListener('click', closeContrib);
$('#contrib').addEventListener('click', (e) => { if (e.target.id === 'contrib') closeContrib(); });
['#cUpload', '#cRepo'].forEach((id) => $(id).addEventListener('click', (e) => { if ($(id).getAttribute('href') === '#') e.preventDefault(); }));

/* ───────── about stats ───────── */
function treeStats(node) {
  const s = { files: 0, folders: 0, links: 0, size: 0, latest: 0 };
  (function walk(n) {
    for (const c of n.children || []) {
      if (c.type === 'folder') { s.folders++; walk(c); }
      else if (c.type === 'link') { s.links++; s.latest = Math.max(s.latest, c.mtime || 0); }
      else { s.files++; s.size += c.size || 0; s.latest = Math.max(s.latest, c.mtime || 0); }
    }
  })(node);
  return s;
}

function countUp(el, to) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || to < 2) { el.textContent = to; return; }
  const t0 = performance.now(), dur = 900;
  (function tick(now) {
    const k = Math.min(1, (now - t0) / dur);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(tick);
  })(t0);
}

async function githubStats(cfg) {
  const key = 'gh-stats-' + cfg.githubUser + '/' + cfg.repo;
  try {
    const c = JSON.parse(localStorage.getItem(key) || 'null');
    if (c && Date.now() - c.t < 3600e3) return c.v;
  } catch {}
  const base = 'https://api.github.com/repos/' + encodeURIComponent(cfg.githubUser) + '/' + encodeURIComponent(cfg.repo);
  const repo = await fetch(base);
  if (!repo.ok) throw new Error('github ' + repo.status);
  const rj = await repo.json();
  let contributors = null;
  try {
    const cr = await fetch(base + '/contributors?per_page=1&anon=1');
    if (cr.ok) {
      const m = /[?&]page=(\d+)>;\s*rel="last"/.exec(cr.headers.get('link') || '');
      contributors = m ? +m[1] : (await cr.json()).length;
    }
  } catch {}
  const v = { stars: rj.stargazers_count, forks: rj.forks_count, contributors };
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), v })); } catch {}
  return v;
}

function renderStats() {
  if (!root) return;
  const box = $('#aboutStats');
  if (!box) return;
  const s = treeStats(root);
  const chip = (id, n, label, opt) => '<span class="chip' + (opt ? ' opt' : '') + '"><b id="' + id + '">0</b>' + label + '</span>';
  box.innerHTML =
    chip('stFiles', 0, s.files === 1 ? 'file' : 'files') +
    chip('stFolders', 0, s.folders === 1 ? 'folder' : 'folders', true) +
    (s.links ? chip('stLinks', 0, s.links === 1 ? 'link' : 'links', true) : '') +
    '<span class="chip opt"><b>' + fmtSize(s.size) + '</b>of notes</span>' +
    (s.latest ? '<span class="chip opt">updated <b>' + fmtDate(s.latest) + '</b></span>' : '') +
    '<span id="stGh"></span>' +
    '<button class="btn-contrib" id="btnContrib2"><svg viewBox="0 0 24 24"><path d="M12 16V5M7 9l5-5 5 5M5 20h14"/></svg><span>Contribute</span></button>';
  countUp($('#stFiles'), s.files); countUp($('#stFolders'), s.folders);
  if (s.links) countUp($('#stLinks'), s.links);
  $('#btnContrib2').addEventListener('click', openContrib);

  const gh = $('#stGh');
  const cfg = window.NOTES_CONFIG || {};
  if (gh && cfg.githubUser && cfg.repo && !/^YOUR_/.test(cfg.githubUser + cfg.repo)) {
    githubStats(cfg).then((g) => {
      if (!gh.isConnected) return;
      const star = '<svg viewBox="0 0 24 24"><path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/></svg>';
      gh.innerHTML =
        '<span class="chip">' + star + '<b>' + g.stars + '</b>' + (g.stars === 1 ? 'star' : 'stars') + '</span>' +
        (g.contributors ? '<span class="chip opt"><b>' + g.contributors + '</b>' + (g.contributors === 1 ? 'contributor' : 'contributors') + '</span>' : '');
    }).catch(() => {});
  }
}

/* ───────── about credit ───────── */
(function renderCredit() {
  const p = window.NOTES_PROFILE;
  const box = $('#aboutCredit');
  if (!p || !p.name || !box) return;
  const clean = (v) => String(v || '').trim().replace(/^@/, '');
  const url = (v, base) => /^https?:\/\//i.test(v) ? v : base + encodeURIComponent(v);
  const fill = (d) => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="' + d + '"/></svg>';
  const line = (inner) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  const ICONS = {
    instagram: line('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>'),
    linkedin: fill('M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z'),
    github: fill('M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1-.02-1.96-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.4-5.27 5.68.41.36.78 1.06.78 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z'),
    email: line('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>')
  };
  const links = [
    p.instagram && ['Instagram', 'instagram', url(clean(p.instagram), 'https://instagram.com/')],
    p.linkedin && ['LinkedIn', 'linkedin', url(clean(p.linkedin), 'https://linkedin.com/in/')],
    p.github && ['GitHub', 'github', url(clean(p.github), 'https://github.com/')],
    p.email && ['Email', 'email', 'mailto:' + String(p.email).trim()]
  ].filter(Boolean);
  box.innerHTML = '<span>Built by <b>' + esc(p.name) + '</b></span>' + links.map((l) =>
    '<a class="about-link" href="' + esc(l[2]) + '" target="_blank" rel="noopener noreferrer" aria-label="' + l[0] + '" title="' + l[0] + '">' + ICONS[l[1]] + '<span>' + l[0] + '</span></a>'
  ).join('');
  $('#aboutBuiltBy').hidden = false;
})();

/* ───────── boot ───────── */
(async function init() {
  try {
    const r = await fetch('manifest.json?v=' + Date.now());
    if (!r.ok) throw new Error(r.status);
    root = await r.json();
    render();
    renderStats();
  } catch (err) {
    $('#body').innerHTML = '<div class="empty"><div><b>Couldn’t load notes</b>manifest.json is missing. Run <code>python3 update.py</code>,<br>and open the site through a web server (not by double-clicking the file).</div></div>';
  }
})();
