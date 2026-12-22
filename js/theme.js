/* =============================================================
   theme.js - logo colour extraction, WCAG AA guarding, CSS vars
   Exposes: window.Theme
   ============================================================= */
(function () {
'use strict';

/* Fallback palette, used until a logo is uploaded. */
var DEFAULT_PALETTE = ['#21479B', '#F5A623', '#F0632A', '#E5215A', '#0E7C86'];

/* ---------------- colour maths ---------------- */

function hex2rgb(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgb2hex(r, g, b) {
  return '#' + [r, g, b].map(function (v) {
    return Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  }).join('');
}
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  var mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2, d = mx - mn;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0));
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (!s) { var v = l * 255; return [v, v, v]; }
  var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  function f(t) {
    t = (t + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

/* WCAG 2.1 relative luminance + contrast ratio. */
function lum(rgb) {
  var a = rgb.map(function (v) {
    v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrast(hexA, hexB) {
  var a = lum(hex2rgb(hexA)) + 0.05, b = lum(hex2rgb(hexB)) + 0.05;
  return a > b ? a / b : b / a;
}

/*  Return a version of `hex` that clears `target` contrast against `bg`,
    by walking its lightness toward whichever end helps. Hue is preserved,
    so the colour still reads as the logo's colour.  */
function ensureContrast(hex, bg, target) {
  target = target || 4.5;
  if (contrast(hex, bg) >= target) return hex;
  var rgb = hex2rgb(hex), hsl = rgb2hsl(rgb[0], rgb[1], rgb[2]);
  var bgLight = lum(hex2rgb(bg)) > 0.5;
  var best = hex, bestC = contrast(hex, bg);
  for (var i = 1; i <= 100; i++) {
    var l = bgLight ? hsl[2] - i / 100 : hsl[2] + i / 100;
    if (l < 0 || l > 1) break;
    var c2 = hsl2rgb(hsl[0], hsl[1], l), h2 = rgb2hex(c2[0], c2[1], c2[2]), ct = contrast(h2, bg);
    if (ct > bestC) { bestC = ct; best = h2; }
    if (ct >= target) return h2;
  }
  return best;
}

/* ---------------- palette extraction ---------------- */

/*  Quantise the logo's pixels into 4-bits-per-channel buckets, throw away
    the background and the near-greys, then take the most common buckets
    that are far enough apart in hue to read as different colours.  */
function extract(img, want) {
  want = want || 5;
  var N = 160;
  var cv = document.createElement('canvas');
  var scale = Math.min(N / img.naturalWidth, N / img.naturalHeight, 1);
  cv.width  = Math.max(1, Math.round(img.naturalWidth  * scale));
  cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
  var ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, cv.width, cv.height);

  var data;
  try { data = ctx.getImageData(0, 0, cv.width, cv.height).data; }
  catch (e) { return DEFAULT_PALETTE.slice(); }      // tainted canvas - fall back

  var buckets = new Map();
  for (var i = 0; i < data.length; i += 4) {
    var r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 200) continue;                                  // transparent
    var hsl = rgb2hsl(r, g, b);
    if (hsl[2] > 0.93 || hsl[2] < 0.06) continue;           // paper white / pure black
    if (hsl[1] < 0.28) continue;                            // grey - carries no brand identity
    if (hsl[2] > 0.80 && hsl[1] < 0.55) continue;           // pale edge-blend from anti-aliasing
    var key = (r >> 4) + ',' + (g >> 4) + ',' + (b >> 4);
    var e = buckets.get(key);
    if (e) { e.n++; e.r += r; e.g += g; e.b += b; }
    else buckets.set(key, { n: 1, r: r, g: g, b: b });
  }

  var list = Array.from(buckets.values())
    .map(function (e) { return { n: e.n, hex: rgb2hex(e.r / e.n, e.g / e.n, e.b / e.n) }; })
    .sort(function (x, y) { return y.n - x.n; });

  if (!list.length) return DEFAULT_PALETTE.slice();

  var totalKept = list.reduce(function (s2, c) { return s2 + c.n; }, 0);
  var picked = [];
  list.forEach(function (c) {
    if (picked.length >= want) return;
    if (c.n / totalKept < 0.005) return;                    // noise, not a brand colour
    var hsl = rgb2hsl.apply(null, hex2rgb(c.hex));
    /*  Hue alone decides. A logo almost never carries two distinct brand
        colours within 30 degrees of each other, whereas it always carries
        lighter and darker blends of the same one along every edge.  */
    var clash = picked.some(function (p) {
      var ph = rgb2hsl.apply(null, hex2rgb(p));
      var dh = Math.abs(ph[0] - hsl[0]);
      return Math.min(dh, 360 - dh) < 30;
    });
    if (!clash) picked.push(c.hex);
  });

  /* Lead with the darkest pick: it is almost always the wordmark colour,
     and it is the one that has to work as text. */
  picked.sort(function (a, b) { return lum(hex2rgb(a)) - lum(hex2rgb(b)); });
  while (picked.length < 3) picked.push(DEFAULT_PALETTE[picked.length]);
  return picked;
}

/* ---------------- applying a theme ---------------- */

/* `amount` of `a` over `b`, as a plain hex value. */
function mix(a, b, amount) {
  var x = hex2rgb(a), y = hex2rgb(b);
  return rgb2hex(x[0] * amount + y[0] * (1 - amount),
                 x[1] * amount + y[1] * (1 - amount),
                 x[2] * amount + y[2] * (1 - amount));
}

var current = { palette: DEFAULT_PALETTE.slice(), notes: [], mode: 'light' };

function applyPalette(palette, mode) {
  palette = (palette && palette.length ? palette : DEFAULT_PALETTE).slice(0, 5);
  mode = mode || current.mode;
  var bg = mode === 'dark' ? '#10151F' : '#FFFFFF';
  var root = document.documentElement;
  var notes = [];

  /* Series colours keep the logo's hues (they sit on large filled shapes,
     which only need 3:1), while text colours are pushed to 4.5:1. */
  palette.forEach(function (hex, i) {
    var series = ensureContrast(hex, bg, 3);
    var text   = ensureContrast(hex, bg, 4.5);
    root.style.setProperty('--brand-' + (i + 1), series);
    root.style.setProperty('--brand-' + (i + 1) + '-text', text);
    if (text.toLowerCase() !== hex.toLowerCase()) {
      notes.push({ from: hex, to: text, ratio: contrast(text, bg) });
    }
  });
  for (var i = palette.length; i < 5; i++) {
    root.style.setProperty('--brand-' + (i + 1), DEFAULT_PALETTE[i]);
    root.style.setProperty('--brand-' + (i + 1) + '-text', ensureContrast(DEFAULT_PALETTE[i], bg, 4.5));
  }

  root.style.setProperty('--accent', root.style.getPropertyValue('--brand-1'));
  root.style.setProperty('--accent-text', root.style.getPropertyValue('--brand-1-text'));

  /*  The "leader" highlight - winning bar, crown, podium gold - must never
      land on a red hue, or first place reads as a warning. Prefer a warm
      gold/amber/orange from the logo; fall back to a neutral gold.  */
  var lead = null;
  palette.forEach(function (hex) {
    if (lead) return;
    var h = rgb2hsl.apply(null, hex2rgb(hex));
    if (h[0] >= 15 && h[0] <= 80 && h[1] > 0.3) lead = hex;
  });
  lead = lead || '#D4A017';
  root.style.setProperty('--lead', ensureContrast(lead, bg, 3));
  root.style.setProperty('--lead-text', ensureContrast(lead, bg, 4.5));

  /*  Blends of the accent, as concrete values. CSS color-mix() would be
      tidier, but html2canvas cannot parse it and the PDF export would fail
      on any slide carrying a filter chip.  */
  var acc = root.style.getPropertyValue('--brand-1') || palette[0];
  var line = mode === 'dark' ? '#2E3A4F' : '#DFE4EE';
  var surf = mode === 'dark' ? '#19202E' : '#FFFFFF';
  root.style.setProperty('--accent-soft', mix(acc, surf, 0.12));
  root.style.setProperty('--accent-line', mix(acc, line, 0.36));
  root.style.setProperty('--accent-wash', mix(acc, surf, 0.10));
  var ar = hex2rgb(acc);
  root.style.setProperty('--accent-glow', 'rgba(' + ar[0] + ',' + ar[1] + ',' + ar[2] + ',.36)');

  current.palette = palette;
  current.notes = notes;
  current.mode = mode;
  return notes;
}

function setMode(mode) {
  document.documentElement.setAttribute('data-theme', mode);
  applyPalette(current.palette, mode);
}

function reset() { applyPalette(DEFAULT_PALETTE.slice(), current.mode); return DEFAULT_PALETTE.slice(); }

/*  Crop the uniform margin off a logo.

    Logos usually arrive as a square JPEG or PNG with the mark floating in a
    large field of white. Dropped into a 62px header slot that leaves the
    wordmark unreadably small, so find the real bounding box of the artwork
    and cut away everything around it.  */
function trim(dataUrl) {
  return new Promise(function (res) {
    var img = new Image();
    img.onerror = function () { res(dataUrl); };
    img.onload = function () {
      try {
        var W = img.naturalWidth, H = img.naturalHeight;
        if (!W || !H) return res(dataUrl);
        var cap = 1400, sc = Math.min(1, cap / Math.max(W, H));
        var cw = Math.round(W * sc), ch = Math.round(H * sc);
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, cw, ch);
        var d = ctx.getImageData(0, 0, cw, ch).data;

        /* The background is whatever fills the corners. */
        function px(x, y) { var i = (y * cw + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; }
        var corners = [px(0, 0), px(cw - 1, 0), px(0, ch - 1), px(cw - 1, ch - 1)];
        var bg = corners[0];
        var transparent = corners.every(function (c) { return c[3] < 16; });
        var uniform = corners.every(function (c) {
          return c[3] < 16 || (Math.abs(c[0] - bg[0]) < 10 && Math.abs(c[1] - bg[1]) < 10 &&
                               Math.abs(c[2] - bg[2]) < 10);
        });
        if (!transparent && !uniform) return res(dataUrl);   // no margin to cut

        var TOL = 18;
        function isBg(x, y) {
          var c = px(x, y);
          if (c[3] < 16) return true;
          if (transparent) return false;
          return Math.abs(c[0] - bg[0]) <= TOL && Math.abs(c[1] - bg[1]) <= TOL &&
                 Math.abs(c[2] - bg[2]) <= TOL;
        }
        var minX = cw, minY = ch, maxX = -1, maxY = -1;
        for (var y = 0; y < ch; y++) {
          for (var x = 0; x < cw; x++) {
            if (!isBg(x, y)) {
              if (x < minX) minX = x; if (x > maxX) maxX = x;
              if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX < 0 || maxY < 0) return res(dataUrl);        // nothing but background
        var bw = maxX - minX + 1, bh = maxY - minY + 1;
        if (bw >= cw * 0.97 && bh >= ch * 0.97) return res(dataUrl);  // already tight

        var pad = Math.round(Math.max(bw, bh) * 0.03);
        minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
        bw = Math.min(cw - minX, bw + pad * 2); bh = Math.min(ch - minY, bh + pad * 2);

        var out = document.createElement('canvas');
        out.width = bw; out.height = bh;
        out.getContext('2d').drawImage(cv, minX, minY, bw, bh, 0, 0, bw, bh);
        res(out.toDataURL('image/png'));
      } catch (e) { res(dataUrl); }
    };
    img.src = dataUrl;
  });
}

/*  Load a data URL into an <img> and read its palette.  */
function fromDataUrl(url, want) {
  return new Promise(function (res, rej) {
    var img = new Image();
    img.onload = function () {
      try { res(extract(img, want)); } catch (e) { res(DEFAULT_PALETTE.slice()); }
    };
    img.onerror = function () { rej(new Error('That file could not be read as an image.')); };
    img.src = url;
  });
}

window.Theme = {
  DEFAULT_PALETTE: DEFAULT_PALETTE,
  extract: extract, fromDataUrl: fromDataUrl, trim: trim,
  applyPalette: applyPalette, setMode: setMode, reset: reset,
  contrast: contrast, ensureContrast: ensureContrast,
  hex2rgb: hex2rgb, rgb2hex: rgb2hex, rgb2hsl: rgb2hsl, lum: lum,
  get current() { return current; }
};

})();
