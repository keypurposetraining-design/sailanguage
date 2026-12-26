/* =============================================================
   data.js - storage, sheet parsing, validation, aggregation
   Exposes: window.Store, window.Sheet, window.Agg
   ============================================================= */
(function () {
'use strict';

/* ---------------------------------------------------------------
   1. IndexedDB
   Two stores: `datasets` (one record per uploaded file) and
   `settings` (a flat key/value bag: title, pass mark, logo, ...).
   --------------------------------------------------------------- */
var DB_NAME = 'assessment-dashboard', DB_VER = 1, db = null;

/*  If IndexedDB is unavailable - a locked-down browser, private browsing, an
    old file:// policy - everything still works for the length of the session;
    only persistence across a refresh is lost. `Store.degraded` says so, and the
    setup screen reports it rather than failing silently.  */
var mem = { datasets: new Map(), settings: new Map() };
var degraded = false;

function open() {
  if (db) return Promise.resolve(db);
  if (degraded) return Promise.reject(new Error('no-indexeddb'));
  return new Promise(function (res, rej) {
    var rq;
    try { rq = indexedDB.open(DB_NAME, DB_VER); }
    catch (e) { degraded = true; return rej(e); }
    rq.onupgradeneeded = function (e) {
      var d = e.target.result;
      if (!d.objectStoreNames.contains('datasets')) d.createObjectStore('datasets', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'key' });
    };
    rq.onsuccess = function () { db = rq.result; res(db); };
    rq.onerror = function () { degraded = true; rej(rq.error); };
    rq.onblocked = function () { degraded = true; rej(new Error('blocked')); };
  });
}

/*  Mirror of the IndexedDB operations against the in-memory maps. */
function memOp(store, fn) {
  var m = mem[store];
  var shim = {
    getAll: function () { return { result: Array.from(m.values()) }; },
    get: function (k) { return { result: m.get(k) }; },
    put: function (v) { m.set(store === 'datasets' ? v.id : v.key, v); return { result: v }; },
    delete: function (k) { m.delete(k); return { result: undefined }; },
    clear: function () { m.clear(); return { result: undefined }; }
  };
  var out = fn(shim);
  return Promise.resolve(out && out.result !== undefined ? out.result : out);
}

function tx(store, mode, fn) {
  return open().then(function (d) {
    return new Promise(function (res, rej) {
      var t = d.transaction(store, mode), s = t.objectStore(store), out;
      out = fn(s);
      t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); };
      t.onerror = function () { rej(t.error); };
    });
  }).catch(function () { degraded = true; return memOp(store, fn); });
}

var Store = {
  get degraded() { return degraded; },
  listDatasets: function () {
    return tx('datasets', 'readonly', function (s) { return s.getAll(); })
      .then(function (a) { return (a || []).sort(function (x, y) { return x.addedAt - y.addedAt; }); });
  },
  putDataset:    function (ds) { return tx('datasets', 'readwrite', function (s) { return s.put(ds); }); },
  deleteDataset: function (id) { return tx('datasets', 'readwrite', function (s) { return s.delete(id); }); },
  clearDatasets: function ()   { return tx('datasets', 'readwrite', function (s) { return s.clear(); }); },
  getSetting:    function (k)  {
    return tx('settings', 'readonly', function (s) { return s.get(k); })
      .then(function (r) { return r ? r.value : undefined; });
  },
  setSetting:    function (k, v) { return tx('settings', 'readwrite', function (s) { return s.put({ key: k, value: v }); }); },
  allSettings:   function () {
    return tx('settings', 'readonly', function (s) { return s.getAll(); })
      .then(function (a) { var o = {}; (a || []).forEach(function (r) { o[r.key] = r.value; }); return o; });
  }
};

/* ---------------------------------------------------------------
   2. Sheet parsing + validation
   --------------------------------------------------------------- */

/* "  Student   Name " -> "student name" */
function norm(h) { return String(h == null ? '' : h).replace(/\s+/g, ' ').trim().toLowerCase(); }

var ALIASES = {
  dept:    ['department', 'dept', 'course', 'course name', 'programme', 'program', 'subject', 'stream'],
  college: ['college name', 'college', 'centre', 'center', 'branch', 'institute', 'institution', 'campus'],
  student: ['student name', 'student', 'name', 'candidate name', 'candidate', 'learner', 'learner name'],
  mark:    ['mark', 'marks', 'score', 'obtained', 'obtained marks', 'marks obtained', 'total', 'total marks obtained'],
  max:     ['max mark', 'max marks', 'maximum mark', 'maximum marks', 'out of', 'max', 'total marks', 'full marks'],
  cls:     ['class', 'section', 'sec', 'sect', 'class / section', 'class/section', 'class section',
            'section / class', 'batch', 'batch name', 'class name', 'section name', 'group',
            'division', 'div']
};

/*  Course names come in as whoever typed the register wrote them:
    "DEPARTMENT OF TAMIL", "COMMERCE SECTION B". The words "department" and
    "section" carry no information once the column is already the course,
    so they are dropped for display. "COMMERCE SECTION B" stays distinct
    from "COMMERCE SECTION A" - only the noise word goes.                 */
function cleanGroup(name) {
  var s = String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
  if (!s) return s;
  var out = s
    .replace(/^\s*(?:department|departments|dept|deptt|dpt)\.?\s+of\s+/i, '')
    .replace(/\b(?:departments?|deptt?|sections?|sect|sec)\.?\b/gi, ' ')
    .replace(/\s*([(\[])\s*/g, ' $1')
    .replace(/\s+([)\]])/g, '$1')
    .replace(/\s*[-\u2013,]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  /*  Never clean a name away to nothing, or down to a bare letter: a course
      genuinely called "Section A" must stay recognisable.                  */
  if (out.replace(/[^a-z0-9]/gi, '').length < 2) return s;
  return out;
}

/*  Merge spellings that differ only in case or spacing, keeping whichever
    spelling appears most often as the one shown.  */
function canonicalise(values) {
  var seen = new Map();
  values.forEach(function (v) {
    var k = norm(v); if (!k) return;
    var e = seen.get(k);
    if (!e) { e = new Map(); seen.set(k, e); }
    e.set(v, (e.get(v) || 0) + 1);
  });
  var out = new Map();
  seen.forEach(function (counts, k) {
    var best = null, n = -1;
    counts.forEach(function (c, v) { if (c > n || (c === n && v < best)) { best = v; n = c; } });
    out.set(k, best);
  });
  return function (v) { return out.get(norm(v)) || v; };
}

/* A topic header may state its own maximum: "Grammar (20)". */
function parseTopicHeader(raw) {
  var m = String(raw).match(/^(.*?)\s*[\(\[]\s*(\d+(?:\.\d+)?)\s*[\)\]]\s*$/);
  return m ? { label: m[1].trim(), max: parseFloat(m[2]) } : { label: String(raw).trim(), max: null };
}

/*  Headers that hold admin data, not a score. Google Forms puts a numeric
    date serial in "Timestamp", which otherwise reads as a question worth
    46,000 marks that every student answered perfectly.                   */
var NOT_TOPIC = [
  'timestamp', 'time stamp', 'date', 'time', 'submitted at', 'submission time', 'submitted on',
  'email', 'email address', 'e-mail', 'mail', 'mail id', 'username', 'user name',
  'phone', 'phone number', 'mobile', 'mobile number', 'contact', 'contact number', 'whatsapp',
  'whatsapp number', 'roll no', 'roll number', 'register no', 'register number', 'reg no',
  'admission no', 'id', 'student id', 'sno', 's no', 's.no', 'sl no', 'sl. no', 'serial no',
  'age', 'year', 'semester', 'sem', 'gender', 'dob', 'date of birth', 'address', 'city',
  'district', 'state', 'pincode', 'pin code', 'score', 'percentage', 'percent', '%',
  'grade', 'result', 'status', 'rank', 'remarks', 'remark'
];
var NOT_TOPIC_RE = /time\s*stamp|e-?mail|phone|mobile|whatsapp|\bdates?\b|\btimes?\b|roll\s*n|register|\bid\b|aadh?ar/i;
function isAdminColumn(h) {
  return NOT_TOPIC.indexOf(norm(h)) !== -1 || NOT_TOPIC_RE.test(String(h));
}

function isNum(v) {
  if (v === null || v === undefined || v === '') return false;
  if (typeof v === 'number') return isFinite(v);
  return /^-?\d+(\.\d+)?$/.test(String(v).trim());
}
function num(v) { return typeof v === 'number' ? v : parseFloat(String(v).trim()); }

/* Round half-up to 1 decimal, avoiding float drift (74.25 -> 74.3). */
function pct1(x) { return Math.round((x + Number.EPSILON) * 10) / 10; }

/*  Map the sheet's headers onto our known fields.
    Returns { map, topics, unknown }  */
/* Which mapped field, if any, a header was used for. */
function roleFor(map, header) {
  var hit = null;
  Object.keys(map).forEach(function (f) { if (map[f] === header) hit = f; });
  return hit;
}

function mapHeaders(headers) {
  var map = {}, taken = {}, topics = [];
  Object.keys(ALIASES).forEach(function (field) {
    for (var i = 0; i < headers.length; i++) {
      var h = headers[i];
      if (taken[h]) continue;
      if (ALIASES[field].indexOf(norm(h)) !== -1) { map[field] = h; taken[h] = 1; return; }
    }
  });
  headers.forEach(function (h) { if (!taken[h] && norm(h)) topics.push(h); });
  return { map: map, topicCandidates: topics };
}

/*  Parse an ArrayBuffer (xlsx/xls/csv) into rows + issues.  */
function parse(buf, fileName) {
  var wb = XLSX.read(buf, { type: 'array', cellDates: true });
  var sheetName = wb.SheetNames[0];
  var ws = wb.Sheets[sheetName];
  var raw = XLSX.utils.sheet_to_json(ws, { defval: null, raw: true });

  if (!raw.length) {
    return { rows: [], issues: [{ row: '-', reason: 'The first sheet is empty.' }], topics: [], sheetName: sheetName };
  }

  var headers = Object.keys(raw[0]);
  var hm = mapHeaders(headers);
  var map = hm.map;

  var missing = ['dept', 'college', 'student', 'mark'].filter(function (f) { return !map[f]; });
  if (missing.length) {
    var pretty = { dept: 'Department', college: 'College Name', student: 'Student Name', mark: 'Mark' };
    return {
      rows: [], topics: [], sheetName: sheetName,
      columns: headers.map(function (h) {
        return { header: h, role: map[h] ? 'ignored' : roleFor(map, h) || 'ignored' };
      }),
      issues: [{ row: 'header', reason: 'Missing required column(s): ' +
        missing.map(function (f) { return pretty[f]; }).join(', ') +
        '. Found: ' + headers.join(', ') }]
    };
  }

  /* A candidate column counts as a topic when most of its values are numeric. */
  var topics = [];
  hm.topicCandidates.forEach(function (h) {
    if (isAdminColumn(h)) return;
    var seen = 0, ok = 0;
    for (var i = 0; i < raw.length; i++) {
      var v = raw[i][h];
      if (v === null || v === undefined || v === '') continue;
      seen++; if (isNum(v)) ok++;
    }
    if (seen >= Math.max(3, raw.length * 0.3) && ok / seen >= 0.8) {
      var t = parseTopicHeader(h);
      topics.push({ key: h, label: t.label, max: t.max });
    }
  });

  var rows = [], issues = [];

  raw.forEach(function (r, i) {
    var sheetRow = i + 2;                       // +1 for 0-index, +1 for the header row
    function reject(reason) { issues.push({ row: sheetRow, reason: reason, raw: summarise(r) }); }

    var dept    = str(r[map.dept]);
    var college = str(r[map.college]);
    var student = str(r[map.student]);

    if (!dept)    return reject('Department is blank');
    if (!college) return reject('College Name is blank');
    if (!student) return reject('Student Name is blank');

    var mv = r[map.mark];
    if (mv === null || mv === undefined || String(mv).trim() === '') return reject('Mark is blank');
    if (!isNum(mv)) return reject('Mark is not a number ("' + mv + '")');
    var mark = num(mv);

    /*  A max stated in the sheet always wins. Where the sheet is silent the
        row is marked so the "marks are out of" setting can be applied later
        without re-reading the file.                                        */
    var max = 100, maxGiven = false;
    if (map.max) {
      var xv = r[map.max];
      if (xv !== null && xv !== undefined && String(xv).trim() !== '') {
        if (!isNum(xv)) return reject('Max Mark is not a number ("' + xv + '")');
        max = num(xv); maxGiven = true;
      }
    }
    if (max <= 0)   return reject('Max Mark must be greater than 0 (got ' + max + ')');
    if (mark < 0)   return reject('Mark is negative (' + mark + ')');
    if (maxGiven && mark > max) return reject('Mark ' + mark + ' is greater than Max Mark ' + max);

    var row = {
      dept: dept, college: college, student: student,
      cls: map.cls ? (str(r[map.cls]) || null) : null,
      mark: mark, max: max, maxGiven: maxGiven, pct: pct1(mark / max * 100),
      topics: null
    };

    if (topics.length) {
      row.topics = {};
      topics.forEach(function (t) {
        var v = r[t.key];
        row.topics[t.key] = isNum(v) ? num(v) : null;
      });
    }
    rows.push(row);
  });

  /* Infer a maximum for any topic whose header did not state one. */
  topics.forEach(function (t) {
    if (t.max) return;
    var hi = 0;
    rows.forEach(function (r) { var v = r.topics && r.topics[t.key]; if (v != null && v > hi) hi = v; });
    var steps = [1, 2, 5, 10, 20, 25, 50, 100];
    t.max = steps.find(function (s) { return s >= hi; }) || Math.ceil(hi);
    t.inferred = true;
  });
  /*  No question is out of more than 200. A column that looks like one is a
      date serial, an ID or a phone number that slipped through.          */
  topics = topics.filter(function (t) { return t.max > 0 && t.max <= 200; });

  /*  What every column in the sheet was taken to mean. Without this a header
      the app does not recognise - a class column named something unexpected,
      say - is dropped silently and there is no way to tell from the outside. */
  var byTopic = {};
  topics.forEach(function (t) { byTopic[t.key] = t; });
  var columns = headers.map(function (h) {
    var role = roleFor(map, h);
    if (role) return { header: h, role: role };
    if (byTopic[h]) return { header: h, role: 'topic', max: byTopic[h].max };
    return { header: h, role: 'ignored' };
  });

  return { rows: rows, issues: issues, topics: topics, sheetName: sheetName, columns: columns };

  function str(v) {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
    return String(v).replace(/\s+/g, ' ').trim();
  }
  function summarise(r) {
    return headers.slice(0, 4).map(function (h) { return h + '=' + (r[h] === null ? '' : r[h]); }).join(' | ');
  }
}

var Sheet = { parse: parse, norm: norm, pct1: pct1, cleanGroup: cleanGroup, canonicalise: canonicalise };

/* ---------------------------------------------------------------
   3. Aggregation
   Every figure management sees is computed here, from the
   already-filtered row set, so filters and slides can never
   disagree with each other.
   --------------------------------------------------------------- */

function mean(a) { return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : 0; }

function filterRows(rows, f) {
  return rows.filter(function (r) {
    if (f.dept    && f.dept    !== 'all' && r.dept    !== f.dept)    return false;
    if (f.college && f.college !== 'all' && r.college !== f.college) return false;
    if (f.cls     && f.cls     !== 'all' && r.cls     !== f.cls)     return false;
    if (r.pct < f.min || r.pct > f.max) return false;
    return true;
  });
}

function kpis(rows, passMark) {
  if (!rows.length) {
    return { n: 0, avg: 0, passPct: 0, passCount: 0, failCount: 0, top: null, low: null };
  }
  var pcts = rows.map(function (r) { return r.pct; });
  var passed = rows.filter(function (r) { return r.pct >= passMark; });
  var sorted = rows.slice().sort(function (a, b) { return b.pct - a.pct || a.student.localeCompare(b.student); });
  return {
    n: rows.length,
    avg: pct1(mean(pcts)),
    passPct: pct1(passed.length / rows.length * 100),
    passCount: passed.length,
    failCount: rows.length - passed.length,
    top: sorted[0],
    low: sorted[sorted.length - 1]
  };
}

/* Group by any row key, each group carrying its own KPIs. */
function groupBy(rows, key, passMark) {
  var m = new Map();
  rows.forEach(function (r) {
    var k = r[key]; if (k == null) return;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  });
  var out = [];
  m.forEach(function (list, k) {
    var s = kpis(list, passMark);
    out.push({ key: k, rows: list, n: s.n, avg: s.avg, passPct: s.passPct, top: s.top, low: s.low });
  });
  return out.sort(function (a, b) { return b.avg - a.avg || a.key.localeCompare(b.key); });
}

/*  A copy of a grouped list in A-Z order. groupBy always ranks by average,
    because the ranking (and the crown) is computed from it; the slides that
    list every course A-Z re-order this copy and keep each group's rank.  */
function alpha(groups) {
  return groups.map(function (g, i) {
    return Object.assign({}, g, { rank: i + 1 });
  }).sort(function (a, b) {
    return String(a.key).localeCompare(String(b.key), undefined, { numeric: true, sensitivity: 'base' });
  });
}

/*  Promotion and grade tiers. The pass mark is the promotion line, so the
    tiers are built downwards from it and never overlap it.               */
function tiers(rows, passMark) {
  var names = { 75: 'Distinction', 60: 'First class', 50: 'Second class' };
  var edges = [75, 60, 50].filter(function (e) { return e > passMark; });
  edges.push(passMark);

  var out = [], prev = 100.001;
  edges.forEach(function (lo) {
    var list = rows.filter(function (r) { return r.pct >= lo && r.pct < prev; });
    out.push({
      label: lo === passMark ? 'Pass' : names[lo],
      lo: lo, hi: prev > 100 ? 100 : pct1(prev - 0.1), promoted: true,
      count: list.length, rows: list,
      pct: rows.length ? pct1(list.length / rows.length * 100) : 0
    });
    prev = lo;
  });

  var not = rows.filter(function (r) { return r.pct < passMark; });
  out.push({
    label: 'Not promoted', lo: 0, hi: pct1(passMark - 0.1), promoted: false,
    count: not.length, rows: not,
    pct: rows.length ? pct1(not.length / rows.length * 100) : 0
  });
  return out;
}

var BANDS = [
  { label: '0-39',   lo: 0,  hi: 39.999 },
  { label: '40-49',  lo: 40, hi: 49.999 },
  { label: '50-59',  lo: 50, hi: 59.999 },
  { label: '60-69',  lo: 60, hi: 69.999 },
  { label: '70-79',  lo: 70, hi: 79.999 },
  { label: '80-89',  lo: 80, hi: 89.999 },
  { label: '90-100', lo: 90, hi: 100 }
];

function distribution(rows) {
  return BANDS.map(function (b) {
    return { label: b.label, lo: b.lo, hi: b.hi,
             count: rows.filter(function (r) { return r.pct >= b.lo && r.pct <= b.hi; }).length };
  });
}

/* Average % per topic column, weakest first. */
function topicAverages(rows, topics) {
  if (!topics || !topics.length) return [];
  return topics.map(function (t) {
    var vals = [];
    rows.forEach(function (r) {
      var v = r.topics ? r.topics[t.key] : null;
      if (v != null && isFinite(v)) vals.push(v / t.max * 100);
    });
    return { label: t.label, max: t.max, n: vals.length, avg: vals.length ? pct1(mean(vals)) : null };
  }).filter(function (t) { return t.avg !== null; })
    .sort(function (a, b) { return a.avg - b.avg; });
}

function ranked(rows) {
  return rows.slice().sort(function (a, b) {
    return b.pct - a.pct || a.student.localeCompare(b.student);
  });
}

/* Rank of one student inside a list (1-based, ties share a rank). */
function rankOf(list, row) {
  var s = ranked(list);
  var i = s.findIndex(function (r) { return r === row; });
  if (i < 0) return null;
  while (i > 0 && s[i - 1].pct === row.pct) i--;
  return i + 1;
}

/* Plain-English findings. Order matters: the strongest claims first. */
function f1(v) { return (Math.round(v * 10) / 10).toFixed(1); }

function insights(rows, opts) {
  var passMark = opts.passMark, G = opts.groupLabel, P = opts.parentLabel;
  var out = [], k = kpis(rows, passMark);
  if (!rows.length) return out;

  var byDept = groupBy(rows, 'dept', passMark);

  if (byDept.length > 1) {
    var best = byDept[0], worst = byDept[byDept.length - 1];
    out.push({ tone: 'up', text: best.key + ' leads with a ' + f1(best.avg) + '% average, ' +
      f1(best.avg - k.avg) + ' points above the overall average of ' + f1(k.avg) + '%.' });

    var byPass = byDept.slice().sort(function (a, b) { return a.passPct - b.passPct; });
    var lowPass = byPass[0];
    if (lowPass.passPct < k.passPct) {
      out.push({ tone: 'down', text: lowPass.key + ' has the lowest pass rate at ' + f1(lowPass.passPct) +
        '%, against ' + f1(k.passPct) + '% overall.' });
    }
    if (worst.key !== lowPass.key) {
      out.push({ tone: 'down', text: worst.key + ' sits lowest on average at ' + f1(worst.avg) + '%, ' +
        f1(best.avg - worst.avg) + ' points behind ' + best.key + '.' });
    }
  }

  if (k.failCount > 0) {
    out.push({ tone: 'flat', text: f1(k.failCount / k.n * 100) + '% of students (' + k.failCount +
      ' of ' + k.n + ') scored below the ' + passMark + '% pass mark.' });
  } else {
    out.push({ tone: 'up', text: 'Every one of the ' + k.n + ' students assessed met the ' +
      passMark + '% pass mark.' });
  }

  var topics = topicAverages(rows, opts.topics);
  if (topics.length) {
    out.push({ tone: 'down', text: topics[0].label + ' is the weakest area at ' + f1(topics[0].avg) +
      '% average, ' + f1(topics[topics.length - 1].avg - topics[0].avg) + ' points below ' +
      topics[topics.length - 1].label + '.' });
  }

  var byCollege = groupBy(rows, 'college', passMark);
  if (byCollege.length > 1) {
    var cb = byCollege[0], cw = byCollege[byCollege.length - 1];
    out.push({ tone: 'flat', text: cb.key + ' averages ' + f1(cb.avg) + '% against ' + f1(cw.avg) + '% at ' +
      cw.key + ', a gap of ' + f1(cb.avg - cw.avg) + ' points.' });
  }

  var withCls = rows.filter(function (r) { return r.cls; });
  if (withCls.length > 20) {
    var byCls = groupBy(withCls, 'cls', passMark);
    if (byCls.length > 1) {
      var wc = byCls[byCls.length - 1];
      out.push({ tone: 'down', text: 'Class ' + wc.key + ' needs the most attention: ' + f1(wc.avg) +
        '% average across ' + wc.n + ' students, with a ' + f1(wc.passPct) + '% pass rate.' });
    }
  }

  if (k.top) {
    out.push({ tone: 'up', text: 'Highest score: ' + k.top.student + ' (' + k.top.dept + ') at ' +
      f1(k.top.pct) + '%.' });
  }
  return out.slice(0, 6);
}

window.Store = Store;
window.Sheet = Sheet;
window.Agg = {
  filterRows: filterRows, kpis: kpis, groupBy: groupBy, distribution: distribution,
  topicAverages: topicAverages, ranked: ranked, rankOf: rankOf, insights: insights,
  alpha: alpha, tiers: tiers,
  BANDS: BANDS, mean: mean, pct1: pct1
};

})();
