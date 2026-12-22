/* =============================================================
   charts.js - Chart.js wrappers.
   Every chart labels its values directly on the marks: there are
   no legends anywhere, because legends fail at projector distance
   and for colour-blind viewers.
   Exposes: window.Charts
   ============================================================= */
(function () {
'use strict';

var registry = new Map();

function cssVar(name, fallback) {
  var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}
function reducedMotion() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
function dur(ms) { return reducedMotion() ? 0 : (ms === undefined ? 450 : ms); }

/* ---- plugin: print each value on its own bar ---- */
var valueLabels = {
  id: 'valueLabels',
  afterDatasetsDraw: function (chart, args, opts) {
    var o = opts || {};
    var ctx = chart.ctx;
    ctx.save();
    ctx.font = '700 ' + (o.size || 20) + 'px ' + cssVar('--font-stack', 'system-ui, sans-serif');
    ctx.fillStyle = o.color || cssVar('--ink', '#13203B');
    chart.data.datasets.forEach(function (ds, di) {
      var meta = chart.getDatasetMeta(di);
      if (meta.hidden) return;
      meta.data.forEach(function (el, i) {
        var raw = ds.data[i];
        if (raw === null || raw === undefined) return;
        var text = o.format ? o.format(raw, i) : String(raw);
        if (!text) return;
        var horiz = chart.options.indexAxis === 'y';
        ctx.textAlign = horiz ? 'left' : 'center';
        ctx.textBaseline = horiz ? 'middle' : 'bottom';
        var x = horiz ? el.x + 12 : el.x;
        var y = horiz ? el.y : el.y - 10;
        ctx.fillText(text, x, y);
      });
    });
    ctx.restore();
  }
};

/* One decimal everywhere, so a column never mixes "60%" with "60.0%". */
function pc(v) { return (Math.round(v * 10) / 10).toFixed(1) + '%'; }

function base(extra) {
  var ink = cssVar('--ink', '#13203B'), soft = cssVar('--ink-soft', '#5A6782'),
      line = cssVar('--line', '#DFE4EE');
  /*  Chart.js reads all of this from `options`; anything left at the top of
      the config is silently ignored, which is how a stray legend gets in.  */
  var cfg = {
    options: {
      responsive: false,                 // mount() sizes the canvas; see there
      maintainAspectRatio: false,
      animation: { duration: dur(600), easing: 'easeOutQuart' },
      layout: { padding: { top: 28, right: 24, bottom: 4, left: 4 } },
      plugins: {
        legend: { display: false },        // direct labels instead, always
        tooltip: { enabled: false }        // nothing lives only in a tooltip
      },
      scales: {
        x: {
          grid: { display: false, drawBorder: false },
          ticks: { color: ink, font: { size: 20, weight: '600' } }
        },
        y: {
          grid: { color: line, drawBorder: false },
          ticks: { color: soft, font: { size: 18 } }
        }
      }
    }
  };
  return deepMerge(cfg, extra || {});
}

function deepMerge(a, b) {
  Object.keys(b).forEach(function (k) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) {
      a[k] = deepMerge(a[k] || {}, b[k]);
    } else a[k] = b[k];
  });
  return a;
}

/*  Size the canvas ourselves.

    The stage is drawn at a fixed 1920x1080 and then scaled with a CSS
    transform. Chart.js measures its container with getBoundingClientRect(),
    which reports the *scaled* size, so on a screen larger than 1080p it makes
    the canvas bigger than its box, that widens the grid track, and the next
    measurement is bigger again. offsetWidth/offsetHeight are layout pixels and
    ignore the transform, so they are the honest numbers.  */
/*  Turn a bar click into a call with whatever `map` makes of its index.
    Uses 'index' mode so the whole column is a target, not just the bar. */
function pick(handler, map) {
  if (!handler) return undefined;
  return function (evt, els, chart) {
    var hit = chart.getElementsAtEventForMode(evt, 'index', { intersect: false }, true);
    if (!hit || !hit.length) return;
    var what = map(hit[0].index);
    /*  The handler usually opens a drill-down, which destroys this chart.
        Chart.js is still walking its plugins for this event, so run after it. */
    setTimeout(function () { handler(what); }, 0);
  };
}
function hoverCursor(handler) {
  if (!handler) return undefined;
  return function (evt, els, chart) {
    chart.canvas.style.cursor = els && els.length ? 'pointer' : 'default';
  };
}

function mount(canvas, config) {
  if (!canvas) return null;
  var prev = registry.get(canvas);
  if (prev) { prev.destroy(); registry.delete(canvas); }

  var box = canvas.parentNode;
  var w = box ? box.offsetWidth : canvas.offsetWidth;
  var h = box ? box.offsetHeight : canvas.offsetHeight;

  config.options = config.options || {};
  config.options.responsive = false;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';

  var c = new Chart(canvas.getContext('2d'), config);
  if (w > 0 && h > 0) c.resize(w, h);   // lays out in CSS px, sharp on any display
  registry.set(canvas, c);
  return c;
}

function destroyAll() {
  registry.forEach(function (c) { c.destroy(); });
  registry.clear();
}

/* ---------------- the charts ---------------- */

/* Score distribution. The failing band is the only red bar on the slide. */
/* `onBand` receives the band object that was clicked. */
function distribution(canvas, dist, passMark, onBand) {
  var pass = cssVar('--brand-1', '#21479B'), bad = cssVar('--bad', '#D1194F');
  var total = dist.reduce(function (s, d) { return s + d.count; }, 0) || 1;
  return mount(canvas, base({
    type: 'bar',
    data: {
      labels: dist.map(function (d) { return d.label; }),
      datasets: [{
        data: dist.map(function (d) { return d.count; }),
        backgroundColor: dist.map(function (d) { return d.lo < passMark ? bad : pass; }),
        borderRadius: 8, borderSkipped: false, maxBarThickness: 160
      }]
    },
    options: {
      onClick: pick(onBand, function (i) { return dist[i]; }),
      onHover: hoverCursor(onBand),
      plugins: {
        valueLabels: {
          size: 26,
          format: function (v) { return v ? v + '  (' + pc(v / total * 100) + ')' : ''; }
        }
      },
      scales: { y: { beginAtZero: true, ticks: { precision: 0, font: { size: 18 } } } }
    },
    plugins: [valueLabels]
  }));
}

/* Compact version of the same for a single group's detail panel. */
function miniDistribution(canvas, dist, passMark, onBand) {
  var pass = cssVar('--brand-1', '#21479B'), bad = cssVar('--bad', '#D1194F');
  return mount(canvas, base({
    type: 'bar',
    data: {
      labels: dist.map(function (d) { return d.label; }),
      datasets: [{
        data: dist.map(function (d) { return d.count; }),
        backgroundColor: dist.map(function (d) { return d.lo < passMark ? bad : pass; }),
        borderRadius: 6, borderSkipped: false, maxBarThickness: 70
      }]
    },
    options: {
      onClick: pick(onBand, function (i) { return dist[i]; }),
      onHover: hoverCursor(onBand),
      layout: { padding: { top: 22 } },
      plugins: { valueLabels: { size: 18, format: function (v) { return v || ''; } } },
      scales: {
        x: { ticks: { font: { size: 16, weight: '600' } } },
        y: { beginAtZero: true, ticks: { precision: 0, font: { size: 15 } } }
      }
    },
    plugins: [valueLabels]
  }));
}

/* Horizontal bars for classes, sorted, failing classes tinted red. */
function classBars(canvas, groups, passMark, onPick) {
  var ok = cssVar('--brand-1', '#21479B'), bad = cssVar('--bad', '#D1194F');
  return mount(canvas, base({
    type: 'bar',
    data: {
      labels: groups.map(function (g) { return g.key; }),
      datasets: [{
        data: groups.map(function (g) { return g.avg; }),
        backgroundColor: groups.map(function (g) { return g.avg < passMark ? bad : ok; }),
        borderRadius: 7, borderSkipped: false, maxBarThickness: 46
      }]
    },
    options: {
      indexAxis: 'y',
      onClick: pick(onPick, function (i) { return i; }),
      onHover: hoverCursor(onPick),
      layout: { padding: { right: 180 } },
      plugins: {
        valueLabels: {
          size: 22,
          format: function (v, i) { return pc(v) + '   pass ' + pc(groups[i].passPct); }
        }
      },
      scales: {
        x: { display: false, min: 0, max: 100, grid: { display: false } },
        y: { grid: { display: false }, ticks: { color: cssVar('--ink', '#13203B'),
             font: { size: 21, weight: '600' } } }
      }
    },
    plugins: [valueLabels]
  }));
}

/* Topic averages, weakest first. */
function topics(canvas, list, passMark) {
  var ok = cssVar('--brand-1', '#21479B'), warn = cssVar('--lead', '#D4A017'),
      bad = cssVar('--bad', '#D1194F');
  return mount(canvas, base({
    type: 'bar',
    data: {
      labels: list.map(function (t) { return t.label; }),
      datasets: [{
        data: list.map(function (t) { return t.avg; }),
        backgroundColor: list.map(function (t) {
          return t.avg < passMark ? bad : (t.avg < passMark + 20 ? warn : ok);
        }),
        borderRadius: 7, borderSkipped: false, maxBarThickness: 62
      }]
    },
    options: {
      indexAxis: 'y',
      layout: { padding: { right: 130 } },
      plugins: { valueLabels: { size: 26, format: pc } },
      scales: {
        x: { display: false, min: 0, max: 100, grid: { display: false } },
        y: { grid: { display: false }, ticks: { color: cssVar('--ink', '#13203B'),
             font: { size: 24, weight: '600' } } }
      }
    },
    plugins: [valueLabels]
  }));
}

/* Small group-average bars for the overview slide. */
function groupAvg(canvas, groups, onPick) {
  var ok = cssVar('--brand-1', '#21479B'), lead = cssVar('--lead', '#D4A017');
  return mount(canvas, base({
    type: 'bar',
    data: {
      labels: groups.map(function (g) { return g.key; }),
      datasets: [{
        data: groups.map(function (g) { return g.avg; }),
        backgroundColor: groups.map(function (g, i) { return i === 0 ? lead : ok; }),
        borderRadius: 6, borderSkipped: false, maxBarThickness: 34
      }]
    },
    options: {
      indexAxis: 'y',
      onClick: pick(onPick, function (i) { return i; }),
      onHover: hoverCursor(onPick),
      layout: { padding: { right: 90 } },
      plugins: { valueLabels: { size: 20, format: pc } },
      scales: {
        x: { display: false, min: 0, max: 100, grid: { display: false } },
        y: { grid: { display: false }, ticks: { color: cssVar('--ink', '#13203B'),
             font: { size: 19, weight: '600' } } }
      }
    },
    plugins: [valueLabels]
  }));
}

window.Charts = {
  distribution: distribution, miniDistribution: miniDistribution,
  classBars: classBars, topics: topics, groupAvg: groupAvg,
  destroyAll: destroyAll, cssVar: cssVar, reducedMotion: reducedMotion, dur: dur
};

})();
