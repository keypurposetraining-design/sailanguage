/* =============================================================
   app.js - setup mode, presentation mode, slides, filters, export
   ============================================================= */
(function () {
'use strict';

/* ------------------------------------------------------------------
   State
   ------------------------------------------------------------------ */
var DEFAULTS = {
  title: 'Assessment Report',
  centre: 'Sai Language Institute',
  passMark: 40,
  defaultMax: 100,     // used only for rows whose sheet states no max mark
  groupLabel: 'Course',
  parentLabel: 'Centre',
  theme: 'light',
  logo: null,
  palette: null,
  slides: null
};

var S = {
  datasets: [],
  rows: [],            // merged rows from every enabled dataset
  topics: [],          // merged topic columns
  issues: [],
  settings: Object.assign({}, DEFAULTS),
  filter: { dept: 'all', college: 'all', cls: 'all', min: 0, max: 100 },
  slides: [],
  idx: 0,
  mode: 'setup',
  stack: []            // open drill-down overlays, innermost last
};

var $  = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
/*  One decimal on every percentage, so a column never mixes 60% with 61.3%. */
function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }

function fmtDate(d) {
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}
function toast(msg, ms) {
  var t = $('#toast');
  t.textContent = msg; t.hidden = false; t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.hidden = true; }, 300); }, ms || 2600);
}

/* Promise-based modal. `buttons` is [{label, value, kind}] */
function ask(title, body, buttons) {
  return new Promise(function (res) {
    var m = $('#modal');
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = body;
    var acts = $('#modalActions');
    acts.innerHTML = '';
    buttons.forEach(function (b) {
      var el = document.createElement('button');
      el.className = 'btn ' + (b.kind || 'btn-ghost');
      el.textContent = b.label;
      el.onclick = function () { m.hidden = true; res(b.value); };
      acts.appendChild(el);
    });
    m.hidden = false;
    (acts.querySelector('button') || {}).focus && acts.querySelector('button').focus();
  });
}

/* ------------------------------------------------------------------
   Deriving the working row set
   ------------------------------------------------------------------ */
function recompute() {
  var rows = [], topics = new Map(), issues = [];
  S.datasets.forEach(function (ds) {
    if (!ds.enabled) return;
    rows = rows.concat(ds.rows);
    (ds.topics || []).forEach(function (t) {
      var e = topics.get(t.key);
      if (!e) topics.set(t.key, { key: t.key, label: t.label, max: t.max });
      else e.max = Math.max(e.max, t.max);
    });
    (ds.issues || []).forEach(function (i) { issues.push(Object.assign({ file: ds.name }, i)); });
  });
  /*  Apply "marks are out of" to every row whose sheet did not state a max.
      Done here rather than at parse time so the figure can be changed after
      the file is loaded.                                                   */
  var dm = defaultMax();
  S.overMax = 0;
  rows = rows.map(function (r) {
    var given = r.maxGiven !== undefined ? r.maxGiven : (r.max !== 100);
    if (given || r.max === dm) {
      if (!given && r.mark > dm) S.overMax++;
      return r;
    }
    if (r.mark > dm) S.overMax++;
    return Object.assign({}, r, { max: dm, pct: Agg.pct1(r.mark / dm * 100) });
  });

  /*  Tidy the names once, here rather than at parse time, so a file already
      in storage gets the benefit without being uploaded again.            */
  rows = rows.map(function (r) {
    var d = Sheet.cleanGroup(r.dept);
    return d === r.dept ? r : Object.assign({}, r, { dept: d });
  });
  /*  Two rows that spell the same centre with different capitals or spacing
      are one centre, not two.                                             */
  var canonCollege = Sheet.canonicalise(rows.map(function (r) { return r.college; }));
  var canonDept    = Sheet.canonicalise(rows.map(function (r) { return r.dept; }));
  rows = rows.map(function (r) {
    var cg = canonCollege(r.college), dp = canonDept(r.dept);
    return (cg === r.college && dp === r.dept) ? r : Object.assign({}, r, { college: cg, dept: dp });
  });

  S.rows = rows;
  S.topics = Array.from(topics.values());
  S.issues = issues;

  /* Drop filter selections that the current data no longer contains. */
  var has = function (key, v) { return v === 'all' || rows.some(function (r) { return r[key] === v; }); };
  if (!has('dept', S.filter.dept))       S.filter.dept = 'all';
  if (!has('college', S.filter.college)) S.filter.college = 'all';
  if (!has('cls', S.filter.cls))         S.filter.cls = 'all';

  S.slides = buildSlideList();
}

function filtered() { return Agg.filterRows(S.rows, S.filter); }
function hasClasses() { return S.rows.some(function (r) { return r.cls; }); }
function hasTopics()  { return S.topics.length > 0; }
function filterActive() {
  var f = S.filter;
  return f.dept !== 'all' || f.college !== 'all' || f.cls !== 'all' || f.min > 0 || f.max < 100;
}
/* Marks are out of this when the sheet does not say. */
function defaultMax() {
  var v = Number(S.settings.defaultMax);
  return v > 0 ? v : 100;
}
/* True when no loaded sheet carried a Max Mark column. */
function usingDefaultMax() {
  return S.rows.some(function (r) {
    return r.maxGiven !== undefined ? !r.maxGiven : r.max === defaultMax();
  });
}

var G = function () { return S.settings.groupLabel; };            // "Course"
var Gs = function () { return G() + 's'; };                        // "Courses"
var P = function () { return S.settings.parentLabel; };            // "Centre"

/* ------------------------------------------------------------------
   Slide registry
   ------------------------------------------------------------------ */
var SLIDE_DEFS = [
  { id: 'title',   name: 'Title',          always: true },
  { id: 'overview',name: 'Overview' },
  { id: 'league',  name: 'League Table' },
  { id: 'groups',  name: function () { return Gs(); } },
  { id: 'dist',    name: 'Distribution' },
  { id: 'classes', name: 'Class-wise',     cond: hasClasses, needs: 'Class column' },
  { id: 'topbot',  name: 'Top & Bottom' },
  { id: 'grades',  name: 'Promotion & Grades' },
  { id: 'insights',name: 'Key Insights' },
  { id: 'thanks',  name: 'Thank You',      always: true }
];

function slideEnabled(id) {
  var s = S.settings.slides;
  return !s || s[id] !== false;
}
function buildSlideList() {
  return SLIDE_DEFS.filter(function (d) {
    if (d.cond && !d.cond()) return false;
    return slideEnabled(d.id);
  }).map(function (d) {
    return { id: d.id, name: typeof d.name === 'function' ? d.name() : d.name };
  });
}

/* ==================================================================
   SETUP MODE
   ================================================================== */

function renderSetup() {
  renderDatasets();
  renderIssues();
  renderPreflight();
  renderSlideToggles();
  renderPalette();

  $('#setTitle').value = S.settings.title;
  $('#setCentre').value = S.settings.centre;
  $('#setPass').value = S.settings.passMark;
  $('#setMaxMark').value = defaultMax();
  $('#setGroupLabel').value = S.settings.groupLabel;
  $('#setParentLabel').value = S.settings.parentLabel;

  var logo = S.settings.logo;
  var lp = $('#logoPreview');
  lp.innerHTML = logo ? '<img src="' + esc(logo) + '" alt="Logo">' : '<span class="muted">No logo</span>';
  var sl = $('#setupLogo');
  if (logo) { sl.src = logo; sl.hidden = false; } else { sl.hidden = true; }
}

var ROLE_NAME = {
  dept: function () { return G(); }, college: function () { return P(); },
  student: function () { return 'Student'; }, mark: function () { return 'Mark'; },
  max: function () { return 'Max mark'; }, cls: function () { return 'Class'; }
};

/*  Every column in the sheet and what it was taken to mean. Columns the app
    did not recognise are called out, because a silently dropped class or
    topic column is otherwise invisible - the slide just never appears.    */
function columnReport(ds) {
  var cols = ds.columns || [];
  if (!cols.length) return '';
  var ignored = cols.filter(function (c) { return c.role === 'ignored'; });
  var hasCls  = cols.some(function (c) { return c.role === 'cls'; });

  var chips = cols.map(function (c) {
    var label = c.role === 'topic' ? 'Topic' + (c.max ? ' / ' + c.max : '')
              : c.role === 'ignored' ? 'not used'
              : (ROLE_NAME[c.role] ? ROLE_NAME[c.role]() : c.role);
    return '<span class="col-chip ' + c.role + '"><b>' + esc(c.header) + '</b>' + esc(label) + '</span>';
  }).join('');

  var note = '';
  if (!cols.some(function (c) { return c.role === 'max'; })) {
    note += '<div class="ds-hint">No <b>Max Mark</b> column, so every mark is taken as out of <b>' +
      defaultMax() + '</b>. Change <b>Marks are out of</b> in Settings if that is wrong.</div>';
  }
  if (!hasCls) {
    note = '<div class="ds-hint">No <b>Class</b> column, so the Class-wise slide stays off.' +
      (ignored.length ? ' If one of the columns above is your class or section, rename its heading to '
                      + '<b>Class</b> and upload again.' : '') + '</div>';
  }

  return '<details class="ds-cols"><summary>How the ' + cols.length +
    ' columns were read' + (ignored.length ? ' &middot; ' + ignored.length + ' not used' : '') +
    '</summary><div class="col-chips">' + chips + '</div>' + note + '</details>';
}

function renderDatasets() {
  var host = $('#datasetList');
  if (!S.datasets.length) {
    host.innerHTML = '<p class="empty">No files yet. Upload a sheet, or download the sample file below to try it out.</p>';
    return;
  }
  host.innerHTML = S.datasets.map(function (ds) {
    var depts = new Set(ds.rows.map(function (r) { return r.dept; })).size;
    var bad = (ds.issues || []).length;
    return '' +
      '<div class="ds-card' + (ds.enabled ? '' : ' off') + '" data-id="' + esc(ds.id) + '">' +
        '<label class="ds-toggle" title="Include this file in the figures">' +
          '<input type="checkbox" ' + (ds.enabled ? 'checked' : '') + ' data-act="toggle">' +
          '<span class="switch"></span>' +
        '</label>' +
        '<div class="ds-body">' +
          '<div class="ds-name">' + esc(ds.name) + '</div>' +
          '<div class="ds-meta">' +
            new Date(ds.addedAt).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) +
            ' &middot; ' + ds.rows.length + ' rows &middot; ' + depts + ' ' + (depts === 1 ? G().toLowerCase() : Gs().toLowerCase()) +
          '</div>' +
          (bad ? '<div class="ds-warn">&#9888; ' + bad + ' row' + (bad === 1 ? '' : 's') + ' skipped</div>' : '') +
          columnReport(ds) +
        '</div>' +
        '<button class="icon-btn danger" data-act="delete" title="Delete this file">&#128465;</button>' +
      '</div>';
  }).join('');
}

function renderIssues() {
  var panel = $('#issuesPanel');
  if (!S.issues.length) { panel.hidden = true; return; }
  panel.hidden = false;
  $('#issuesList').innerHTML =
    '<table class="issue-table"><thead><tr><th>File</th><th>Sheet row</th><th>Why it was skipped</th><th>Row starts</th></tr></thead><tbody>' +
    S.issues.slice(0, 60).map(function (i) {
      return '<tr><td>' + esc(i.file) + '</td><td>' + esc(i.row) + '</td><td>' + esc(i.reason) +
             '</td><td class="mono">' + esc(i.raw || '') + '</td></tr>';
    }).join('') +
    '</tbody></table>' +
    (S.issues.length > 60 ? '<p class="hint">Showing the first 60 of ' + S.issues.length + '.</p>' : '');
}

function renderPreflight() {
  var el = $('#preflight');
  var rows = S.rows;
  if (!rows.length) {
    el.className = 'preflight warn';
    el.textContent = 'No data loaded \u2014 upload a sheet before presenting.';
    return;
  }
  var k = Agg.kpis(rows, S.settings.passMark);
  var d = new Set(rows.map(function (r) { return r.dept; })).size;
  var c = new Set(rows.map(function (r) { return r.college; })).size;
  var over = S.overMax || 0;
  el.className = (Store.degraded || over) ? 'preflight warn' : 'preflight ok';
  el.textContent = (Store.degraded ? 'Storage unavailable \u2014 data will be lost on refresh \u00b7 ' : '') +
    (over ? '\u26a0 ' + over + ' mark' + (over === 1 ? ' is' : 's are') + ' above ' + defaultMax() +
            ' \u2014 raise "Marks are out of" \u00b7 ' : '') +
    rows.length + ' students \u00b7 ' + d + ' ' + (d === 1 ? G().toLowerCase() : Gs().toLowerCase()) +
    ' \u00b7 ' + c + ' ' + (c === 1 ? P().toLowerCase() : P().toLowerCase() + 's') +
    ' \u00b7 average ' + k.avg + '% \u00b7 pass ' + k.passPct + '%' +
    (usingDefaultMax() ? ' \u00b7 out of ' + defaultMax() : '') + ' \u00b7 ' +
    S.slides.length + ' slides \u00b7 ready';
}

function renderSlideToggles() {
  var host = $('#slideToggles');
  host.innerHTML = SLIDE_DEFS.map(function (d, i) {
    var unavailable = d.cond && !d.cond();
    var on = slideEnabled(d.id) && !unavailable;
    var name = typeof d.name === 'function' ? d.name() : d.name;
    var why = unavailable ? (d.needs || 'the data it needs') : '';
    return '<label class="stog' + (unavailable ? ' na' : '') + '" title="' +
      (unavailable ? 'Your sheet has no ' + why : '') + '">' +
      '<input type="checkbox" data-slide="' + d.id + '" ' + (on ? 'checked' : '') +
      (unavailable || d.always ? ' disabled' : '') + '>' +
      '<span>' + (i + 1) + '. ' + esc(name) +
      (unavailable ? '<i class="stog-why">needs a ' + esc(why) + '</i>' : '') +
      '</span></label>';
  }).join('');
}

function renderPalette() {
  var host = $('#palette');
  var pal = Theme.current.palette;
  var bg = S.settings.theme === 'dark' ? '#10151F' : '#FFFFFF';
  host.innerHTML = pal.map(function (hex, i) {
    var text = Theme.ensureContrast(hex, bg, 4.5);
    var adjusted = text.toLowerCase() !== hex.toLowerCase();
    var ratio = Theme.contrast(text, bg).toFixed(1);
    return '<div class="sw">' +
      '<div class="sw-chip" style="background:' + esc(hex) + '"></div>' +
      '<div class="sw-hex mono">' + esc(hex) + '</div>' +
      '<div class="sw-note ' + (adjusted ? 'adj' : 'ok') + '">' +
        (adjusted ? '&#9888; text ' + esc(text) : '&#10003; AA') + ' &middot; ' + ratio + ':1' +
      '</div></div>';
  }).join('');
  var n = Theme.current.notes.length;
  $('#paletteNote').textContent = n
    ? n + ' colour' + (n === 1 ? ' was' : 's were') + ' darkened for use as text, so every label clears WCAG AA (4.5:1). Chart fills keep the original logo colours.'
    : 'Every colour clears WCAG AA (4.5:1) as text on the slide background.';
}

/* ---------------- uploads ---------------- */

function readFile(file) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () { res(new Uint8Array(fr.result)); };
    fr.onerror = function () { rej(new Error('Could not read ' + file.name)); };
    fr.readAsArrayBuffer(file);
  });
}

function handleFiles(files) {
  var list = Array.prototype.slice.call(files);
  if (!list.length) return;
  (function nextFile(i) {
    if (i >= list.length) {
      recompute(); renderSetup();
      return;
    }
    var file = list[i];
    readFile(file).then(function (buf) {
      var parsed;
      try { parsed = Sheet.parse(buf, file.name); }
      catch (e) {
        toast('Could not read ' + file.name + ': ' + e.message, 5000);
        return nextFile(i + 1);
      }
      if (!parsed.rows.length) {
        var why = parsed.issues.length ? parsed.issues[0].reason : 'No usable rows found.';
        toast(file.name + ' \u2014 ' + why, 6000);
        S.issues = S.issues.concat(parsed.issues.map(function (x) {
          return Object.assign({ file: file.name }, x);
        }));
        renderIssues();
        return nextFile(i + 1);
      }

      var dup = S.datasets.find(function (d) { return d.name === file.name; });
      var go = dup
        ? ask('A file called "' + file.name + '" is already loaded',
            'Replace the one already here, or keep both?',
            [{ label: 'Replace', value: 'replace', kind: 'btn-primary' },
             { label: 'Keep both', value: 'both' },
             { label: 'Cancel', value: 'cancel' }])
        : Promise.resolve('new');

      go.then(function (choice) {
        if (choice === 'cancel') return nextFile(i + 1);
        var name = file.name;
        if (choice === 'both') {
          var n = 2;
          while (S.datasets.some(function (d) { return d.name === name; })) {
            name = file.name.replace(/(\.[^.]+)$/, ' (' + n + ')$1'); n++;
          }
        }
        var ds = {
          id: (choice === 'replace' ? dup.id : 'ds_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
          name: name,
          addedAt: choice === 'replace' ? dup.addedAt : Date.now(),
          enabled: true,
          rows: parsed.rows, topics: parsed.topics, issues: parsed.issues,
          columns: parsed.columns || [], sheetName: parsed.sheetName
        };
        Store.putDataset(ds).then(function () {
          var at = S.datasets.findIndex(function (d) { return d.id === ds.id; });
          if (at >= 0) S.datasets[at] = ds; else S.datasets.push(ds);
          toast(ds.rows.length + ' students loaded from ' + ds.name +
                (parsed.issues.length ? ' (' + parsed.issues.length + ' rows skipped)' : ''));
          nextFile(i + 1);
        });
      });
    }).catch(function (e) { toast(e.message, 4000); nextFile(i + 1); });
  })(0);
}

/* ---------------- logo ---------------- */

function applyLogo(dataUrl) {
  S.settings.logo = dataUrl;
  $$('#deckLogo, #blankLogo').forEach(function (img) {
    if (dataUrl) { img.src = dataUrl; img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }
  });
}

function handleLogo(file) {
  var fr = new FileReader();
  fr.onload = function () {
    Theme.trim(fr.result).then(function (url) {
    Theme.fromDataUrl(url, 5).then(function (pal) {
      S.settings.logo = url;
      S.settings.palette = pal;
      Theme.applyPalette(pal, S.settings.theme);
      applyLogo(url);
      Store.setSetting('logo', url); Store.setSetting('palette', pal);
      renderSetup();
      toast('Logo loaded \u2014 theme built from ' + pal.length + ' of its colours.');
    }).catch(function (e) { toast(e.message, 4000); });
    });
  };
  fr.readAsDataURL(file);
}

/* ==================================================================
   PRESENTATION MODE
   ================================================================== */

function fitStage() {
  var wrap = $('.stage-wrap'); if (!wrap) return;
  var r = wrap.getBoundingClientRect();
  var scale = Math.min(r.width / 1920, r.height / 1080);
  document.documentElement.style.setProperty('--stage-scale', scale);
}

function enterDeck(fullscreen) {
  if (!S.rows.length) { toast('Upload a sheet before presenting.', 3500); return; }
  recompute();
  if (!S.slides.length) { toast('Every slide is switched off in Settings.', 3500); return; }
  S.mode = 'deck';
  document.body.dataset.mode = 'deck';
  $('#setup').hidden = true;
  $('#deck').hidden = false;
  S.idx = 0;
  fitStage();
  renderChrome();
  renderSlide();
  if (fullscreen && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(function () { /* user can press F11 */ });
  }
}

function exitDeck() {
  closeOverlay();
  Charts.destroyAll();
  S.mode = 'setup';
  document.body.dataset.mode = 'setup';
  $('#deck').hidden = true;
  $('#setup').hidden = false;
  $('#blankScreen').hidden = true;
  $('#helpScreen').hidden = true;
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  renderSetup();
}

function renderChrome() {
  $('#headTitle').textContent = S.settings.title;
  $('#headSub').textContent = S.settings.centre;
  $('#headDate').textContent = fmtDate(new Date());
  var logo = S.settings.logo;
  var dl = $('#deckLogo');
  if (logo) { dl.src = logo; dl.hidden = false; } else { dl.hidden = true; }
  var bl = $('#blankLogo');
  if (logo) { bl.src = logo; bl.hidden = false; } else { bl.hidden = true; }
  renderChips();
  renderDots();
}

function renderChips() {
  var f = S.filter, c = [];
  if (f.dept    !== 'all') c.push([G(), f.dept, 'dept']);
  if (f.college !== 'all') c.push([P(), f.college, 'college']);
  if (f.cls     !== 'all') c.push(['Class', f.cls, 'cls']);
  if (f.min > 0 || f.max < 100) c.push(['Score', f.min + '\u2013' + f.max + '%', 'range']);
  $('#chips').innerHTML = c.map(function (x) {
    return '<span class="chip" data-clear="' + x[2] + '">' + esc(x[0]) + ': <b>' + esc(x[1]) +
           '</b> <i>&times;</i></span>';
  }).join('');
}

function renderDots() {
  $('#dots').innerHTML = S.slides.map(function (s, i) {
    return '<button class="dot' + (i === S.idx ? ' on' : '') + '" data-go="' + i +
           '" title="' + esc(s.name) + '"></button>';
  }).join('');
  $('#slideName').textContent = S.slides[S.idx] ? S.slides[S.idx].name : '';
  $('#counter').textContent = (S.idx + 1) + ' / ' + S.slides.length;
  $('#progressFill').style.width = ((S.idx + 1) / S.slides.length * 100) + '%';
}

function go(i) {
  if (i < 0 || i >= S.slides.length || i === S.idx) return;
  S.idx = i;
  closeOverlay();
  renderDots();
  renderSlide();
}
function closeFilterPanel() {
  $('#fbPanel').hidden = true;
  $('#searchResults').hidden = true;
}

/* Jump to the front page (the Title slide, or whatever slide 1 is). */
function toStart() {
  closeOverlay();
  var i = S.slides.findIndex(function (s) { return s.id === 'title'; });
  go(i >= 0 ? i : 0);
}
/* Forward from the last slide wraps round, so the deck can run as a loop. */
function next() { if (S.idx < S.slides.length - 1) go(S.idx + 1); else toStart(); }
function prev() { if (S.idx > 0) go(S.idx - 1); }
function home() {
  var i = S.slides.findIndex(function (s) { return s.id === 'overview'; });
  go(i >= 0 ? i : 0);
}

/* ---------------- slide rendering ---------------- */

function renderSlide() {
  var host = $('#slideHost');
  Charts.destroyAll();
  var def = S.slides[S.idx];
  if (!def) { host.innerHTML = ''; return; }

  var rows = filtered();
  var ctx = {
    rows: rows,
    k: Agg.kpis(rows, S.settings.passMark),
    passMark: S.settings.passMark
  };

  host.className = 'slide-host slide-' + def.id;
  host.innerHTML = RENDER[def.id].html(ctx);
  host.classList.remove('enter');
  void host.offsetWidth;                     // restart the transition
  host.classList.add('enter');
  if (RENDER[def.id].after) RENDER[def.id].after(ctx, host);
}

function emptyState(what) {
  return '<div class="empty-slide"><h2>No students match the current filters</h2>' +
         '<p>Press <kbd>F</kbd> to open the filter bar, or <kbd>R</kbd> to reset.</p></div>';
}

/* Animate a number from 0 to its value. */
function countUp(el, value, suffix, decimals) {
  suffix = suffix || ''; decimals = decimals === undefined ? 0 : decimals;
  if (Charts.reducedMotion()) { el.textContent = value.toFixed(decimals) + suffix; return; }
  var t0 = null, dur = 900;
  function step(t) {
    if (t0 === null) t0 = t;
    var p = Math.min(1, (t - t0) / dur);
    var e = 1 - Math.pow(1 - p, 3);
    el.textContent = (value * e).toFixed(decimals) + suffix;
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function kpiCard(value, label, sub, opts) {
  opts = opts || {};
  return '<div class="kpi' + (opts.cls ? ' ' + opts.cls : '') + '">' +
    '<div class="kpi-val" data-count="' + value + '" data-dec="' + (opts.dec || 0) + '" data-suffix="' +
      esc(opts.suffix || '') + '">0' + esc(opts.suffix || '') + '</div>' +
    '<div class="kpi-label">' + esc(label) + '</div>' +
    (sub ? '<div class="kpi-sub">' + sub + '</div>' : '') +
    '</div>';
}
function runCounters(host) {
  $$('[data-count]', host).forEach(function (el) {
    countUp(el, parseFloat(el.dataset.count) || 0, el.dataset.suffix, parseInt(el.dataset.dec, 10) || 0);
  });
}

function medal(i) { return ['\uD83E\uDD47', '\uD83E\uDD48', '\uD83E\uDD49'][i] || ''; }

function burstConfetti() {
  if (Charts.reducedMotion() || typeof confetti !== 'function') return;
  var c1 = Charts.cssVar('--brand-1', '#21479B'),
      c2 = Charts.cssVar('--brand-2', '#F5A623'),
      c3 = Charts.cssVar('--brand-3', '#F0632A');
  confetti({ particleCount: 70, spread: 62, startVelocity: 38, ticks: 110,
             origin: { y: 0.42 }, colors: [c1, c2, c3], disableForReducedMotion: true, zIndex: 60 });
}

var RENDER = {

  /* ---------- 1. Title ---------- */
  title: {
    html: function (c) {
      var logo = S.settings.logo;
      return '<div class="title-slide">' +
        (logo ? '<img class="title-logo" src="' + esc(logo) + '" alt="">' : '') +
        '<h1>' + esc(S.settings.title) + '</h1>' +
        '<h2>' + esc(S.settings.centre) + '</h2>' +
        '<div class="title-meta">' + esc(fmtDate(new Date())) +
          '<span class="dotsep">&middot;</span>' +
          '<b data-count="' + c.k.n + '" data-dec="0" data-suffix="">0</b>&nbsp;students assessed' +
        '</div>' +
        '<div class="title-hint">Press <kbd>&rarr;</kbd> to begin</div>' +
        '</div>';
    },
    after: function (c, host) { runCounters(host); }
  },

  /* ---------- 2. Overview ---------- */
  overview: {
    html: function (c) {
      if (!c.rows.length) return emptyState();
      var k = c.k;
      return '<h2 class="slide-h">Overview</h2>' +
        '<div class="kpi-row">' +
          kpiCard(k.n, 'Students assessed') +
          kpiCard(k.avg, 'Average', 'across all ' + Gs().toLowerCase(), { dec: 1, suffix: '%' }) +
          kpiCard(k.passPct, 'Pass rate', k.passCount + ' of ' + k.n + ' at or above ' + c.passMark + '%',
                  { dec: 1, suffix: '%' }) +
          kpiCard(k.top.pct, 'Highest score',
                  '<b>' + esc(k.top.student) + '</b><br>' + esc(k.top.dept), { dec: 1, suffix: '%' }) +
          kpiCard(k.low.pct, 'Lowest score',
                  '<b>' + esc(k.low.student) + '</b><br>' + esc(k.low.dept), { dec: 1, suffix: '%', cls: 'low' }) +
        '</div>' +
        '<div class="ov-grid">' +
          '<div class="card">' +
            '<h3>Pass and fail</h3>' +
            '<div class="passbar">' +
              '<div class="passbar-fill" style="width:0%" data-w="' + k.passPct + '">' +
                '<span>' + f1(k.passPct) + '% passed</span></div>' +
              '<div class="passbar-rest"><span>' + f1(100 - k.passPct) + '% below ' + c.passMark + '%</span></div>' +
            '</div>' +
            '<p class="card-note"><b>' + k.passCount + '</b> students met the pass mark; <b>' + k.failCount +
              '</b> did not.</p>' +
          '</div>' +
          '<div class="card">' +
            '<h3>Average by ' + esc(G().toLowerCase()) + '</h3>' +
            '<div class="chart-box"><canvas id="ovChart"></canvas></div>' +
          '</div>' +
        '</div>';
    },
    after: function (c, host) {
      if (!c.rows.length) return;
      runCounters(host);
      var fill = $('.passbar-fill', host);
      if (fill) requestAnimationFrame(function () { fill.style.width = fill.dataset.w + '%'; });
      var ovGroups = Agg.groupBy(c.rows, 'dept', c.passMark);
      Charts.groupAvg($('#ovChart', host), ovGroups, function (i) {
        if (ovGroups[i]) openGroup(ovGroups[i].key);
      });
    }
  },

  /* ---------- 3. League table (bar race) ---------- */
  league: {
    html: function (c) {
      if (!c.rows.length) return emptyState();
      var ranked = Agg.groupBy(c.rows, 'dept', c.passMark);
      var gs = Agg.alpha(ranked);                     /* listed A-Z, rank kept */
      var hi = Math.max.apply(null, ranked.map(function (g) { return g.avg; })) || 100;
      var L = raceLayout(gs.length);
      return '<h2 class="slide-h">' + esc(G()) + ' league table' +
             '<span class="slide-h-sub">A\u2013Z &middot; the number is the rank by average %' +
             (L.cols > 1 ? ' &middot; ' + gs.length + ' ' + esc(Gs().toLowerCase()) : '') +
             '</span></h2>' +
             '<div class="race ' + L.cls + '" style="' + L.style + '">' + gs.map(function (g, i) {
        return '<div class="race-row' + (g.rank === 1 ? ' lead' : '') + '" data-group="' + esc(g.key) + '" tabindex="0">' +
          '<div class="race-rank">' + (g.rank === 1 ? '<span class="crown">\uD83C\uDFC6</span>' : g.rank) + '</div>' +
          '<div class="race-name">' + esc(g.key) + '</div>' +
          '<div class="race-track">' +
            '<div class="race-bar" style="width:0%" data-w="' + (g.avg / hi * 100) + '"></div>' +
          '</div>' +
          '<div class="race-val">' + f1(g.avg) + '%</div>' +
          '<div class="race-pass">pass <b>' + f1(g.passPct) + '%</b></div>' +
          '<div class="race-n">' + g.n + ' students</div>' +
          '</div>';
      }).join('') + '</div>' +
      '<p class="slide-foot-note">' + esc(ranked[0].key) + ' leads at ' + f1(ranked[0].avg) + '%' +
        (ranked.length > 1 ? ', ' + f1(ranked[0].avg - ranked[ranked.length - 1].avg) + ' points clear of ' +
          esc(ranked[ranked.length - 1].key) : '') + '. Press <kbd>1</kbd>\u2013<kbd>' +
        Math.min(9, gs.length) + '</kbd> or click a row to open a ' + esc(G().toLowerCase()) + '.</p>';
    },
    after: function (c, host) {
      if (!c.rows.length) return;
      fitRaceNames(host);
      var bars = $$('.race-bar', host);
      /*  Stagger faster when there are many rows, so the race still finishes
          in about the same time however many courses there are.            */
      var step = Math.max(18, Math.round(1200 / Math.max(1, bars.length)));
      if (Charts.reducedMotion()) {
        bars.forEach(function (b) { b.style.transition = 'none'; b.style.width = b.dataset.w + '%'; });
        return;
      }
      bars.forEach(function (b, i) {
        setTimeout(function () { b.style.width = b.dataset.w + '%'; }, 60 + i * step);
      });
      var crown = $('.crown', host);
      if (crown) setTimeout(function () { crown.classList.add('drop'); }, 60 + bars.length * step + 300);
    }
  },

  /* ---------- 4. Group tiles ---------- */
  groups: {
    html: function (c) {
      if (!c.rows.length) return emptyState();
      var gs = Agg.alpha(Agg.groupBy(c.rows, 'dept', c.passMark));
      var T = tileLayout(gs.length);
      return '<h2 class="slide-h">' + esc(Gs()) +
        '<span class="slide-h-sub">A\u2013Z &middot; ' + gs.length + ' in all &middot; click a tile' +
        (gs.length > 9 ? ', or press 1\u20139 for the first nine' : ', or press its number') +
        '</span></h2>' +
        '<div class="tiles ' + T.cls + '" style="' + T.style + '">' + gs.map(function (g, i) {
          return '<button class="tile' + (i < 9 ? ' has-key' : '') +
            '" data-group="' + esc(g.key) + '">' +
            (i < 9 ? '<span class="tile-key">' + (i + 1) + '</span>' : '') +
            '<div class="tile-name">' +
              (g.rank === 1 ? '<span class="tile-crown">\uD83C\uDFC6</span>' : '') +
              esc(g.key) + '</div>' +
            '<div class="tile-avg">' + f1(g.avg) + '<small>%</small></div>' +
            '<div class="tile-meta"><span>' + g.n + ' students</span>' +
              '<span class="' + (g.passPct < 75 ? 'warn' : '') + '">pass ' + f1(g.passPct) + '%</span></div>' +
            '<div class="tile-spark"><div class="tile-spark-fill" style="width:' + g.avg + '%"></div></div>' +
            '</button>';
        }).join('') + '</div>';
    }
  },

  /* ---------- 5. Distribution ---------- */
  dist: {
    html: function (c) {
      if (!c.rows.length) return emptyState();
      var d = Agg.distribution(c.rows);
      var fail = d.filter(function (b) { return b.lo < c.passMark; })
                  .reduce(function (s, b) { return s + b.count; }, 0);
      return '<h2 class="slide-h">Score distribution' +
        '<span class="slide-h-sub">' + c.rows.length +
        ' students &middot; click a bar to see who is in it</span></h2>' +
        '<div class="chart-box big"><canvas id="distChart"></canvas></div>' +
        '<p class="slide-foot-note"><b>' + f1(fail / c.rows.length * 100) + '%</b> of students (' +
        fail + ') scored below the ' + c.passMark + '% pass mark. ' +
        'The strongest band is <b>' + d.slice().sort(function (a, b) { return b.count - a.count; })[0].label +
        '</b>.</p>';
    },
    after: function (c, host) {
      if (!c.rows.length) return;
      Charts.distribution($('#distChart', host), Agg.distribution(c.rows), c.passMark,
        function (band) { openBand(band, c.rows); });
    }
  },

  /* ---------- 6. Class-wise ---------- */
  classes: {
    html: function (c) {
      var rows = c.rows.filter(function (r) { return r.cls; });
      if (!rows.length) return emptyState();
      var gs = Agg.groupBy(rows, 'cls', c.passMark);
      var worst = gs[gs.length - 1];
      return '<h2 class="slide-h">Class-wise analysis' +
        '<span class="slide-h-sub">' + gs.length +
        ' classes &middot; ranked by average % &middot; click a bar for the students</span></h2>' +
        '<div class="chart-box big"><canvas id="clsChart"></canvas></div>' +
        '<p class="slide-foot-note"><b>' + esc(gs[0].key) + '</b> leads at ' + f1(gs[0].avg) +
        '%; <b>' + esc(worst.key) + '</b> trails at ' + f1(worst.avg) + '% with a ' + f1(worst.passPct) +
        '% pass rate.</p>';
    },
    after: function (c, host) {
      var rows = c.rows.filter(function (r) { return r.cls; });
      if (!rows.length) return;
      var groups = Agg.groupBy(rows, 'cls', c.passMark);
      Charts.classBars($('#clsChart', host), groups, c.passMark, function (i) {
        var g = groups[i];
        if (g) openList('Class ' + g.key, f1(g.avg) + '% average \u00b7 ' + f1(g.passPct) +
                        '% pass rate', g.rows);
      });
    }
  },

  /* ---------- 7. Top and bottom ---------- */
  topbot: {
    html: function (c) {
      if (!c.rows.length) return emptyState();
      var top = Agg.ranked(c.rows).slice(0, 10);
      var gs = Agg.groupBy(c.rows, 'dept', c.passMark).slice().sort(function (a, b) { return a.passPct - b.passPct; });
      var weakGroups = gs.slice(0, 3);
      var clsRows = c.rows.filter(function (r) { return r.cls; });
      var weakCls = clsRows.length
        ? Agg.groupBy(clsRows, 'cls', c.passMark).slice().sort(function (a, b) { return a.passPct - b.passPct; }).slice(0, 3)
        : [];
      return '<h2 class="slide-h">Top performers and areas for attention</h2>' +
        '<div class="tb-grid">' +
          '<div class="card">' +
            '<h3>Top 10 overall</h3>' +
            '<ol class="rank-list">' + top.map(function (r, i) {
              return '<li data-student="' + esc(r.student) + '" data-dept="' + esc(r.dept) + '" tabindex="0">' +
                '<span class="rk' + (i < 3 ? ' medal' : '') + '">' + (i < 3 ? medal(i) : (i + 1)) + '</span>' +
                '<span class="rl-name">' + esc(r.student) + '</span>' +
                '<span class="rl-dept">' + esc(r.dept) + '</span>' +
                '<span class="rl-pct">' + f1(r.pct) + '%</span></li>';
            }).join('') + '</ol>' +
          '</div>' +
          '<div class="card attention">' +
            '<h3>Needs attention</h3>' +
            '<h4>' + esc(Gs()) + ' by pass rate</h4>' +
            '<ul class="att-list">' + weakGroups.map(function (g) {
              return '<li data-group="' + esc(g.key) + '" tabindex="0"><span>' + esc(g.key) + '</span>' +
                '<b class="' + (g.passPct < 75 ? 'bad' : '') + '">' + f1(g.passPct) + '% pass</b>' +
                '<i>' + f1(g.avg) + '% avg &middot; ' + g.n + ' students</i></li>';
            }).join('') + '</ul>' +
            (weakCls.length ? '<h4>Classes by pass rate</h4><ul class="att-list">' + weakCls.map(function (g) {
              return '<li><span>' + esc(g.key) + '</span>' +
                '<b class="' + (g.passPct < 75 ? 'bad' : '') + '">' + f1(g.passPct) + '% pass</b>' +
                '<i>' + f1(g.avg) + '% avg &middot; ' + g.n + ' students</i></li>';
            }).join('') + '</ul>' : '') +
          '</div>' +
        '</div>';
    }
  },

  /* ---------- 8. Promotion and grades ---------- */
  grades: {
    html: function (c) {
      if (!c.rows.length) return emptyState();
      var k = c.k, t = Agg.tiers(c.rows, c.passMark);
      var promoted = t.filter(function (x) { return x.promoted; });
      var good = t.filter(function (x) { return x.lo >= 60; })
                  .reduce(function (n, x) { return n + x.count; }, 0);
      var goodPct = c.rows.length ? Agg.pct1(good / c.rows.length * 100) : 0;

      function range(x) {
        return x.lo >= 100 ? '100%'
             : (f1(x.lo) + '\u2013' + f1(x.hi) + '%').replace(/\.0/g, '');
      }

      return '<h2 class="slide-h">Promotion &amp; grades' +
        '<span class="slide-h-sub">' + c.rows.length + ' students &middot; promoted at ' +
        c.passMark + '% &middot; click a band to see who is in it</span></h2>' +

        '<div class="gr-head">' +
          '<div class="gr-big">' +
            '<b data-count="' + k.avg + '" data-dec="1" data-suffix="%">0%</b>' +
            '<span>Average score</span></div>' +
          '<div class="gr-big good">' +
            '<b data-count="' + k.passCount + '">0</b>' +
            '<span>Promoted \u00b7 ' + f1(k.passPct) + '% of all students</span></div>' +
          '<div class="gr-big">' +
            '<b data-count="' + good + '">0</b>' +
            '<span>Scored 60% or better \u00b7 ' + f1(goodPct) + '%</span></div>' +
        '</div>' +

        '<div class="gr-bands">' + t.map(function (x, i) {
          var w = x.pct;
          return '<button class="gr-band' + (x.promoted ? '' : ' fail') +
            '" data-lo="' + x.lo + '" data-hi="' + x.hi + '" data-label="' + esc(x.label) + '"' +
            (x.count ? '' : ' disabled') + '>' +
            '<span class="gr-label">' + esc(x.label) +
              '<i>' + range(x) + '</i></span>' +
            '<span class="gr-track"><span class="gr-bar" style="width:0%" data-w="' + w + '"' +
              ' data-d="' + (i * 70) + '"></span></span>' +
            '<span class="gr-count"><b>' + x.count + '</b> <i>' + f1(x.pct) + '%</i></span>' +
            '</button>';
        }).join('') + '</div>' +

        '<p class="slide-foot-note"><b>' + k.passCount + ' of ' + k.n + '</b> students (' +
          f1(k.passPct) + '%) are promoted, and <b>' + good + '</b> (' + f1(goodPct) +
          '%) are at 60% or better. ' +
          (promoted[0] && promoted[0].count
            ? promoted[0].count + ' reached ' + esc(promoted[0].label.toLowerCase()) + '.'
            : '') + '</p>';
    },
    after: function (c, host) {
      if (!c.rows.length) return;
      runCounters(host);
      var bars = $$('.gr-bar', host);
      if (Charts.reducedMotion()) {
        bars.forEach(function (b) { b.style.transition = 'none'; b.style.width = b.dataset.w + '%'; });
      } else {
        bars.forEach(function (b) {
          setTimeout(function () { b.style.width = b.dataset.w + '%'; }, 80 + (+b.dataset.d));
        });
      }
      $$('.gr-band', host).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var lo = parseFloat(btn.dataset.lo), hi = parseFloat(btn.dataset.hi);
          var list = c.rows.filter(function (r) { return r.pct >= lo && r.pct <= hi; });
          if (list.length) openList(btn.dataset.label, range0(lo, hi), list);
        });
      });
      function range0(lo, hi) { return lo + '% to ' + hi + '%'; }
    }
  },

  /* ---------- 9. Key insights ---------- */
  insights: {
    html: function (c) {
      if (!c.rows.length) return emptyState();
      var list = Agg.insights(c.rows, {
        passMark: c.passMark, topics: S.topics,
        groupLabel: G(), parentLabel: P()
      });
      var icon = { up: '\u25B2', down: '\u25BC', flat: '\u25CF' };
      return '<h2 class="slide-h">Key insights</h2>' +
        '<div class="ins-grid">' + list.map(function (x, i) {
          return '<div class="ins ' + x.tone + '" style="--d:' + (i * 70) + 'ms">' +
            '<span class="ins-icon">' + icon[x.tone] + '</span>' +
            '<p>' + esc(x.text) + '</p></div>';
        }).join('') + '</div>';
    }
  },

  /* ---------- 10. Thank you ---------- */
  thanks: {
    html: function (c) {
      var logo = S.settings.logo, k = c.k;
      var courses = Agg.groupBy(c.rows, 'dept', c.passMark).length;
      var centres = Agg.groupBy(c.rows, 'college', c.passMark).length;

      /*  A closing recap: the four numbers management is most likely to ask
          about, so the slide still earns its place while you take questions. */
      function stat(val, label, opts) {
        opts = opts || {};
        return '<div class="ts">' +
          '<b data-count="' + val + '" data-dec="' + (opts.dec || 0) + '"' +
            (opts.suffix ? ' data-suffix="' + opts.suffix + '"' : '') + '>0' +
            (opts.suffix || '') + '</b>' +
          '<span>' + esc(label) + '</span></div>';
      }

      return '<div class="thanks-slide">' +
        '<div class="thanks-left">' +
          (logo ? '<img class="thanks-logo" src="' + esc(logo) + '" alt="">' : '') +
          '<div class="thanks-stats">' +
            stat(k.n, 'Students') +
            stat(k.avg, 'Average', { dec: 1, suffix: '%' }) +
            stat(k.passPct, 'Pass rate', { dec: 1, suffix: '%' }) +
            stat(courses, courses === 1 ? G() : G() + 's') +
          '</div>' +
          '<div class="thanks-meta">' + esc(S.settings.title) +
            '<span class="dotsep">&middot;</span>' + esc(fmtDate(new Date())) +
            '<span class="dotsep">&middot;</span>' + centres + ' ' +
            esc(centres === 1 ? P() : P() + 's') +
          '</div>' +
        '</div>' +
        '<div class="thanks-right">' +
          '<h1>Thank you</h1>' +
          '<h2>Questions?</h2>' +
          '<button class="btn btn-primary btn-lg to-start" data-to-start>' +
            '\u2302&nbsp; Back to the start</button>' +
          '<div class="title-hint">or press &rarr; once more</div>' +
        '</div>' +
        '</div>';
    },
    after: function (c, host) { runCounters(host); }
  }
};

/* ---------------- fitting many courses onto one slide ----------------
   Both the league table and the course tiles have to hold whatever number
   of courses the sheet happens to contain, without ever scrolling. Each
   picks a column count and a type scale from that number, and hands the
   sizes to CSS as custom properties.                                      */

/* Roughly how much height a slide body has, in stage pixels (1920x1080). */
var BODY_H = 740;

/* League table: one column while it fits, two columns beyond that. */
function raceLayout(n) {
  var cols = n > 24 ? 3 : n > 12 ? 2 : 1;
  var perCol = Math.ceil(n / cols);

  /*  rows-per-column -> type scale. Chosen so the smallest text still clears
      18px on a 1366x768 projector (which renders at 0.711 of stage size).  */
  var t = perCol <= 6  ? { rank: 42, name: 36, val: 38, meta: 26, pass: 30, pad: 10, gap: 14 }
        : perCol <= 9  ? { rank: 36, name: 31, val: 33, meta: 25, pass: 28, pad: 7,  gap: 10 }
        : perCol <= 12 ? { rank: 30, name: 27, val: 29, meta: 23, pass: 25, pad: 5,  gap: 7 }
        :                { rank: 26, name: 24, val: 26, meta: 21, pass: 22, pad: 3,  gap: 5 };

  /*  As columns multiply there is no room for every figure. The student
      count goes first, then the pass rate; rank, name, bar and average -
      the things the slide is actually about - always stay.               */
  /*  Once the table splits into columns there is not room for the student
      count beside a full-length course name, and the name matters more.   */
  var lean = cols > 1 || perCol > 13;
  var veryLean = cols === 3;
  /*  In one column the bar gets a column of its own and the name column is
      widened to the real course names after the first paint (see fitRaceNames).
      Split across columns there is no width for both a bar and a full course
      name, so the bar moves behind the row as a proportional fill: the name
      then takes every pixel that is left, and the ranking is still visible
      at a glance.                                                          */
  var cap = 700;
  var track = cols === 3 ? '44px minmax(0,1fr) 96px'
            : cols === 2 ? '52px minmax(0,1fr) 104px 148px'
            :              (lean ? '86px var(--rnamew) minmax(160px,1fr) 150px 200px'
                                 : '86px var(--rnamew) minmax(160px,1fr) 150px 200px 180px');

  return {
    cls: 'race-c' + cols + (lean ? ' lean' : '') + (veryLean ? ' very-lean' : '') +
         (cols > 1 ? ' race-fill' : ''),
    style: [
      '--rcols:' + track, '--rrank:' + t.rank + 'px', '--rname:' + t.name + 'px',
      '--rval:' + t.val + 'px', '--rmeta:' + t.meta + 'px', '--rpass:' + t.pass + 'px',
      '--rpad:' + t.pad + 'px', '--rgap:' + t.gap + 'px',
      '--rrows:' + perCol,
      '--rnamew:' + (cols === 3 ? 180 : cols === 2 ? 220 : 330) + 'px',
      '--rnamecap:' + cap
    ].join(';')
  };
}

/*  Widen the league table's name column to the names actually present, so
    "COMMERCE SECTION A" is not cut to "COMMERCE SECT...". Each .race-name
    is clipped with an ellipsis, so its scrollWidth is the full text width. */
function fitRaceNames(host) {
  var race = $('.race', host);
  if (!race || race.classList.contains('race-fill')) return;   /* name already takes 1fr */
  var widest = 0;
  $$('.race-name', host).forEach(function (n) {
    if (n.scrollWidth > widest) widest = n.scrollWidth;
  });
  if (!widest) return;
  var cap = parseFloat(race.style.getPropertyValue('--rnamecap')) || 330;
  race.style.setProperty('--rnamew', Math.min(cap, Math.ceil(widest) + 6) + 'px');
}

/* Course tiles: more columns as the course count grows. */
function tileLayout(n) {
  var cols = n <= 4 ? 2 : n <= 6 ? 3 : n <= 12 ? 4 : n <= 20 ? 5 : n <= 30 ? 6 : 7;
  var rows = Math.ceil(n / cols);

  /*  From five rows down the tiles drop to name and average only - the
      student count and the spark bar are dropped rather than shrinking
      the course name below what reads from the back of a room.          */
  var t = rows <= 2 ? { name: 33, avg: 76, pct: 32, meta: 26, top: 6, key: 38, pad: '24px 26px 22px' }
        : rows === 3 ? { name: 29, avg: 60, pct: 26, meta: 23, top: 5, key: 34, pad: '18px 20px 16px' }
        : rows === 4 ? { name: 26, avg: 44, pct: 20, meta: 20, top: 4, key: 28, pad: '12px 16px 10px' }
        :              { name: 26, avg: 44, pct: 20, meta: 18, top: 2, key: 26, pad: '10px 14px 10px' };

  return {
    cls: 'tiles-r' + Math.min(5, rows),
    style: [
      'grid-template-columns:repeat(' + cols + ',1fr)',
      'grid-template-rows:repeat(' + rows + ',1fr)',
      '--tname:' + t.name + 'px', '--tavg:' + t.avg + 'px', '--tpct:' + t.pct + 'px',
      '--tmeta:' + t.meta + 'px', '--ttop:' + t.top + 'px', '--tkey:' + t.key + 'px',
      '--tpad:' + t.pad
    ].join(';')
  };
}

/* ---------------- drill-down overlays ----------------
   Overlays form a stack, so you can go Courses -> a course -> a student, or
   Distribution -> a score band -> a student, and Esc walks back out one step
   at a time instead of dumping you back on the slide.                      */

var LIST_COLS = 3, LIST_ROWS = 13;           // 39 students to a page
var PAGE_SIZE = LIST_COLS * LIST_ROWS;

function topOverlay() { return S.stack.length ? S.stack[S.stack.length - 1] : null; }

function pushOverlay(entry) { S.stack.push(entry); renderOverlay(); }

function closeOverlay() {
  var h = $('#overlayHost');
  S.stack = [];
  if (!h || h.hidden) return;
  Charts.destroyAll();
  h.hidden = true; h.innerHTML = '';
  /* the slide beneath may have lost its charts - redraw it */
  if (S.mode === 'deck') renderSlide();
}

/* Step back one level; false when there is nothing left to step back to. */
function overlayBack() {
  if (S.stack.length > 1) { S.stack.pop(); renderOverlay(); return true; }
  return false;
}

function renderOverlay() {
  var e = topOverlay();
  if (!e) { closeOverlay(); return; }
  var h = $('#overlayHost');
  Charts.destroyAll();
  var built = e.type === 'group'   ? buildGroupSheet(e)
            : e.type === 'student' ? buildStudentSheet(e)
            :                        buildListSheet(e);
  if (!built) { S.stack.pop(); if (S.stack.length) renderOverlay(); else closeOverlay(); return; }
  h.innerHTML = built.html;
  h.hidden = false;
  if (built.after) built.after(h);
}

/* ---------- a course ---------- */

function openGroup(key) {
  var rows = filtered().filter(function (r) { return r.dept === key; });
  if (!rows.length) { toast('No students in ' + key + ' with the current filters.'); return; }
  pushOverlay({ type: 'group', key: key, fresh: true });
}

function buildGroupSheet(e) {
  var rows = filtered().filter(function (r) { return r.dept === e.key; });
  if (!rows.length) return null;
  var k = Agg.kpis(rows, S.settings.passMark);
  var top = Agg.ranked(rows).slice(0, 10);
  var podium = top.slice(0, 3);
  var rest = top.slice(3);

  var html =
    '<div class="ov-sheet" role="dialog" aria-label="' + esc(e.key) + ' detail">' +
      '<div class="ov-head">' +
        '<button class="ov-back" data-close>&larr;</button>' +
        '<h2>' + esc(e.key) + '</h2>' +
        '<span class="ov-sub">Top performers</span>' +
        '<button class="ov-action" data-list-group="' + esc(e.key) + '">All ' +
          rows.length + ' students</button>' +
        '<kbd class="ov-esc">Esc</kbd>' +
      '</div>' +
      '<div class="ov-body">' +
        '<div class="ov-left">' +
          '<div class="podium">' + [1, 0, 2].map(function (pos) {
            var r = podium[pos]; if (!r) return '';
            return '<div class="pod pod-' + (pos + 1) + '" data-student="' + esc(r.student) +
              '" data-dept="' + esc(r.dept) + '" tabindex="0">' +
              '<div class="pod-medal">' + medal(pos) + '</div>' +
              '<div class="pod-name">' + esc(r.student) + '</div>' +
              '<div class="pod-pct">' + f1(r.pct) + '%</div>' +
              '<div class="pod-block"><span>' + (pos + 1) + '</span></div>' +
              '</div>';
          }).join('') + '</div>' +
          (rest.length ? '<ol class="rank-list compact" start="4">' + rest.map(function (r, i) {
            return '<li data-student="' + esc(r.student) + '" data-dept="' + esc(r.dept) + '" tabindex="0">' +
              '<span class="rk">' + (i + 4) + '</span>' +
              '<span class="rl-name">' + esc(r.student) + '</span>' +
              (r.cls ? '<span class="rl-dept">' + esc(r.cls) + '</span>' : '<span class="rl-dept"></span>') +
              '<span class="rl-pct">' + f1(r.pct) + '%</span></li>';
          }).join('') + '</ol>' : '') +
        '</div>' +
        '<div class="ov-right">' +
          '<div class="kpi-row mini">' +
            kpiCard(k.n, 'Students') +
            kpiCard(k.avg, 'Average', '', { dec: 1, suffix: '%' }) +
            kpiCard(k.passPct, 'Pass rate', '', { dec: 1, suffix: '%' }) +
            kpiCard(k.top.pct, 'Highest', esc(k.top.student), { dec: 1, suffix: '%' }) +
          '</div>' +
          '<div class="card grow">' +
            '<h3>Score distribution \u2014 ' + esc(e.key) + '<small>click a bar</small></h3>' +
            '<div class="chart-box"><canvas id="grpChart"></canvas></div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

  return { html: html, after: function (h) {
    runCounters(h);
    Charts.miniDistribution($('#grpChart', h), Agg.distribution(rows), S.settings.passMark,
      function (band) { openBand(band, rows, e.key); });
    if (e.fresh && podium.length) { e.fresh = false; setTimeout(burstConfetti, 420); }
  } };
}

/* ---------- a list of students ----------
   Paged rather than scrolled, so it stays drivable from a clicker.        */

function openList(title, sub, rows) {
  if (!rows.length) { toast('No students match that.'); return; }
  pushOverlay({ type: 'list', title: title, sub: sub, rows: Agg.ranked(rows), page: 0 });
}

/* Click on a histogram bar. */
function openBand(band, rows, within) {
  var hit = rows.filter(function (r) { return r.pct >= band.lo && r.pct <= band.hi; });
  if (!hit.length) { toast('No students scored ' + band.label + '%.'); return; }
  openList('Scored ' + band.label + '%',
           (within ? within + ' \u00b7 ' : '') + hit.length + ' students', hit);
}

function listPage(delta) {
  var e = topOverlay();
  if (!e || e.type !== 'list') return false;
  var pages = Math.max(1, Math.ceil(e.rows.length / PAGE_SIZE));
  var next = Math.min(pages - 1, Math.max(0, e.page + delta));
  if (next !== e.page) { e.page = next; renderOverlay(); }
  return true;                                /* absorbed either way */
}

function buildListSheet(e) {
  var pages = Math.max(1, Math.ceil(e.rows.length / PAGE_SIZE));
  if (e.page >= pages) e.page = pages - 1;
  var from = e.page * PAGE_SIZE;
  var slice = e.rows.slice(from, from + PAGE_SIZE);
  var pm = S.settings.passMark;

  var cols = [];
  for (var c = 0; c < LIST_COLS; c++) cols.push(slice.slice(c * LIST_ROWS, (c + 1) * LIST_ROWS));

  var html =
    '<div class="ov-sheet list" role="dialog" aria-label="' + esc(e.title) + '">' +
      '<div class="ov-head">' +
        '<button class="ov-back" data-close>&larr;</button>' +
        '<h2>' + esc(e.title) + '</h2>' +
        '<span class="ov-sub">' + esc(e.sub || '') + '</span>' +
        '<kbd class="ov-esc">Esc</kbd>' +
      '</div>' +
      '<div class="list-body">' + cols.map(function (col, ci) {
        return '<div class="list-col">' + col.map(function (r, i) {
          return '<button class="lrow' + (r.pct < pm ? ' fail' : '') + '" data-student="' +
            esc(r.student) + '" data-dept="' + esc(r.dept) + '">' +
            '<span class="lrow-rank">' + (from + ci * LIST_ROWS + i + 1) + '</span>' +
            '<span class="lrow-main">' +
              '<span class="lrow-name">' + esc(r.student) + '</span>' +
              '<span class="lrow-sub">' + esc(r.dept) +
                (r.cls ? ' \u00b7 ' + esc(r.cls) : '') + ' \u00b7 ' + r.mark + '/' + r.max + '</span>' +
            '</span>' +
            '<span class="lrow-pct">' + f1(r.pct) + '%</span>' +
            '</button>';
        }).join('') + '</div>';
      }).join('') + '</div>' +
      '<div class="list-foot">' +
        '<button class="btn btn-ghost" data-page="-1"' + (e.page === 0 ? ' disabled' : '') +
          '>&larr; Previous</button>' +
        '<span class="list-count">Showing <b>' + (from + 1) + '\u2013' + (from + slice.length) +
          '</b> of <b>' + e.rows.length + '</b>' +
          (pages > 1 ? '<i>page ' + (e.page + 1) + ' of ' + pages + '</i>' : '') + '</span>' +
        '<button class="btn btn-ghost" data-page="1"' + (e.page >= pages - 1 ? ' disabled' : '') +
          '>Next &rarr;</button>' +
      '</div>' +
    '</div>';

  return { html: html };
}

/* ---------- one student ---------- */

function openStudent(name, dept) {
  var all = filtered();
  var row = all.find(function (r) { return r.student === name && (!dept || r.dept === dept); });
  if (!row) { toast('That student is not in the current filter.'); return; }
  pushOverlay({ type: 'student', name: name, dept: dept });
}

function buildStudentSheet(e) {
  var all = filtered();
  var row = all.find(function (r) { return r.student === e.name && (!e.dept || r.dept === e.dept); });
  if (!row) return null;
  var deptRows = all.filter(function (r) { return r.dept === row.dept; });
  var rankDept = Agg.rankOf(deptRows, row);
  var rankAll = Agg.rankOf(all, row);
  var pm = S.settings.passMark;

  var badge = row.pct >= 90 ? { t: 'Outstanding', c: 'gold' }
            : row.pct >= 75 ? { t: 'Strong pass', c: 'blue' }
            : row.pct >= pm ? { t: 'Pass', c: 'green' }
            : { t: 'Below pass mark', c: 'red' };
  if (rankAll === 1) badge = { t: 'Top performer overall', c: 'gold' };
  else if (rankDept === 1) badge = { t: 'Top of ' + row.dept, c: 'gold' };

  var C = 2 * Math.PI * 160;
  var html =
    '<div class="ov-sheet student" role="dialog" aria-label="' + esc(e.name) + ' profile">' +
      '<div class="ov-head">' +
        '<button class="ov-back" data-close>&larr;</button>' +
        '<h2>Student profile</h2><span class="ov-sub"></span><kbd class="ov-esc">Esc</kbd>' +
      '</div>' +
      '<div class="profile">' +
        '<div class="ring-wrap">' +
          '<svg class="ring" viewBox="0 0 360 360">' +
            '<circle class="ring-bg" cx="180" cy="180" r="160"></circle>' +
            '<circle class="ring-fg" cx="180" cy="180" r="160" ' +
              'stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '" ' +
              'data-offset="' + (C * (1 - row.pct / 100)) + '"></circle>' +
          '</svg>' +
          '<div class="ring-val"><b data-count="' + row.pct + '" data-dec="1" data-suffix="%">0%</b>' +
            '<small>' + row.mark + ' of ' + row.max + '</small></div>' +
        '</div>' +
        '<div class="profile-main">' +
          '<h3>' + esc(row.student) + '</h3>' +
          '<div class="badge ' + badge.c + '">' + esc(badge.t) + '</div>' +
          '<dl class="profile-facts">' +
            '<div><dt>' + esc(G()) + '</dt><dd>' + esc(row.dept) + '</dd></div>' +
            '<div><dt>' + esc(P()) + '</dt><dd>' + esc(row.college) + '</dd></div>' +
            (row.cls ? '<div><dt>Class</dt><dd>' + esc(row.cls) + '</dd></div>' : '') +
            '<div><dt>Mark</dt><dd>' + row.mark + ' / ' + row.max + '</dd></div>' +
            '<div><dt>Rank in ' + esc(row.dept) + '</dt><dd>' + rankDept + ' of ' + deptRows.length + '</dd></div>' +
            '<div><dt>Overall rank</dt><dd>' + rankAll + ' of ' + all.length + '</dd></div>' +
          '</dl>' +
          (row.topics ? '<div class="profile-topics">' + S.topics.map(function (t) {
            var v = row.topics[t.key];
            if (v == null) return '';
            var pp = Agg.pct1(v / t.max * 100);
            return '<div class="pt"><span class="pt-label">' + esc(t.label) + '</span>' +
              '<span class="pt-track"><i style="width:' + pp + '%"></i></span>' +
              '<b>' + v + '/' + t.max + '</b></div>';
          }).join('') + '</div>' : '') +
        '</div>' +
      '</div>' +
    '</div>';

  return { html: html, after: function (h) {
    runCounters(h);
    var fg = $('.ring-fg', h);
    if (!fg) return;
    if (Charts.reducedMotion()) { fg.style.transition = 'none'; fg.style.strokeDashoffset = fg.dataset.offset; }
    else requestAnimationFrame(function () {
      requestAnimationFrame(function () { fg.style.strokeDashoffset = fg.dataset.offset; });
    });
  } };
}


/* ---------------- filters ---------------- */

function syncFilterUI() {
  var rows = S.rows;
  function fill(sel, key, allLabel) {
    var vals = Array.from(new Set(rows.map(function (r) { return r[key]; }).filter(Boolean))).sort();
    sel.innerHTML = '<option value="all">' + esc(allLabel) + '</option>' +
      vals.map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('');
    sel.value = S.filter[key] || 'all';
  }
  fill($('#fDept'), 'dept', 'All ' + Gs().toLowerCase());
  fill($('#fCollege'), 'college', 'All ' + P().toLowerCase() + 's');
  fill($('#fClass'), 'cls', 'All classes');
  $('.fb-class').style.display = hasClasses() ? '' : 'none';
  $('#fbGroupLabel').textContent = G();
  $('#fbParentLabel').textContent = P();
  $('#fMin').value = S.filter.min;
  $('#fMax').value = S.filter.max;
  $('#fRangeOut').textContent = S.filter.min + ' \u2013 ' + S.filter.max;
}

function applyFilter() {
  renderChips();
  renderSlide();
  renderDots();
}

function resetFilter() {
  S.filter = { dept: 'all', college: 'all', cls: 'all', min: 0, max: 100 };
  syncFilterUI();
  applyFilter();
  toast('Filters reset');
}

/* ---------------- export ---------------- */

function activeFilterText() {
  var f = S.filter, p = [];
  if (f.dept !== 'all') p.push(G() + ': ' + f.dept);
  if (f.college !== 'all') p.push(P() + ': ' + f.college);
  if (f.cls !== 'all') p.push('Class: ' + f.cls);
  if (f.min > 0 || f.max < 100) p.push('Score: ' + f.min + '-' + f.max + '%');
  return p.length ? p.join('  |  ') : 'No filters - all students';
}

function exportCsv() {
  var rows = filtered();
  if (!rows.length) { toast('Nothing to export with the current filters.'); return; }
  var head = [G(), P(), 'Student Name', 'Class', 'Mark', 'Max Mark', 'Percentage']
    .concat(S.topics.map(function (t) { return t.label + ' (' + t.max + ')'; }));
  var lines = [head];
  Agg.ranked(rows).forEach(function (r) {
    var line = [r.dept, r.college, r.student, r.cls || '', r.mark, r.max, r.pct];
    S.topics.forEach(function (t) { line.push(r.topics && r.topics[t.key] != null ? r.topics[t.key] : ''); });
    lines.push(line);
  });
  var csv = lines.map(function (l) {
    return l.map(function (v) {
      v = String(v == null ? '' : v);
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(',');
  }).join('\r\n');
  var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  download(blob, slugify(S.settings.title) + '-' + stamp() + '.csv');
  toast(rows.length + ' rows exported to CSV');
}

function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'assessment';
}
function stamp() {
  var d = new Date(), p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
}
function download(blob, name) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click();
  /* Give the browser room to finish reading the blob on a slow disk before
     the object URL is released; a revoke that lands too early cancels it. */
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}

function exportPdf() {
  if (!S.rows.length) { toast('Nothing to export.'); return; }
  var veil = $('#exportVeil'), msg = $('#exportMsg');
  var wasIdx = S.idx;
  veil.hidden = false;
  closeOverlay();
  $('#fbPanel').hidden = true;

  var jsPDFCtor = (window.jspdf && window.jspdf.jsPDF) || window.jsPDF;
  var pdf = new jsPDFCtor({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  var PW = 297, PH = 210, FOOT = 9;
  var imgH = PH - FOOT;
  var bg = Charts.cssVar('--bg', '#ffffff');
  var stage = $('#stage');

  document.body.classList.add('exporting');

  var i = 0;
  function step() {
    if (i >= S.slides.length) return finish();
    msg.textContent = 'Rendering slide ' + (i + 1) + ' of ' + S.slides.length + '\u2026';
    S.idx = i;
    renderDots();
    renderSlide();
    /* let the slide's entry animation and charts settle */
    setTimeout(function () {
      html2canvas(stage, {
        backgroundColor: bg, scale: 1, logging: false,
        width: 1920, height: 1080, windowWidth: 1920, windowHeight: 1080,
        scrollX: 0, scrollY: 0
      }).then(function (canvas) {
        if (i > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PW, imgH, undefined, 'FAST');
        pdf.setFontSize(8);
        pdf.setTextColor(110);
        pdf.text(S.settings.title + '  |  ' + S.settings.centre + '  |  ' + fmtDate(new Date()),
                 8, PH - 3.2);
        pdf.text(activeFilterText(), PW / 2, PH - 3.2, { align: 'center' });
        pdf.text((i + 1) + ' / ' + S.slides.length, PW - 8, PH - 3.2, { align: 'right' });
        i++;
        step();
      }).catch(function (e) {
        document.body.classList.remove('exporting');
        veil.hidden = true;
        toast('PDF export failed: ' + e.message, 5000);
      });
    }, Charts.reducedMotion() ? 120 : 900);
  }

  function finish() {
    document.body.classList.remove('exporting');
    pdf.save(slugify(S.settings.title) + '-' + stamp() + '.pdf');
    veil.hidden = true;
    S.idx = wasIdx;
    renderDots(); renderSlide();
    toast('PDF saved \u2014 ' + S.slides.length + ' landscape pages');
  }

  setTimeout(step, 60);
}

/* ==================================================================
   Events
   ================================================================== */

function wireSetup() {
  var dz = $('#dropzone'), fi = $('#fileInput');
  dz.addEventListener('click', function () { fi.click(); });
  dz.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fi.click(); }
  });
  fi.addEventListener('change', function () { handleFiles(fi.files); fi.value = ''; });

  ['dragenter', 'dragover'].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove('over'); });
  });
  dz.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files);
  });
  /* stop the browser from navigating when a file misses the drop zone */
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  $('#datasetList').addEventListener('click', function (e) {
    var card = e.target.closest('.ds-card'); if (!card) return;
    var id = card.dataset.id;
    var ds = S.datasets.find(function (d) { return d.id === id; }); if (!ds) return;
    var act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'toggle') {
      ds.enabled = act.checked;
      Store.putDataset(ds).then(function () { recompute(); renderSetup(); });
    } else if (act.dataset.act === 'delete') {
      ask('Delete "' + ds.name + '"?',
          'Its ' + ds.rows.length + ' rows will be removed from every figure. This cannot be undone.',
          [{ label: 'Delete', value: true, kind: 'btn-danger' }, { label: 'Cancel', value: false }])
        .then(function (yes) {
          if (!yes) return;
          Store.deleteDataset(id).then(function () {
            S.datasets = S.datasets.filter(function (d) { return d.id !== id; });
            recompute(); renderSetup(); toast('Deleted ' + ds.name);
          });
        });
    }
  });

  $('#clearAllBtn').addEventListener('click', function () {
    if (!S.datasets.length) { toast('There is no data to clear.'); return; }
    ask('Clear all data?',
        'All ' + S.datasets.length + ' uploaded file(s) will be removed. Your logo and settings are kept.',
        [{ label: 'Clear everything', value: true, kind: 'btn-danger' }, { label: 'Cancel', value: false }])
      .then(function (yes) {
        if (!yes) return;
        Store.clearDatasets().then(function () {
          S.datasets = []; recompute(); renderSetup(); toast('All data cleared');
        });
      });
  });

  $('#logoBtn').addEventListener('click', function () { $('#logoInput').click(); });
  $('#logoInput').addEventListener('change', function (e) {
    if (e.target.files[0]) handleLogo(e.target.files[0]);
    e.target.value = '';
  });
  $('#logoClearBtn').addEventListener('click', function () {
    S.settings.logo = null; S.settings.palette = null;
    Store.setSetting('logo', null); Store.setSetting('palette', null);
    Theme.reset(); applyLogo(null); renderSetup();
    toast('Logo removed, default theme restored');
  });
  $('#paletteResetBtn').addEventListener('click', function () {
    var pal = Theme.reset();
    S.settings.palette = null;
    Store.setSetting('palette', null);
    renderPalette();
    toast('Theme reset to the default palette');
  });

  function bindSetting(sel, key, transform) {
    var el = $(sel);
    el.addEventListener('change', function () {
      var v = transform ? transform(el.value) : el.value;
      S.settings[key] = v;
      Store.setSetting(key, v);
      recompute(); renderSetup();
    });
  }
  bindSetting('#setTitle', 'title');
  bindSetting('#setCentre', 'centre');
  bindSetting('#setPass', 'passMark', function (v) {
    var n = parseFloat(v); return isFinite(n) && n >= 0 && n <= 100 ? n : 40;
  });
  bindSetting('#setMaxMark', 'defaultMax', function (v) {
    var n = parseFloat(v); return isFinite(n) && n > 0 ? n : 100;
  });
  bindSetting('#setGroupLabel', 'groupLabel');
  bindSetting('#setParentLabel', 'parentLabel');

  $('#slideToggles').addEventListener('change', function (e) {
    var cb = e.target.closest('[data-slide]'); if (!cb) return;
    S.settings.slides = S.settings.slides || {};
    S.settings.slides[cb.dataset.slide] = cb.checked;
    Store.setSetting('slides', S.settings.slides);
    recompute(); renderPreflight();
  });

  $('#themeBtn').addEventListener('click', toggleTheme);
  $('#startBtn').addEventListener('click', function () { enterDeck(true); });
  $('#previewBtn').addEventListener('click', function () { enterDeck(false); });
}

function toggleTheme() {
  var mode = S.settings.theme === 'dark' ? 'light' : 'dark';
  S.settings.theme = mode;
  Store.setSetting('theme', mode);
  Theme.setMode(mode);
  $('#themeBtn').innerHTML = mode === 'dark' ? '&#9790;' : '&#9728;';
  if (S.mode === 'deck') renderSlide(); else renderPalette();
}

function wireDeck() {
  /* clicks inside the slide area */
  $('#slideHost').addEventListener('click', function (e) {
    if (e.target.closest('[data-to-start]')) { toStart(); return; }
    var g = e.target.closest('[data-group]');
    if (g) { openGroup(g.dataset.group); return; }
    var s = e.target.closest('[data-student]');
    if (s) { openStudent(s.dataset.student, s.dataset.dept); return; }
  });
  $('#slideHost').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var g = e.target.closest('[data-group]'); if (g) { openGroup(g.dataset.group); return; }
    var s = e.target.closest('[data-student]'); if (s) { openStudent(s.dataset.student, s.dataset.dept); }
  });

  $('#overlayHost').addEventListener('click', function (e) {
    if (e.target.closest('[data-close]')) { if (!overlayBack()) closeOverlay(); return; }
    var pg = e.target.closest('[data-page]');
    if (pg) { listPage(parseInt(pg.dataset.page, 10)); return; }
    var lg = e.target.closest('[data-list-group]');
    if (lg) {
      var key = lg.dataset.listGroup;
      openList(key, 'every student, ranked', filtered().filter(function (r) { return r.dept === key; }));
      return;
    }
    var st = e.target.closest('[data-student]');
    if (st) { openStudent(st.dataset.student, st.dataset.dept); return; }
    var gp = e.target.closest('[data-group]');
    if (gp) { openGroup(gp.dataset.group); return; }
    if (e.target === $('#overlayHost')) closeOverlay();
  });
  $('#overlayHost').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var s = e.target.closest('[data-student]');
    if (s) openStudent(s.dataset.student, s.dataset.dept);
  });

  $('#dots').addEventListener('click', function (e) {
    var d = e.target.closest('[data-go]'); if (d) go(parseInt(d.dataset.go, 10));
  });

  $('#chips').addEventListener('click', function (e) {
    var c = e.target.closest('[data-clear]'); if (!c) return;
    var w = c.dataset.clear;
    if (w === 'range') { S.filter.min = 0; S.filter.max = 100; }
    else S.filter[w] = 'all';
    syncFilterUI(); applyFilter();
  });

  /* filter bar */
  $('#fbToggle').addEventListener('click', function () {
    var p = $('#fbPanel'); p.hidden = !p.hidden;
    if (!p.hidden) syncFilterUI();
  });
  $('#fClose').addEventListener('click', closeFilterPanel);

  /*  Click anywhere off the panel and it puts itself away, like any menu.
      Captured, so that first click only dismisses - it does not also drill
      into whatever happens to sit under the panel on the slide behind.    */
  document.addEventListener('click', function (e) {
    /*  Only real clicks. The CSV/PDF export fires a synthetic click on a
        hidden <a> to start the download - preventDefault() there kills it. */
    if (!e.isTrusted) return;
    if ($('#fbPanel').hidden) return;
    if (e.target.closest('#fbPanel, #fbToggle')) return;   /* the toggle handles itself */
    closeFilterPanel();
    e.stopPropagation();
    e.preventDefault();
  }, true);
  $('#fReset').addEventListener('click', resetFilter);
  $('#fAll').addEventListener('click', function () {
    closeFilterPanel();
    openList('All students', activeFilterText(), filtered());
  });
  $('#fCsv').addEventListener('click', exportCsv);
  $('#fPdf').addEventListener('click', exportPdf);

  ['#fDept', '#fCollege', '#fClass'].forEach(function (sel, i) {
    var key = ['dept', 'college', 'cls'][i];
    $(sel).addEventListener('change', function () { S.filter[key] = this.value; applyFilter(); });
  });
  function rangeChanged() {
    var a = parseInt($('#fMin').value, 10), b = parseInt($('#fMax').value, 10);
    S.filter.min = Math.min(a, b); S.filter.max = Math.max(a, b);
    $('#fRangeOut').textContent = S.filter.min + ' \u2013 ' + S.filter.max;
    applyFilter();
  }
  $('#fMin').addEventListener('input', rangeChanged);
  $('#fMax').addEventListener('input', rangeChanged);

  var sr = $('#searchResults');
  $('#fSearch').addEventListener('input', function () {
    var q = this.value.trim().toLowerCase();
    if (q.length < 2) { sr.hidden = true; return; }
    var hits = filtered().filter(function (r) { return r.student.toLowerCase().indexOf(q) >= 0; })
                         .slice(0, 8);
    sr.innerHTML = hits.length
      ? hits.map(function (r) {
          return '<button data-student="' + esc(r.student) + '" data-dept="' + esc(r.dept) + '">' +
            esc(r.student) + '<small>' + esc(r.dept) + ' &middot; ' + f1(r.pct) + '%</small></button>';
        }).join('')
      : '<div class="sr-none">No match in the current filter</div>';
    sr.hidden = false;
  });
  sr.addEventListener('click', function (e) {
    var b = e.target.closest('[data-student]'); if (!b) return;
    openStudent(b.dataset.student, b.dataset.dept);
    sr.hidden = true; $('#fbPanel').hidden = true; $('#fSearch').value = '';
  });

  window.addEventListener('resize', fitStage);
  document.addEventListener('fullscreenchange', fitStage);
}

var HELP = [
  ['&rarr; &nbsp; Space &nbsp; PageDown', 'Next slide'],
  ['&larr; &nbsp; PageUp', 'Previous slide'],
  ['Home', 'Back to the overview'],
  ['1 &ndash; 9', 'Open that ' + '<span data-g></span>'],
  ['&larr; &rarr; in a list', 'Previous / next page'],
  ['A', 'Every student, ranked, page by page'],
  ['Esc', 'Close a drill-down, then leave the presentation'],
  ['B', 'Blank screen with the logo'],
  ['F', 'Filters'],
  ['R', 'Reset filters'],
  ['?', 'This list']
];

function showHelp() {
  var el = $('#helpScreen');
  if (!el.hidden) { el.hidden = true; return; }
  el.innerHTML = '<div class="help-box"><h2>Presenter keys</h2><dl>' +
    HELP.map(function (h) {
      return '<div><dt>' + h[0].replace('<span data-g></span>', esc(G().toLowerCase())) +
             '</dt><dd>' + h[1].replace('<span data-g></span>', esc(G().toLowerCase())) + '</dd></div>';
    }).join('') + '</dl><p class="hint">Press <kbd>?</kbd> again to close.</p></div>';
  el.hidden = false;
}

function wireKeys() {
  document.addEventListener('keydown', function (e) {
    if (S.mode !== 'deck') return;
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
    if (typing && e.key !== 'Escape') return;
    if (!$('#modal').hidden) return;

    var blank = $('#blankScreen');
    if (!blank.hidden && e.key !== 'b' && e.key !== 'B' && e.key !== 'Escape') { blank.hidden = true; return; }

    /* While a student list is open the arrows page it, not the deck. */
    var onList = topOverlay() && topOverlay().type === 'list';

    switch (e.key) {
      case 'ArrowRight': case ' ': case 'PageDown': case 'Enter':
        if (e.key === 'Enter' && t && t.closest && t.closest('[data-student],[data-group]')) return;
        e.preventDefault();
        if (onList && e.key !== 'Enter') { listPage(1); break; }
        next(); break;
      case 'ArrowLeft': case 'PageUp':
        e.preventDefault();
        if (onList) { listPage(-1); break; }
        prev(); break;
      case 'Home':
        e.preventDefault(); home(); break;
      case 'End':
        e.preventDefault(); go(S.slides.length - 1); break;
      case 'Escape':
        e.preventDefault();
        if (!$('#helpScreen').hidden) { $('#helpScreen').hidden = true; break; }
        if (!$('#fbPanel').hidden) { closeFilterPanel(); break; }
        if (!$('#overlayHost').hidden) { if (!overlayBack()) closeOverlay(); break; }
        exitDeck(); break;
      case 'b': case 'B':
        e.preventDefault(); blank.hidden = !blank.hidden; break;
      case 'f': case 'F':
        e.preventDefault();
        $('#fbPanel').hidden = !$('#fbPanel').hidden;
        if (!$('#fbPanel').hidden) syncFilterUI();
        break;
      case 'r': case 'R':
        e.preventDefault(); resetFilter(); break;
      case 'a': case 'A':
        e.preventDefault();
        openList('All students', activeFilterText(), filtered());
        break;
      case '?': case '/':
        e.preventDefault(); showHelp(); break;
      default:
        if (/^[1-9]$/.test(e.key)) {
          e.preventDefault();
          var gs = Agg.alpha(Agg.groupBy(filtered(), 'dept', S.settings.passMark));
          var g = gs[parseInt(e.key, 10) - 1];
          if (g) openGroup(g.key);
        }
    }
  });
}

/* ==================================================================
   Boot
   ================================================================== */

function boot() {
  Promise.all([Store.listDatasets(), Store.allSettings()]).then(function (res) {
    S.datasets = res[0] || [];
    var saved = res[1] || {};
    Object.keys(DEFAULTS).forEach(function (k) {
      if (saved[k] !== undefined && saved[k] !== null) S.settings[k] = saved[k];
    });
    if (!S.settings.title) S.settings.title = DEFAULTS.title;

    document.documentElement.setAttribute('data-theme', S.settings.theme);
    Theme.applyPalette(S.settings.palette || Theme.DEFAULT_PALETTE, S.settings.theme);
    $('#themeBtn').innerHTML = S.settings.theme === 'dark' ? '&#9790;' : '&#9728;';
    if (S.settings.logo) applyLogo(S.settings.logo);

    recompute();
    renderSetup();
    syncFilterUI();
  }).catch(function (e) {
    console.error(e);
    toast('Could not open local storage: ' + e.message + ' \u2014 uploads will not persist.', 6000);
    recompute(); renderSetup();
  });

  wireSetup();
  wireDeck();
  wireKeys();
  fitStage();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

})();
