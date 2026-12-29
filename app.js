{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 0) => v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('en-CA', { maximumFractionDigits: d, minimumFractionDigits: d });
const sgn = (v, d = 1) => { if (v == null) return '–'; const s = v.toFixed(d); return +s === 0 ? (0).toFixed(d) : (v > 0 ? '+' : '') + s };
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
const mean = a => { const v = a.filter(x => x != null); return v.length ? sum(v) / v.length : null };
const median = a => { const v = a.filter(x => x != null).sort((x, y) => x - y), n = v.length; return n ? (v[(n - 1) >> 1] + v[n >> 1]) / 2 : null };
const sdev = a => { const v = a.filter(x => x != null), m = mean(v); return v.length > 1 ? Math.sqrt(sum(v.map(x => (x - m) ** 2)) / (v.length - 1)) : null };

const tip = $('#tip');
const show = (e, h) => { tip.innerHTML = h; tip.style.opacity = 1; const r = tip.getBoundingClientRect(); let x = e.clientX + 14, y = e.clientY + 14; if (x + r.width > innerWidth - 8) x = Math.max(8, e.clientX - r.width - 14); if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14; tip.style.left = x + 'px'; tip.style.top = y + 'px' };
const hide = () => tip.style.opacity = 0;

// ---- metrics and flag methods ----
const METRICS = [['dist', 'Distance', 'm'], ['hsr', 'HSR', 'm'], ['spr', 'Sprint', 'm'], ['acc', 'Accels/decels', 'n'], ['pl', 'Player Load', 'AU'], ['srpe', 'sRPE', 'AU'], ['dur', 'Duration', 'min']];
const KIND = { match: ['Match', 'var(--match)'], train: ['Training', 'var(--train)'], comp: ['Top-up', 'var(--comp)'] };
const x2 = v => v.toFixed(2);
const FLAGS = {
  squad: { name: 'Squad comparison', amb: 1.5, red: 2, low: -1.5, f: v => sgn(v), lo: -3, hi: 3, ref: 0, desc: "Last 7 days against the other outfield players, as a z-score. It works in camp, when there is no club history. Regular starters will sit higher." },
  rolling: { name: 'Rolling A:C', amb: 1.3, red: 1.5, low: .8, f: x2, lo: 0, hi: 2, ref: 1, desc: 'Last 7 days against the 28-day weekly average.' },
  ewma: { name: 'EWMA A:C', amb: 1.3, red: 1.5, low: .8, f: x2, lo: 0, hi: 2, ref: 1, desc: 'Exponentially weighted 7-day against 28-day load, so recent days count more (Williams et al. 2017).' },
  uncoupled: { name: 'Uncoupled A:C', amb: 1.3, red: 1.5, low: .8, f: x2, lo: 0, hi: 2, ref: 1, desc: 'Last 7 days against the 21 days before them, so this week is not counted twice (Lolli et al. 2019).' },
  z: { name: 'Within-player z-score', amb: 1.5, red: 2, low: -1.5, f: v => sgn(v), lo: -3, hi: 3, ref: 0, desc: "Last 7 days against the player's own three previous weekly totals. The SD is at least 15% of their mean." },
  wow: { name: 'Week-to-week change', amb: 15, red: 30, low: -30, f: v => sgn(v, 0) + '%', lo: -60, hi: 60, ref: 0, desc: 'Last 7 days against the 7 days before.' },
  tm: { name: 'Training:match (Buchheit)', amb: 1.3, red: 1.5, low: .8, f: x2, lo: 0, hi: 2, ref: 1, desc: "Training load since the last match, relative to full-match load, as a multiple of what the player's typical sessions would add up to over the same days (after Buchheit et al. 2023). Needs matches in the data." },
  mono: { name: 'Monotony (Foster)', amb: 1.5, red: 2, low: null, f: x2, lo: 0, hi: 3, ref: null, desc: 'Mean daily load divided by its SD over 7 days. High means little variation from day to day (Foster 1998).' }
};
const COL = ['var(--neutral)', 'var(--warn)', 'var(--crit)'], lcol = l => l < 0 ? 'var(--low)' : COL[l];
const BANDS = [[-99, -2, '#a61e1e'], [-2, -1.5, '#dc3c3d'], [-1.5, -1, '#ef8a8a'], [-1, -.5, '#f7c9c9'], [-.5, .5, 'var(--mid)'], [.5, 1, '#cce3fd'], [1, 1.5, '#84b9f3'], [1.5, 2, '#338ced'], [2, 99, '#1b64be']];
const zc = z => BANDS.find(b => z >= b[0] && z < b[1])[2];
const zink = z => z < -1.5 || z >= 1.5 ? '#fff' : Math.abs(z) < .5 ? 'var(--ink)' : '#211817';
const zchip = (z, d = 1) => z == null ? '–' : `<span class="chip" style="background:${zc(z)};color:${zink(z)}">${sgn(z, d)}</span>`;

let DATES = [], D, days, T = {}, mets, wms, posList, byName = {};
const S = { tab: 'squad', camp: null, at: 0, fm: 'rolling', pos: '', g: 'hsr', m: 'hsr', w: 'total', wd: 0, p: '' };
let saved = false;
try { const v = localStorage.getItem('flagMethod'); if (FLAGS[v]) { S.fm = v; saved = true } } catch (e) { }
const dt = iso => new Date(iso + 'T12:00:00');
const oldYear = i => days[i].slice(0, 4) !== days[days.length - 1].slice(0, 4);
const dshort = i => dt(days[i]).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
const dlong = i => dt(days[i]).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', ...(oldYear(i) ? { year: 'numeric' } : {}) });

// ---- shape the raw records into one array per player, metric and day ----
function prepare(d) {
  D = d;
  const all = [...d.sessions, ...d.wellness].map(r => r.date).sort();
  days = []; for (let t = dt(all[0]), end = dt(all[all.length - 1]); t <= end; t.setDate(t.getDate() + 1)) days.push(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`);
  const ix = Object.fromEntries(days.map((x, i) => [x, i])), blank = () => days.map(() => null);
  mets = METRICS.filter(([k]) => d.sessions.some(s => s[k] != null)); if (!mets.length) mets = [METRICS[0]];
  wms = [['total', d.meta.total?.label || 'Total', d.meta.total?.max || sum(d.items.map(i => i.max))], ...d.items.map(i => [i.k, i.label, i.max])];
  posList = [...new Set(d.players.map(p => p.pos).filter(Boolean))];
  const matchN = {}; for (const s of d.sessions) if (s.kind === 'match') matchN[ix[s.date]] = (matchN[ix[s.date]] || 0) + 1;
  const matchDays = new Set(Object.keys(matchN).filter(i => matchN[i] >= 5).map(Number)); // a team match, not one player's club match
  const md = days.map((_, i) => { if (matchDays.has(i)) return 'MD'; for (let k = 1; k <= 4; k++) if (matchDays.has(i + k)) return 'MD-' + k; for (let k = 1; k <= 2; k++) if (matchDays.has(i - k)) return 'MD+' + k; return '' });
  // staff day tags in Catapult win over the code worked out from the match dates
  const tags = {}; for (const s of d.sessions) if (s.team && s.kind !== 'comp') for (const m of s.md || []) (tags[ix[s.date]] ||= new Set()).add(m);
  for (const i in tags) if (!matchDays.has(+i) && !tags[i].has(md[i])) { const t = [...tags[i]].filter(x => x !== 'MD')[0]; if (t) md[i] = t }
  for (const p of d.players) {
    byName[p.name] = p;
    const t = T[p.name] = { day: {}, parts: days.map(() => ({})), ses: [], pmax: blank(), vmax: blank(), w: {}, z: {}, note: blank(), miss: {}, gps: days.map(() => false), md, any: days.map(() => false) };
    for (const [k] of mets) { t.day[k] = days.map(() => 0); t.miss[k] = days.map(() => false) }
    for (const [k] of wms) t.w[k] = blank();
  }
  for (const s of d.sessions) {
    const t = T[s.p]; if (!t) continue; const i = ix[s.date], pt = t.parts[i][s.kind] ||= {};
    t.ses.push({ ...s, i }); t.any[i] = t.gps[i] = true;
    for (const [k] of mets) { if (s[k] == null || s.skip?.includes('dist')) t.miss[k][i] = true; t.day[k][i] += s[k] || 0; pt[k] = (pt[k] || 0) + (s[k] || 0) }
    for (const k of ['vmax', 'pmax']) if (s[k] != null) t[k][i] = Math.max(t[k][i] ?? 0, s[k]);
  }
  for (const w of d.wellness) {
    const t = T[w.p]; if (!t) continue; const i = ix[w.date], v = d.items.map(q => w[q.k] ?? null), ok = v.filter(x => x != null);
    d.items.forEach((q, j) => t.w[q.k][i] = v[j]); t.any[i] = true; t.note[i] = w.note || '';
    // a total needs every question, so totals stay comparable
    t.w.total[i] = d.meta.total ? w.total ?? null : ok.length === v.length ? sum(v) : null;
  }
  for (const t of Object.values(T)) {
    t.ses.sort((a, b) => a.i - b.i);
    for (const [k] of wms) t.z[k] = t.w[k].map((v, i, a) => { if (v == null) return null; const b = a.slice(0, i).filter(x => x != null).slice(-21); if (b.length < 5) return null; const s = sdev(b); return s ? Math.max(-4, Math.min(4, (v - mean(b)) / s)) : null });
  }
}

// ---- load flags ----
// match norms use players whose match time shows as 86 to 96 minutes in the reports
const FULL = [86, 96], isFull = s => { const m = Math.round(s.dur); return m >= FULL[0] && m <= FULL[1] };
const cache = {};
function matchLoad(p, k) {
  const full = q => T[q].ses.filter(s => s.kind === 'match' && isFull(s) && s[k] != null && !skipped(s, k)).map(s => s[k]);
  const own = full(p); if (own.length) return mean(own);
  const same = D.players.filter(q => q.pos === byName[p].pos).flatMap(q => full(q.name)); return mean(same.length ? same : D.players.flatMap(q => full(q.name)));
}
const groups = {};
function squadZ(p, k, i, own) {
  if (own == null || byName[p].pos === 'GK' || !active(p, i, 7)) return null;
  const g = groups[k + i] ||= D.players.filter(q => q.pos !== 'GK' && active(q.name, i, 7) && !T[q.name].miss[k].slice(Math.max(0, i - 6), i + 1).some(Boolean)).map(q => sum(T[q.name].day[k].slice(Math.max(0, i - 6), i + 1)));
  if (g.length < 8) return null; const s = sdev(g); return s ? (own - mean(g)) / s : null;
}
const active = (p, i, n) => T[p].gps.slice(Math.max(0, i - n + 1), i + 1).some(Boolean);
function load(p, k) {
  const key = [S.fm, p, k].join('|'); if (cache[key]) return cache[key];
  const t = T[p], a = t.day[k], F = FLAGS[S.fm], n = a.length, a7 = [], c28 = [], r = [], lv = [], c28v = [];
  let ea = null, ec = null, typ, full, trainOnly;
  if (S.fm === 'tm') {
    full = matchLoad(p, k); trainOnly = t.parts.map(o => (o.train?.[k] || 0) + (o.comp?.[k] || 0)); typ = {};
    for (const c of ['MD-4', 'MD-3', 'MD-2', 'MD-1', 'MD+1', 'MD+2', '']) typ[c] = median(trainOnly.filter((v, i) => v > 0 && t.md[i] === c)) || 0;
  }
  for (let i = 0; i < n; i++) {
    const w = a.slice(Math.max(0, i - 27), i + 1), gap = m => t.miss[k].slice(Math.max(0, i - m + 1), i + 1).some(Boolean);
    a7.push(gap(7) ? null : sum(a.slice(Math.max(0, i - 6), i + 1))); c28.push(gap(28) ? null : sum(w) / w.length * 7);
    if (ea == null) ea = ec = sum(a.slice(0, 7)) / Math.min(7, n);
    ea = .25 * a[i] + .75 * ea; ec = 2 / 29 * a[i] + 27 / 29 * ec;
    const before = a.slice(Math.max(0, i - 27), Math.max(0, i - 6)); let v = null;
    // a load ratio needs real history: at least 2 session days in each of the 3 weeks before this one
    const history = i >= 27 && c28[i] != null && [7, 14, 21].every(o => t.gps.slice(i - o - 6, i - o + 1).filter(Boolean).length >= 2);
    c28v.push(history ? c28[i] : null);
    if (S.fm === 'squad') v = squadZ(p, k, i, a7[i]);
    else if (history) {
      if (S.fm === 'rolling') v = c28[i] ? a7[i] / c28[i] : null;
      else if (S.fm === 'ewma') v = ec ? ea / ec : null;
      else if (S.fm === 'uncoupled') { const m = sum(before) / before.length * 7; v = m ? a7[i] / m : null }
      else if (S.fm === 'z') { const pv = [i - 7, i - 14, i - 21].filter(j => j >= 6).map(j => a7[j]); if (pv.length > 1) { const m = mean(pv), s = Math.max(sdev(pv), .15 * m); v = s ? Math.max(-9.9, Math.min(9.9, (a7[i] - m) / s)) : null } }
      else if (S.fm === 'wow') v = a7[i - 7] ? (a7[i] - a7[i - 7]) / a7[i - 7] * 100 : null;
      else if (S.fm === 'mono') { const q = a.slice(i - 6, i + 1), m = mean(q), s = Math.sqrt(mean(q.map(b => (b - m) ** 2))); v = s ? m / s : null }
      else if (full) {
        let j = i - 1; while (j >= 0 && t.md[j] !== 'MD') j--;
        const end = t.md[i] === 'MD' ? i - 1 : i, st = i - j > 8 || j < 0 ? Math.max(0, end - 6) : j; let got = 0, exp = 0;
        for (let q = st; q <= end; q++) { got += trainOnly[q]; exp += t.md[q] === 'MD' ? trainOnly[q] : trainOnly[q] || teamTrained(q) ? typ[t.md[q]] : 0 }
        v = exp / full >= .15 ? got / exp : null;
      }
    }
    r.push(v); lv.push(v == null ? 0 : v > F.red ? 2 : v > F.amb ? 1 : F.low != null && v < F.low ? -1 : 0);
  }
  return cache[key] = { a7, c28: c28v, r, lv };
}
const trained = {};
const teamTrained = i => trained[i] ??= D.players.filter(p => T[p.name].ses.some(s => s.i === i && s.kind === 'train')).length >= D.players.length / 3;
const daysSinceFast = (p, at) => { for (let i = at; i >= 0; i--) if (T[p].pmax[i] > 90) return at - i; return null };
const z3 = (p, at) => mean(T[p].z.total.slice(Math.max(0, at - 2), at + 1));
const FLAG = { Red: 'var(--crit)', Yellow: 'var(--warn)', Green: 'var(--good)', 'Not assessed': 'var(--neutral)', 'No recent data': 'var(--neutral)' };
const sumMets = () => mets.filter(m => m[0] !== 'dur');
function status(p, at) {
  if (!T[p].any.slice(Math.max(0, at - 6), at + 1).some(Boolean)) return { flag: 'No recent data', why: 'Nothing recorded in the last 7 days.', score: -1 };
  const why = []; let red = false, tr = [];
  for (const [k, n] of sumMets()) { const L = load(p, k); if (L.lv[at] > 0) { tr.push(n + ' ' + FLAGS[S.fm].f(L.r[at])); if (L.lv[at] === 2) red = true } }
  if (tr.length) why.push(tr.join(', '));
  const z = z3(p, at); if (z != null && z <= -1.5) { why.push(wms[0][1] + ' z ' + z.toFixed(1)); if (z <= -2) red = true }
  const f = daysSinceFast(p, at), text = why.length ? why.join('. ').replace(/^./, c => c.toUpperCase()) + '.' : f >= 7 && f <= 28 ? f + ' days since 90%+ speed.' : 'No flags.';
  if (!why.length && z == null && sumMets().every(([k]) => load(p, k).r[at] == null)) return { flag: 'Not assessed', why: S.fm === 'squad' ? (byName[p].pos === 'GK' ? 'Goalkeepers are not compared with outfield players.' : 'No comparison available on this date.') : 'Not enough load history for this method.', score: -1 };
  return { flag: red || why.length > 1 ? 'Red' : why.length ? 'Yellow' : 'Green', why: text, score: why.length + tr.length / 10 + (red ? 5 : 0) };
}

// ---- shared drawing helpers ----
// with a camp picked, charts run from its first day to the report date (at least a week), otherwise 28 days
const view = () => [Math.max(0, S.camp == null ? S.at - 27 : Math.min(CAMPS[S.camp].a, S.at - 6)), S.at];
const here = p => T[p.name].any.slice(S.camp == null ? Math.max(0, S.at - 27) : CAMPS[S.camp].a, S.at + 1).some(Boolean);
const squad = () => D.players.filter(p => (!S.pos || p.pos === S.pos) && here(p));
const posIx = p => { const i = posList.indexOf(p.pos); return i < 0 ? 99 : i };
const pcell = p => `<td><button class="pn" type="button">${esc(p.name)}</button><div class="note" style="margin:0">${esc(p.pos)}</div></td>`;
const openPlayer = () => { for (const tr of $$('main tr[data-p]')) tr.onclick = () => { S.p = tr.dataset.p; if (tr.dataset.i && DATES.includes(+tr.dataset.i)) S.at = +tr.dataset.i; if (!here(byName[S.p])) S.at = DATES.find(i => T[S.p].any[i]) ?? S.at; if (S.pos && byName[S.p].pos !== S.pos) $('#pos').value = S.pos = ''; $('#date').value = S.wd = S.at; if (S.tab === 'player') render(); else location.hash = 'player' } };
const path = (a, X, Y) => { let s = '', on = false; a.forEach((v, i) => { if (v == null) { on = false; return } s += (on ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); on = true }); return s };
const nice = (mx, n = 4) => { const raw = (mx || 1) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].find(k => k * p >= raw) * p, t = []; for (let i = 0; i <= Math.ceil(mx / s - 1e-9); i++) t.push(i * s); return t.length > 1 ? t : [0, s] };
const kf = v => v >= 1000 ? +(v / 1000).toFixed(1) + 'k' : +v.toFixed(1);
function frame(svg, H, m, y0, y1, ticks, yf) {
  const [a, b] = view(), W = svg.clientWidth || 600, n = b - a + 1, cw = (W - m.l - m.r) / n;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
  const X = i => m.l + (i - a + .5) * cw, Y = v => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b); let s = '';
  for (const t of ticks) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${m.l - 6}" y="${Y(t) + 4}" text-anchor="end">${yf(t)}</text>`;
  const step = Math.max(1, Math.ceil(56 / cw)); for (let i = b; i >= a; i -= step) s += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${dshort(i)}</text>`;
  return { a, b, n, W, H, X, Y, cw, bw: Math.min(48, Math.max(2, cw - 2)), s };
}
function hover(svg, f, html) {
  svg.insertAdjacentHTML('beforeend', `<line y1="0" y2="${f.H - 24}" stroke="var(--axis)" opacity="0"/><rect width="${f.W}" height="${f.H}" fill="transparent"/>`);
  const hit = svg.lastElementChild, ln = hit.previousElementSibling;
  hit.onpointermove = e => { const r = svg.getBoundingClientRect(), i = Math.max(f.a, Math.min(f.b, f.a + Math.floor((e.clientX - r.left - (f.X(f.a) - f.cw / 2)) / f.cw))); ln.setAttribute('x1', f.X(i)); ln.setAttribute('x2', f.X(i)); ln.setAttribute('opacity', 1); show(e, html(i)) };
  hit.onpointerleave = () => { hide(); ln.setAttribute('opacity', 0) };
}
const stack = (f, t, k, i, Y) => { let s = '', acc = 0; for (const c of ['match', 'train', 'comp']) { const v = t.parts[i][c]?.[k]; if (!v) continue; s += `<rect x="${f.X(i) - f.bw / 2}" y="${Y(acc + v)}" width="${f.bw}" height="${Math.max(0, Y(acc) - Y(acc + v))}" fill="${KIND[c][1]}"/>`; acc += v } return s };
const loadTip = (p, k, u, i) => { const L = load(p, k), t = T[p]; return `<b>${esc(p)} · ${dlong(i)}</b>${t.md[i] ? ' (' + t.md[i] + ')' : ''}<br>${t.ses.some(s => s.i === i) ? 'Total: ' + fmt(t.day[k][i]) + ' ' + u : 'No session'}${Object.entries(t.parts[i]).map(([c, o]) => '<br>· ' + KIND[c][0] + ': ' + fmt(o[k])).join('')}<br>7-day sum: ${fmt(L.a7[i])}<br>28-day weekly avg: ${fmt(L.c28[i])}${L.r[i] != null ? '<br>' + FLAGS[S.fm].name + ': ' + FLAGS[S.fm].f(L.r[i]) : ''}` };
const speedTip = (p, i) => { const t = T[p]; return `<b>${esc(p)} · ${dlong(i)}</b><br>${t.pmax[i] == null ? 'No session' : fmt(t.pmax[i], 1) + '% of best' + (t.vmax[i] != null ? ' (' + fmt(t.vmax[i], 1) + ' km/h)' : '')}` };
const spc = v => v > 90 ? 'var(--crit)' : v >= 80 ? 'var(--s2)' : 'var(--match)';
const kindLg = () => Object.entries(KIND).filter(([k]) => D.sessions.some(s => s.kind === k)).map(([, [n, c]]) => `<span><i style="background:${c}"></i>${n}</span>`).join('');
const flagLg = () => { const F = FLAGS[S.fm]; return `<span><i class="d" style="background:var(--warn)"></i>${F.name} over ${F.f(F.amb)}</span><span><i class="d" style="background:var(--crit)"></i>Over ${F.f(F.red)}</span>` };

// ---- tabs ----
const TABS = {
  squad() {
    const F = FLAGS[S.fm], at = S.at, order = Object.keys(FLAG), rows = squad().map(p => ({ p, ...status(p.name, at) }));
    rows.sort((a, b) => order.indexOf(a.flag) - order.indexOf(b.flag) || b.score - a.score || posIx(a.p) - posIx(b.p));
    const n = f => rows.filter(r => r.flag === f).length;
    $('#ctitle').textContent = `${dlong(at)}: ${n('Red')} red, ${n('Yellow')} yellow, ${n('Green')} green` + (n('Not assessed') ? `, ${n('Not assessed')} not assessed` : '') + (n('No recent data') ? `, ${n('No recent data')} no recent data` : '');
    $('#cdesc').textContent = `${F.name}: ${F.desc}`;
    $('#clg').innerHTML = (F.low == null ? '' : `<span><i style="background:var(--low)"></i>Under ${F.f(F.low)}</span>`) + `<span><i style="background:var(--neutral)"></i>Normal</span><span><i style="background:var(--warn)"></i>Over ${F.f(F.amb)}</span><span><i style="background:var(--crit)"></i>Over ${F.f(F.red)}</span>`;
    const pc = v => Math.max(0, Math.min(100, (v - F.lo) / (F.hi - F.lo) * 100)), ref = F.ref == null ? 0 : pc(F.ref);
    const bar = L => { const v = L.r[at]; if (v == null) return '<span class="note">–</span>'; const b = pc(v); return `<div class="mb" title="7-day ${fmt(L.a7[at])}, 28-day weekly average ${fmt(L.c28[at])}"><b>${F.f(v)}</b><span class="mt"><i style="left:${Math.min(ref, b)}%;width:${Math.max(2, Math.abs(b - ref))}%;background:${lcol(L.lv[at])}"></i>${F.ref == null ? '' : `<u style="left:${ref}%"></u>`}</span></div>` };
    const hasV = D.sessions.some(s => s.pmax != null);
    $('#ctab').innerHTML = `<thead><tr><th>Player</th><th>Flag</th><th></th>${hasV ? '<th class="num wr">Days since 90%+ speed</th>' : ''}<th class="num wr">${esc(wms[0][1])} z, 3-day</th>${sumMets().map(m => `<th class="num">${m[1]}</th>`).join('')}</tr></thead><tbody>` + rows.map(r => {
      const d = daysSinceFast(r.p.name, at);
      return `<tr data-p="${esc(r.p.name)}">${pcell(r.p)}<td><span class="fl"><i style="background:${FLAG[r.flag]}"></i>${r.flag}</span></td><td class="note why">${esc(r.why)}</td>${hasV ? `<td class="num"${d == null || d >= 7 ? ' style="font-weight:700"' : ''}>${d == null || d > 28 ? '28+' : d}</td>` : ''}<td class="num">${zchip(z3(r.p.name, at))}</td>${sumMets().map(m => `<td class="num">${bar(load(r.p.name, m[0]))}</td>`).join('')}</tr>`
    }).join('') + '</tbody>';
  },
  gps() {
    const sp = S.g === 'speed', m = mets.find(x => x[0] === S.g), k = S.g, at = S.at, F = FLAGS[S.fm];
    $('#gtab').classList.toggle('speed', sp); $('#gsort').options[0].text = sp ? 'Days since 90%+, most first' : F.name + ', highest first';
    $('#glg').innerHTML = sp ? `<span><i style="background:var(--match)"></i>Under 80% of best</span><span><i style="background:var(--s2)"></i>80 to 90%</span><span><i style="background:var(--crit)"></i>Over 90%</span>` : kindLg() + '<span><i class="l" style="background:var(--ink)"></i>7-day rolling sum (own scale)</span>' + flagLg();
    const rows = squad().map(p => { const w = T[p.name].pmax.slice(Math.max(0, at - 6), at + 1).filter(v => v != null); if (sp) return { p, last: daysSinceFast(p.name, at), a7: w.length ? Math.max(...w) : null, c28: w.filter(v => v > 90).length, lv: 0 }; const L = load(p.name, k); return { p, last: L.r[at], a7: L.a7[at], c28: L.c28[at], lv: L.lv[at] } });
    const by = $('#gsort').value; rows.sort((a, b) => by === 'pos' ? posIx(a.p) - posIx(b.p) : by === 'a7' ? (b.a7 ?? -1) - (a.a7 ?? -1) : (b.last ?? -999) - (a.last ?? -999));
    $('#gtab').innerHTML = `<thead><tr><th>Player</th><th style="width:52%">${dshort(view()[0])} to ${dshort(at)}</th><th class="num">${sp ? 'Best, 7 days' : 'Last 7 days, ' + m[2]}</th><th class="num">${sp ? 'Days over 90%, 7 days' : '28-day weekly avg'}</th><th class="num">${sp ? 'Days since 90%+' : F.name}</th><th></th></tr></thead><tbody>` + rows.map(r => `<tr class="r${Math.max(0, r.lv)}" data-p="${esc(r.p.name)}">${pcell(r.p)}<td><svg class="spark"></svg></td><td class="num">${sp ? fmt(r.a7, 1) + (r.a7 == null ? '' : '%') : fmt(r.a7)}</td><td class="num">${fmt(r.c28)}</td><td class="num"><b>${r.last == null ? '–' : sp ? (r.last > 28 ? '28+' : r.last) : F.f(r.last)}</b></td><td>${r.lv > 0 ? `<span class="fl"><i style="background:${COL[r.lv]}"></i>${r.lv > 1 ? 'Red' : 'Amber'}</span>` : ''}</td></tr>`).join('') + '</tbody>';
    const [a, b] = view(), mx = sp ? 100 : Math.max(1, ...D.players.map(p => Math.max(...T[p.name].day[k].slice(a, b + 1))));
    $$('#gtab .spark').forEach((svg, j) => {
      const p = rows[j].p.name, t = T[p], H = 56, W = svg.clientWidth || 400, cw = W / (b - a + 1), f = { a, b, W, H: H + 24, cw, bw: Math.min(48, Math.max(2, cw - 2)), X: i => (i - a + .5) * cw }; let s = '';
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
      if (sp) {
        const Y = v => H - 2 - (Math.min(100, Math.max(50, v)) - 50) / 50 * (H - 16);
        for (let i = a; i <= b; i++) { const v = t.pmax[i]; if (v != null) s += `<rect x="${f.X(i) - f.bw / 2}" y="${Y(v)}" width="${f.bw}" height="${H - 2 - Y(v)}" fill="${spc(v)}"/><text x="${f.X(i)}" y="${Y(v) - 3}" text-anchor="middle" style="font-size:9.5px;fill:var(--ink)">${Math.round(v)}</text>` }
        s += `<line x2="${W}" y1="${Y(90)}" y2="${Y(90)}" stroke="var(--ink)" stroke-dasharray="4 3" opacity=".6"/>`;
      } else {
        const L = load(p, k), Y = v => H - 2 - v / mx * (H - 8), lm = Math.max(1, ...L.a7.slice(a, b + 1)), YL = v => H - 6 - v / lm * (H - 14);
        for (let i = a; i <= b; i++) s += stack(f, t, k, i, Y);
        s += `<path d="${path(L.a7.map((v, i) => i < a || i > b ? null : v), f.X, YL)}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>`;
        for (let i = a; i <= b; i++) if (L.lv[i] > 0 && L.a7[i] != null) s += `<circle cx="${f.X(i)}" cy="${YL(L.a7[i])}" r="4" fill="${COL[L.lv[i]]}" stroke="var(--card)" stroke-width="1.5"/>`;
      }
      svg.innerHTML = s; hover(svg, f, i => sp ? speedTip(p, i) : loadTip(p, k, m[2], i));
    });
  },
  wellness() {
    const [k, name, max] = wms.find(m => m[0] === S.w), [a, b] = view(), n = b - a + 1; S.wd = Math.max(a, Math.min(b, S.wd));
    const svg = $('#heat'), W = svg.clientWidth || 900, lw = Math.min(150, W * .22), top = 24, ch = 22, cw = (W - lw) / n, ps = squad(), Z = p => T[p.name].z[k], R = p => T[p.name].w[k], by = $('#wsort').value, avg = p => mean(Z(p).slice(Math.max(0, b - 6), b + 1)) ?? 9;
    ps.sort((x, y) => by === 'worst' ? (Z(x)[S.wd] ?? 9) - (Z(y)[S.wd] ?? 9) : by === 'avg' ? avg(x) - avg(y) : posIx(x) - posIx(y));
    const H = top + ps.length * ch + 2, step = Math.ceil(52 / cw); let s = '';
    for (let i = a; i <= b; i++) if (i === S.wd || ((b - i) % step === 0 && Math.abs(i - S.wd) >= step * .8)) s += `<text x="${lw + (i - a + .5) * cw}" y="14" text-anchor="middle" ${i === S.wd ? 'style="fill:var(--ink);font-weight:700"' : ''}>${dshort(i)}</text>`;
    ps.forEach((p, j) => {
      const y = top + j * ch, nm = p.name.length > lw / 7.5 ? p.name.slice(0, Math.floor(lw / 7.5) - 1) + '…' : p.name; s += `<text x="0" y="${y + 15}" style="fill:var(--ink);font-weight:500">${esc(nm)}</text>`;
      for (let i = a; i <= b; i++) { const z = Z(p)[i]; s += `<rect x="${lw + (i - a) * cw + 1}" y="${y + 1}" width="${cw - 2}" height="${ch - 2}" rx="2" ${z != null ? `fill="${zc(z)}"` : R(p)[i] == null ? 'fill="none" stroke="var(--line)" stroke-dasharray="2 2"' : 'fill="var(--line)" opacity=".6"'}/>` }
    });
    s += `<rect x="${lw + (S.wd - a) * cw}" y="${top - 2}" width="${cw}" height="${H - top + 2}" fill="none" stroke="var(--ink)" stroke-width="2" rx="3"/><rect x="${lw}" width="${W - lw}" height="${H}" fill="transparent" style="cursor:pointer"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.innerHTML = s;
    const hit = svg.lastElementChild, day = e => Math.max(a, Math.min(b, a + Math.floor((e.clientX - svg.getBoundingClientRect().left - lw) / cw)));
    hit.onpointermove = e => { const p = ps[Math.floor((e.clientY - svg.getBoundingClientRect().top - top) / ch)], i = day(e); if (!p) return hide(); const z = Z(p)[i], v = R(p)[i]; show(e, `<b>${esc(p.name)} · ${dlong(i)}</b><br>${esc(name)}: ${v == null ? 'no answer' : fmt(v) + '/' + max}<br>z: ${z != null ? sgn(z, 2) : v == null ? '–' : 'not enough history yet'}`) };
    hit.onpointerleave = hide; hit.onclick = e => { S.wd = day(e); TABS.wellness(); openPlayer() };
    const rows = [...ps].sort((x, y) => (Z(x)[S.wd] ?? 9) - (Z(y)[S.wd] ?? 9)), c = (l, h) => rows.filter(p => Z(p)[S.wd] != null && Z(p)[S.wd] > l && Z(p)[S.wd] <= h).length;
    $('#wdh').textContent = `${dlong(S.wd)}: ${name}`; $('#wds').textContent = `${rows.filter(p => R(p)[S.wd] != null).length} of ${rows.length} answered. ${c(-99, -1.5)} at z -1.5 or lower, ${c(-1.5, -1)} between -1.5 and -1. Worst first.`;
    $('#wdtab').innerHTML = `<thead><tr><th>Player</th><th class="num">z</th>${wms.map(w => `<th class="num">${esc(w[1])} /${w[2]}</th>`).join('')}<th>Note</th></tr></thead><tbody>` + rows.map(p => `<tr data-p="${esc(p.name)}">${pcell(p)}<td class="num">${zchip(Z(p)[S.wd], 2)}</td>${wms.map(w => `<td class="num">${fmt(T[p.name].w[w[0]][S.wd])}</td>`).join('')}<td class="note">${esc(T[p.name].note[S.wd])}</td></tr>`).join('') + '</tbody>';
  },
  player() {
    if (!squad().some(p => p.name === S.p)) S.p = (squad().find(p => p.pos !== 'GK') || squad()[0] || D.players[0]).name;
    $('#psel').innerHTML = squad().map(p => `<option>${esc(p.name)}</option>`).join(''); $('#psel').value = S.p;
    const p = byName[S.p], t = T[S.p], st = status(S.p, S.at), k = S.m, m = mets.find(x => x[0] === k), L = load(S.p, k), at = S.at, [a, b] = view(), cut = A => A.map((v, i) => i < a || i > b ? null : v);
    $('#ptitle').innerHTML = `${esc(p.name)} <span style="font-weight:500">${p.pos ? '· ' + esc(p.pos) : ''}</span> <span class="fl" style="font-size:15px;margin-left:8px"><i style="background:${FLAG[st.flag]}"></i>${st.flag}</span>`; $('#pwhy').textContent = st.why;
    const med = days.map((_, i) => i < a || i > b ? null : median(D.players.filter(q => (q.pos === 'GK') === (p.pos === 'GK') && active(q.name, i, 7)).map(q => load(q.name, k).a7[i])));
    $('#pstat').innerHTML = [['7-day ' + m[1], fmt(L.a7[at]) + ' ' + m[2]], [FLAGS[S.fm].name, L.r[at] == null ? '–' : FLAGS[S.fm].f(L.r[at])], ['Group median, 7-day', fmt(med[at]) + ' ' + m[2]]].map(([x, y]) => `<div>${x}<b>${y}</b></div>`).join('');
    $('#plg').innerHTML = kindLg() + `<span><i class="l" style="background:var(--ink)"></i>7-day sum</span><span><i class="l" style="background:var(--s2)"></i>28-day weekly average</span><span><i class="l" style="background:var(--mute);height:2px"></i>${p.pos === 'GK' ? 'Goalkeeper' : 'Outfield'} median, 7-day</span>` + flagLg();
    const M = { l: 44, r: 10, t: 12, b: 26 }; let svg = $('#loadsvg'), c28 = cut(L.c28);
    const tk = nice(Math.max(1, ...cut(L.a7), ...c28, ...med)); let f = frame(svg, 260, M, 0, tk[tk.length - 1], tk, kf), s = f.s;
    for (let i = a; i <= b; i++) s += stack(f, t, k, i, f.Y);
    const ln = (A, c, w, d) => `<path d="${path(A, f.X, f.Y)}" fill="none" stroke="${c}" stroke-width="${w}" ${d ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>`;
    s += ln(med, 'var(--mute)', 1.5, 1) + ln(c28, 'var(--s2)', 2) + ln(cut(L.a7), 'var(--ink)', 2.5);
    for (let i = a; i <= b; i++) if (L.lv[i] > 0 && L.a7[i] != null) s += `<circle cx="${f.X(i)}" cy="${f.Y(L.a7[i])}" r="5" fill="${COL[L.lv[i]]}" stroke="var(--card)" stroke-width="2"/>`;
    svg.innerHTML = s; hover(svg, f, i => loadTip(S.p, k, m[2], i) + '<br>Group median 7-day: ' + fmt(med[i]));

    svg = $('#zsvg'); f = frame(svg, 300, M, -4, 4, [-4, -2, 0, 2, 4], v => v); const z = cut(t.z.total);
    svg.innerHTML = `<rect x="${M.l}" y="${f.Y(-1.5)}" width="${f.W - M.l - M.r}" height="${f.Y(-4) - f.Y(-1.5)}" fill="var(--crit)" opacity=".1"/>` + f.s + `<path d="${path(z, f.X, f.Y)}" fill="none" stroke="var(--train)" stroke-width="2"/>` + z.map((v, i) => v == null ? '' : `<circle cx="${f.X(i)}" cy="${f.Y(v)}" r="4" fill="${v <= -1.5 ? 'var(--crit)' : 'var(--train)'}" stroke="var(--card)" stroke-width="1.5"/>`).join('') + (z.some(v => v != null) ? '' : `<text x="${f.W / 2}" y="${f.Y(.4)}" text-anchor="middle">Not enough answers yet</text>`);
    hover(svg, f, i => `<b>${dlong(i)}</b><br>${esc(wms[0][1])} ${fmt(t.w.total[i])}/${wms[0][2]}, z ${sgn(t.z.total[i], 2)}${t.note[i] ? '<br>' + esc(t.note[i]) : ''}`);

    svg = $('#isvg'); const rh = 26, nI = D.items.length, IH = nI * rh + 26, IM = { ...M, l: 100, t: 0 }; f = frame(svg, IH, IM, 0, 1, [], String); s = f.s;
    D.items.forEach((q, j) => { s += `<text x="0" y="${j * rh + 17}" style="fill:var(--ink)">${esc(q.label.length > 14 ? q.label.slice(0, 13) + '…' : q.label)}</text>`; for (let i = a; i <= b; i++) { const v = t.w[q.k][i], bad = v == null ? 0 : 1 - (v - (q.min ?? 1)) / (q.max - (q.min ?? 1)); s += `<rect x="${f.X(i) - f.bw / 2}" y="${j * rh + 1}" width="${f.bw}" height="${rh - 2}" rx="2" ${v == null ? 'fill="none" stroke="var(--line)" stroke-dasharray="2 2"' : `fill="color-mix(in srgb,#a61e1e ${Math.round(bad * 100)}%,var(--mid))"`}/>` + (v != null && f.cw >= 13 ? `<text x="${f.X(i)}" y="${j * rh + 17}" text-anchor="middle" style="font-size:11px;fill:${bad > .45 ? '#fff' : 'var(--ink)'}">${fmt(v)}</text>` : '') } });
    svg.innerHTML = s; hover(svg, f, i => `<b>${dlong(i)}</b><br>` + D.items.map(q => `${esc(q.label)}: ${fmt(t.w[q.k][i])}/${q.max}`).join('<br>') + (t.note[i] ? '<br>' + esc(t.note[i]) : ''));

    svg = $('#vsvg'); f = frame(svg, 180, M, 50, 100, [50, 60, 70, 80, 90, 100], v => v + '%'); s = f.s;
    for (let i = a; i <= b; i++) { const v = t.pmax[i]; if (v != null) s += `<rect x="${f.X(i) - f.bw / 2}" y="${f.Y(Math.min(100, Math.max(50, v)))}" width="${f.bw}" height="${f.Y(50) - f.Y(Math.min(100, Math.max(50, v)))}" fill="${spc(v)}"/>` }
    svg.innerHTML = s + `<line x1="${M.l}" x2="${f.W - M.r}" y1="${f.Y(90)}" y2="${f.Y(90)}" stroke="var(--ink)" stroke-dasharray="5 4"/>`; hover(svg, f, i => speedTip(S.p, i));

    $('#slog').innerHTML = `<thead><tr><th>Date</th><th>Day</th><th>Session</th>${mets.map(x => `<th class="num">${x[1]}</th>`).join('')}<th class="num">Max km/h</th></tr></thead><tbody>` + t.ses.filter(x => x.i >= a && x.i <= b).reverse().map(x => `<tr><td style="white-space:nowrap">${dlong(x.i)}</td><td class="note">${t.md[x.i]}</td><td style="white-space:nowrap"><span class="fl" style="font-weight:500"><i style="background:${KIND[x.kind][1]};width:10px;height:10px"></i>${esc(x.name)}</span></td>${mets.map(q => `<td class="num">${fmt(x[q[0]])}</td>`).join('')}<td class="num">${fmt(x.vmax, 1)}</td></tr>`).join('') + '</tbody>';
  }
};

const EMPTY_GPS = new Set(['gps']);
// ---- match day norms and day reports ----
const CODES = ['MD', 'MD-5', 'MD-4', 'MD-3', 'MD-2', 'MD-1', 'MD+1', 'MD+2'];
const COLS = () => [['dist', 'Distance', 'm'], ['mpm', 'Metres per min', 'm/min'], ['hsr', 'HSR', 'm'], ['spr', 'Sprint', 'm'], ['spe', 'Sprint efforts', 'n'], ['hef', 'HIR efforts', 'n'], ['ac3', 'Accels B3', 'n'], ['dc3', 'Decels B3', 'n'], ['ac2', 'Accels B2-3', 'n'], ['dc2', 'Decels B2-3', 'n'], ['hmld', 'HMLD', 'm'], ['pl', 'Player Load', 'AU'], ['dur', 'Duration', 'min'], ['vmax', 'Max speed', 'km/h'], ['pmax', '% of max speed', '%'], ['rz', 'Red zone HR', 'min']].filter(([k]) => TEAM.some(s => s[k] != null));
const SUMS = new Set(['dist', 'hsr', 'spr', 'spe', 'hef', 'ac3', 'dc3', 'ac2', 'dc2', 'hmld', 'pl', 'rz']);
const dg = k => ['vmax', 'pmax', 'mpm', 'rz'].includes(k) ? 1 : 0;
const pct = v => v == null ? '–' : (Math.round(v) > 0 ? '+' : '') + (Math.round(v) || 0) + '%';
let TEAM = [], OPTICAL = []; // Canada sessions, one row per player and session; every optical match row
function prepareTeam() {
  const shape = a => a.filter(s => s.team && s.name !== 'Individual session' && byName[s.p]).map(s => {
    const i = days.indexOf(s.date); return { ...s, i, code: s.kind === 'comp' ? 'Top-up' : s.kind === 'match' ? 'MD' : T[s.p].md[i] === 'MD' ? '' : T[s.p].md[i], pos: byName[s.p].pos, hir: s.hsr + s.spr };
  });
  TEAM = shape(D.sessions); OPTICAL = [...TEAM.filter(s => s.opt), ...shape(D.alt)];
}
// ---- camps ----
// A camp is a run of days when at least 5 players had a Canada session or a wellness answer. More than a week with none ends it.
const CAMP_BREAK = 7, CAMP_NAMES = [['2024-06-20', '2024-07-14', 'Copa América'], ['2025-06-14', '2025-07-06', 'Gold Cup'], ['2026-06-11', '2026-07-19', 'World Cup']];
let CAMPS = [];
function findCamps() {
  const who = days.map(() => new Set()), ix = Object.fromEntries(days.map((x, i) => [x, i]));
  for (const r of [...D.sessions.filter(s => s.team), ...D.wellness]) who[ix[r.date]].add(r.p);
  CAMPS = []; who.forEach((w, i) => { if (w.size < 5) return; const c = CAMPS[CAMPS.length - 1]; if (c && i - c.b - 1 <= CAMP_BREAK) c.b = i; else CAMPS.push({ a: i, b: i }) });
  const mon = i => dt(days[i]).toLocaleDateString('en-CA', { month: 'short' }).replace('.', ''), yr = i => days[i].slice(0, 4);
  CAMPS.forEach((c, n) => {
    c.n = n; c.len = c.b - c.a + 1; const big = CAMP_NAMES.find(([a, b]) => days[c.a] <= b && days[c.b] >= a);
    c.name = big ? `${big[2]} ${yr(c.b)}` : `${mon(c.a)}${mon(c.a) === mon(c.b) ? '' : '-' + mon(c.b)} ${yr(c.b)}`; c.range = `${dshort(c.a)} to ${dshort(c.b)}`;
  });
}
const campOf = i => CAMPS.find(c => i >= c.a && i <= c.b);
const inCamp = i => S.camp == null || (i >= CAMPS[S.camp].a && i <= CAMPS[S.camp].b);
const campName = c => `${c.name} (${c.range})`;
// date list, newest first, under a heading for each camp
function dateOpts(list, sel, text) {
  const opt = i => `<option value="${i}"${i === sel ? ' selected' : ''}>${text(i)}</option>`; if (S.camp != null) return list.map(opt).join('');
  const g = []; for (const i of list) { const c = campOf(parseInt(i)), l = g[g.length - 1]; if (l && l.c === c) l.d.push(i); else g.push({ c, d: [i] }) }
  return g.map(x => `<optgroup label="${x.c ? esc(campName(x.c)) : 'Between camps'}">${x.d.map(opt).join('')}</optgroup>`).join('');
}
let ALLDATES = [];
function pickCamp(n) {
  S.camp = n; const d = ALLDATES.filter(inCamp); DATES = d.length ? d : ALLDATES; if (n != null) S.at = S.wd = DATES[0];
  if (n != null) REP.training = REP.match = null; // each report opens on the last day of the camp
  $('#camp').value = n ?? ''; $('#date').innerHTML = dateOpts(DATES, S.at, dlong);
}
function campsTab() {
  const G = [['dist', 'Distance, m'], ['hsr', 'HSR, m'], ['spr', 'Sprint, m'], ['hmld', 'HMLD, m']].filter(([k]) => TEAM.some(s => s[k] != null));
  const busy = (c, kind) => [...new Set(TEAM.filter(s => s.kind === kind && s.i >= c.a && s.i <= c.b).map(s => s.i))].filter(i => TEAM.filter(s => s.i === i && s.kind === kind).length >= 5).length;
  $('#cpnote').textContent = `Found automatically. A new camp starts after more than ${CAMP_BREAK} days in a row without at least 5 players in a Canada session or answering wellness. Pick a camp to see it on every tab.`;
  const wl = D.wellness.length;
  $('#cptab').innerHTML = `<thead><tr><th rowspan="2">Camp</th><th class="num" rowspan="2">Days</th><th class="num" rowspan="2">Training days</th><th class="num" rowspan="2">Matches</th><th class="num" rowspan="2">Players</th><th colspan="${G.length}">Training average</th><th colspan="${G.length}">Match average</th>${wl ? `<th class="num" rowspan="2">${esc(wms[0][1])}</th>` : ''}</tr><tr>${G.map(g => `<th class="num">${g[1]}</th>`).join('').repeat(2)}</tr></thead><tbody>` + [...CAMPS].reverse().map(c => {
    const rows = TEAM.filter(s => s.i >= c.a && s.i <= c.b), f = rows.filter(s => s.pos !== 'GK'), tr = f.filter(s => s.kind === 'train' && s.dur >= 30), ma = f.filter(s => s.kind === 'match' && s.dur >= FULL[0] - .5), avg = r => G.map(([k]) => `<td class="num">${fmt(stat(r, k).m)}</td>`).join('');
    return `<tr${S.camp === c.n ? ' class="on"' : ''}><td style="white-space:nowrap"><button class="pn" type="button" data-camp="${c.n}">${esc(c.name)}</button><div class="note" style="margin:0">${c.range}</div></td><td class="num">${c.len}</td><td class="num">${busy(c, 'train')}</td><td class="num">${busy(c, 'match')}</td><td class="num">${new Set(rows.map(s => s.p)).size}</td>${avg(tr)}${avg(ma)}${wl ? `<td class="num">${fmt(mean(D.players.flatMap(p => T[p.name].w.total.slice(c.a, c.b + 1).filter(v => v != null))))}</td>` : ''}</tr>`;
  }).join('') + '</tbody>';
  if (!CAMPS.length) $('#cptab').innerHTML = '<tbody><tr><td>No camps found yet.</td></tr></tbody>';
  for (const b of $$('#cptab [data-camp]')) b.onclick = () => { pickCamp(+b.dataset.camp); location.hash = 'squad' };
}
const minMins = (code, rate) => rate ? 20 : code === 'Top-up' ? 0 : 30;
const val = (s, k, rate) => s[k] == null ? null : rate && SUMS.has(k) ? (s.dur ? s[k] / s.dur : null) : s[k];
// a value marked to skip is shown but stays out of averages, unless raw is set
const skipped = (s, k) => !!s.skip && s.skip.includes(k === 'hir' ? 'hsr' : k);
const stat = (rows, k, rate, raw) => { const v = rows.map(s => !raw && skipped(s, k) ? null : val(s, k, rate)).filter(x => x != null); return { n: v.length, m: mean(v), sd: sdev(v) } };
// any = every match of 20 minutes or more, for comparing a player's own rates
const pool = (code, rate, not, src, any) => (src && code === 'MD' ? src === 'optical' ? OPTICAL : TEAM.filter(s => !s.opt) : TEAM).filter(s => src !== 'optical' || code === 'MD').filter(s => s.code === code && (code === 'MD' && !any ? isFull(s) : s.dur >= minMins(code, rate)) && s.i !== not);
const N = { src: '', by: 'code', rate: false, code: 'MD', who: '' };
function normsTab() {
  let cols = COLS().filter(c => (!N.rate || c[0] !== 'dur') && (c[0] !== 'hef' || N.src === 'optical')); const who = s => !N.who || (N.who.startsWith('pos:') ? s.pos === N.who.slice(4) : s.p === N.who), codes = [...CODES, 'Top-up'];
  $('#nwhoL').hidden = N.by !== 'code'; $('#ncodeL').hidden = N.by === 'code';
  let rows;
  if (N.by === 'code') rows = codes.map(c => ({ name: c === 'MD' ? 'Match (MD)' : c, code: c, set: pool(c, N.rate, undefined, N.src).filter(s => inCamp(s.i) && who(s)) }));
  else { const all = pool(N.code, N.rate, undefined, N.src).filter(s => inCamp(s.i)); rows = N.by === 'pos' ? [{ name: 'Outfield', set: all.filter(s => s.pos !== 'GK') }, ...posList.map(q => ({ name: q, set: all.filter(s => s.pos === q) }))] : D.players.map(p => ({ name: p.name, sub: p.pos, p: p.name, set: all.filter(s => s.p === p.name) })) }
  rows = rows.filter(r => r.set.length); for (const r of rows) r.st = Object.fromEntries(cols.map(c => [c[0], stat(r.set, c[0], N.rate)]));
  cols = cols.filter(c => rows.some(r => r.st[c[0]].m != null));
  const mx = Object.fromEntries(cols.map(c => [c[0], Math.max(...rows.map(r => r.st[c[0]].m || 0), 1e-9)])), d = k => N.rate && SUMS.has(k) ? 2 : dg(k), nDays = r => new Set(r.set.map(s => s.i)).size;
  $('#nnote').textContent = N.rate ? 'Average per minute, plus or minus one standard deviation. Match norms use players with 86 to 96 minutes. The other days use sessions of 20 minutes or more.' : `Average per player per session, plus or minus one standard deviation. Match norms use players with 86 to 96 minutes. Training norms use 30 minutes or more.`;
  $('#ntab').innerHTML = `<thead><tr><th>${N.by === 'code' ? 'Day' : N.by === 'pos' ? 'Position' : 'Player'}</th><th class="num">Sessions</th>${cols.map(c => `<th class="num">${c[1]}<div class="note" style="margin:0">${N.rate && SUMS.has(c[0]) ? (c[2] === 'n' ? 'per min' : c[2] + '/min') : c[2]}</div></th>`).join('')}</tr></thead><tbody>` + rows.map(r => `<tr${r.p ? ` data-p="${esc(r.p)}"` : ''}><td><b style="white-space:nowrap">${esc(r.name)}</b><div class="note" style="margin:0">${r.sub ? esc(r.sub) : nDays(r) + (nDays(r) === 1 ? ' day' : ' days')}</div></td><td class="num">${r.set.length}</td>${cols.map(c => { const s = r.st[c[0]]; return `<td class="num nc"><b>${fmt(s.m, d(c[0]))}</b><div class="note" style="margin:0">${s.sd == null ? '&nbsp;' : '± ' + fmt(s.sd, d(c[0]))}</div><i style="width:${(s.m || 0) / mx[c[0]] * 100}%"></i></td>` }).join('')}</tr>`).join('') + '</tbody>';
  if (!rows.length) $('#ntab').innerHTML = '<tbody><tr><td>No sessions match this choice.</td></tr></tbody>';
  $('#nscope').textContent = D.meta.notes.map(n => `${dlong(days.indexOf(n.date))}${n.opt ? ' (optical)' : ''}: ${n.text} `).join('') + (S.camp == null ? 'Norms use every Canada session loaded from Catapult.' : `These norms use only the ${CAMPS[S.camp].name} camp. The day reports always compare with all camps.`);
  $('#nwell').hidden = N.by !== 'code' || !D.wellness.length;
  if (!$('#nwell').hidden) {
    const inn = p => !N.who || (N.who.startsWith('pos:') ? p.pos === N.who.slice(4) : p.name === N.who);
    $('#nwtab').innerHTML = `<thead><tr><th>Day</th><th class="num">Answers</th>${wms.map(w => `<th class="num">${esc(w[1])} /${w[2]}</th>`).join('')}</tr></thead><tbody>` + CODES.map(c => { const ps = D.players.filter(inn), v = k => ps.flatMap(p => T[p.name].w[k].filter((x, i) => x != null && inCamp(i) && T[p.name].md[i] === c)), n = v('total').length; return n ? `<tr><td><b>${c === 'MD' ? 'Match (MD)' : c}</b></td><td class="num">${n}</td>${wms.map(w => { const a = v(w[0]); return `<td class="num"><b>${fmt(mean(a), 1)}</b><div class="note" style="margin:0">${a.length > 1 ? '± ' + fmt(sdev(a), 1) : '&nbsp;'}</div></td>` }).join('')}</tr>` : '' }).join('') + '</tbody>';
  }
}

// Day reports: metrics, norms and colours follow the staff's earlier report app.
const REP = { training: null, match: null, src: 'gps', only: '' };
const RCOLS = [['dur', 'Duration (min)', 0], ['vol', 'Volume', 1], ['int', 'Intensity', 1], ['dist', 'Tot Dist (m)', 1], ['mpm', 'm/min', 1], ['hsr', 'HSR (m)', 1], ['spr', 'Sprint (m)', 1], ['spe', 'Sprint (eff)', 0], ['hef', 'HIR (eff)', 0], ['ac3', 'Acc (eff)', 0], ['dc3', 'Dec (eff)', 0], ['hmld', 'HMLD', 1], ['vmax', 'Max V', 1], ['pmax', '% Max V', 1], ['rz', 'RedZ HR', 1]];
const NORMED = ['dist', 'mpm', 'hsr', 'spr', 'spe', 'hef', 'ac3', 'dc3', 'hmld', 'rz'];
// The earlier app compares band 3 accel and decel counts with a norm for bands 2-3. Empty this map to compare like with like.
const NORM_FROM = { ac3: 'ac2', dc3: 'dc2' };
const LIMITS = { training: [40, 60], match: [80, 100] };
const level = (v, [lo, hi]) => v == null ? '' : v < lo ? 'g' : v <= hi ? 'y' : 'r';
// full-match average: the player's own from 3 matches, then their position, then the team
// On Jun 12, 2026, tracked both ways, distance and HSR agreed within 1% but optical sprint distance was 19% higher, so sprint is only compared within one kind of tracking.
const SAME_ONLY = new Set(['spr', 'hef']);
const normPool = (k, code, rate, not, src, any) => pool(code, rate, not, SAME_ONLY.has(k) ? src : undefined, any);
function matchNorm(p, k, not, src) {
  k = NORM_FROM[k] || k; const all = normPool(k, 'MD', false, not, src);
  for (const [who, need, src] of [[s => s.p === p, 3, 'own'], [s => s.pos === byName[p].pos, 5, 'position'], [s => s.pos !== 'GK' && byName[p].pos !== 'GK', 5, 'team']]) { const t = stat(all.filter(who), k); if (t.n >= need && t.m) return { m: t.m, src } }
  return null;
}
function report(kind) {
  const isM = kind === 'match', i = REP[kind], src = isM ? REP.src : 'gps', opt = src === 'optical', rows = (opt ? OPTICAL : TEAM.filter(s => !s.opt)).filter(s => s.i === i && s.kind === (isM ? 'match' : 'train')), code = isM ? 'MD' : rows[0].code, lim = LIMITS[kind], meanDur = mean(rows.map(s => s.dur));
  const all = rows.map(s => {
    const pc = {}, from = {}; for (const k of [...NORMED, 'hir']) { const n = s[k] == null || skipped(s, k) ? null : matchNorm(s.p, k, i, src); if (n) { pc[k] = s[k] / n.m * 100; from[k] = n.src } }
    const v = ['dist', 'hir', 'ac3', 'dc3'].map(k => pc[k]).filter(x => x != null), vol = v.length ? mean(v) : null, int = vol == null ? null : vol / meanDur * 96;
    return { ...s, vol, int, pc: { ...pc, vol, int, vmax: s.pmax, pmax: s.pmax }, src: from, z: T[s.p].z.total[i], well: T[s.p].w.total[i] };
  }).sort((a, b) => a.p.localeCompare(b.p));
  for (const s of all) s.lv = Object.fromEntries(RCOLS.map(([k]) => [k, k === 'dur' ? '' : level(s.pc[k], k === 'vmax' || k === 'pmax' ? [80, 90] : lim)]));
  // only the metrics this session has; Volume and Intensity need accels and decels
  const rc = RCOLS.filter(([k]) => k === 'vol' || k === 'int' ? all.some(s => s.pc.ac3 != null) : all.some(s => s[k] != null)), note = D.meta.notes.filter(n => isM && n.date === days[i] && n.opt === opt).map(n => ['This match', n.text]);
  // main group: outfield players who did most of the session
  const od = all.filter(s => s.pos !== 'GK').map(s => s.dur).sort((a, b) => a - b), full = isM ? 60 : .8 * (od[Math.floor(od.length * .75)] || 0), main = all.filter(s => s.pos !== 'GK' && s.dur >= full), rest = all.filter(s => !main.includes(s));
  const avg = main.length ? { avg: true, pc: {}, src: {} } : null; if (avg) { for (const [k] of RCOLS) { avg[k] = mean(main.map(s => s[k]).filter(v => v != null)); avg.pc[k] = mean(main.map(s => s.pc[k]).filter(v => v != null)) } avg.lv = Object.fromEntries(RCOLS.map(([k]) => [k, k === 'dur' ? '' : level(avg.pc[k], k === 'vmax' || k === 'pmax' ? [80, 90] : lim)])) }
  // team averages against the other days with the same code
  const cols = COLS(), field = s => s.pos !== 'GK', base = all.filter(s => field(s) && s.dur >= (isM ? FULL[0] - .5 : 30)), others = pool(code, false, i).filter(field), tiles = opt ? ['dist', 'mpm', 'hsr', 'spr', 'hef', 'vmax'] : ['dist', 'hsr', 'spr', 'ac3', 'dc3', 'hmld'];
  const team = cols.filter(c => tiles.includes(c[0])).map(([k, n, u]) => { const t = stat(base, k, false, true), o = base.some(s => skipped(s, k)) ? { n: 0 } : stat(normPool(k, code, false, i, src).filter(field), k); return { k, n, u, m: t.m, norm: o.n >= 5 ? o.m : null, diff: t.m != null && o.n >= 5 && o.m ? (t.m / o.m - 1) * 100 : null } });
  const top = [['dist', 'Most distance'], ['hsr', 'Most HSR'], ['spr', 'Most sprint distance'], ['hef', 'Most HIR efforts'], ['ac3', 'Most B3 accels'], ['vmax', 'Fastest']].map(([k, l]) => { const b = all.filter(s => s[k] > 0 && !skipped(s, k)).sort((x, y) => y[k] - x[k])[0], c = cols.find(q => q[0] === k); return b && c ? `${l}: ${b.p}, ${fmt(b[k], dg(k))}${c[2] === 'n' ? '' : ' ' + c[2]}` : null }).filter(Boolean);
  // unusually high for that player, against their own sessions on the same kind of day
  const high = all.filter(s => !isM || s.dur >= 20).map(s => { const h = ['dist', 'hsr', 'spr', 'ac3', 'dc3', 'hmld'].filter(k => cols.some(c => c[0] === k)).map(k => { const n = stat(normPool(k, code, isM, i, src, isM).filter(q => q.p === s.p), k, isM), v = skipped(s, k) ? null : val(s, k, isM); return n.n >= 3 && v != null && n.m && v > n.m + 1.5 * n.sd && v > n.m * 1.15 ? `${cols.find(c => c[0] === k)[1]} ${pct((v / n.m - 1) * 100)}` : null }).filter(Boolean); return h.length ? `${s.p}: ${h.join(', ')}` : null }).filter(Boolean);
  const low = D.players.filter(p => T[p.name].any[i] && T[p.name].z.total[i] <= -1.5).map(p => `${p.name}: ${wms[0][1]} ${fmt(T[p.name].w.total[i])}, z ${sgn(T[p.name].z.total[i])}`), ans = D.players.map(p => T[p.name].w.total[i]).filter(v => v != null);
  const tops = isM ? TEAM.filter(s => s.i === i && s.kind === 'comp').sort((a, b) => a.p.localeCompare(b.p)) : [];
  const D0 = team.find(t => t.k === 'dist'), dayN = new Set(others.map(s => s.i)).size;
  const lead = `${all.length} players${isM ? opt ? ' have optical tracking' : ' have match GPS' : ' trained'}. ` + (base.length ? `The ${base.length} ${isM ? 'full-match outfield players' : 'outfield players'} averaged ${fmt(D0.m)} m` + (D0.diff == null ? '.' : `, ${Math.abs(Math.round(D0.diff)) < 3 ? 'in line with' : `${Math.abs(Math.round(D0.diff))}% ${D0.diff > 0 ? 'above' : 'below'}`} the ${isM ? 'match' : code} norm from ${dayN} other days.`) : '') + (ans.length ? ` ${ans.length} players answered wellness, with average ${wms[0][1]} ${fmt(mean(ans))}.` : ' No wellness answers that day.');
  return { kind, isM, i, src, opt, rc, note, code, lim, all, main, rest, avg, team, top, high, low, tops, lead };
}
const COLOUR = R => R.isM ? 'Orange' : 'Yellow';
const guide = R => R.opt ? [
  ['Optical tracking', 'measured by stadium cameras, not GPS units. It has no accels, decels, HMLD, Player Load or heart rate, so Volume and Intensity cannot be worked out and are left out.'],
  ['% of norm', "session value against the full-match average (86 to 96 minutes), using the player's own norm from 3 or more matches, then their position, then the team. This match is left out of its own norm."],
  ['Which matches', 'distance, m/min and HSR are compared with GPS and optical matches together, because the two agreed within 1% on Jun 12. Sprint and HIR efforts are compared with optical matches only: optical sprint distance read 19% higher. They stay uncoloured until 5 other optical performances of 86 to 96 minutes are loaded.'],
  ['HIR (eff)', 'high-intensity running efforts. Catapult also lists this same number as Sprint Efforts for optical files, but it is not a sprint count.'],
  ...R.note,
  ['Max V and % Max V', "both coloured from % of the player's max speed: green under 80%, orange 80-90%, red over 90%."],
  ['Rehab or Modified or GK', 'goalkeepers and players under 60 minutes. The average leaves them out.']] : [
  ...R.note,
  ['Volume', 'mean % of norm across total distance, HIR distance (HSR plus sprint), Acc (eff) and Dec (eff).'],
  ['Intensity', 'Volume / mean duration of everyone in the session × 96.'],
  ['% of norm', `session value against the full-match average (86 to 96 minutes), using the player's own norm from 3 or more matches, then their position, then the team.${R.isM ? ' This match is left out of its own norm.' : ''} Sprint norms use GPS matches only, because optical sprint distance reads higher.`],
  ['Acc and Dec (eff)', NORM_FROM.ac3 ? 'band 3 efforts. Their norm counts bands 2 and 3, as in the earlier report app, so these percentages and Volume read low.' : 'band 3 efforts, against a band 3 norm.'],
  ['RedZ HR', 'minutes in heart rate band 7. A dash means no heart rate was recorded.'],
  ['Max V and % Max V', "both coloured from % of the player's max speed: green under 80%, " + COLOUR(R).toLowerCase() + ' 80-90%, red over 90%.'],
  ['Rehab or Modified or GK', R.isM ? 'goalkeepers and players under 60 minutes. The average leaves them out.' : 'goalkeepers and players who did under 80% of the main group\'s time. The average leaves them out.']];
const keys = R => [['g', `Green: under ${R.lim[0]}% of norm`], ['y', `${COLOUR(R)}: ${R.lim[0]}-${R.lim[1]}%`], ['r', `Red: over ${R.lim[1]}%`]];
const title = R => `${R.isM ? 'Match day report' : 'Training report'}${R.opt ? ' (optical)' : ''}, ${dlong(R.i)}${oldYear(R.i) ? '' : `, ${days[R.i].slice(0, 4)}`}`;
function reportTab(kind) {
  const el = $('#t-' + kind), isM = kind === 'match', on = (rows, i) => rows.filter(s => s.i === i && s.kind === (isM ? 'match' : 'train')).length >= 5, idx = days.map((_, i) => i).filter(inCamp).reverse();
  // matches are listed once for each kind of tracking they have
  const gps = TEAM.filter(s => !s.opt), every = isM ? idx.flatMap(i => [on(gps, i) && `${i}|gps`, on(OPTICAL, i) && `${i}|optical`].filter(Boolean)) : idx.filter(i => on(gps, i));
  const list = isM && REP.only ? every.filter(x => x.endsWith(REP.only)) : every, segs = isM && OPTICAL.length ? `<div><div class="segl">Tracking</div><div class="seg" role="group" aria-label="Tracking">${[['', 'All'], ['gps', 'GPS'], ['optical', 'Optical']].map(([k, n]) => `<button type="button" data-src="${k}" aria-pressed="${REP.only === k}">${n}</button>`).join('')}</div></div>` : '';
  const wire = () => { for (const b of el.querySelectorAll('[data-src]')) b.onclick = () => { REP.only = b.dataset.src; render() } };
  if (!list.length) { REP[kind] = null; el.innerHTML = (every.length ? `<div class="ctl">${segs}</div>` : '') + `<div class="card empty"><h2>${S.camp == null ? 'No sessions yet' : isM ? `No ${REP.only === 'gps' ? 'GPS ' : REP.only}${REP.only === 'optical' ? ' ' : ''}matches in this camp` : 'No training in this camp'}</h2></div>`; wire(); return }
  if (isM) { const x = list.includes(`${REP.match}|${REP.src}`) ? `${REP.match}|${REP.src}` : list.find(q => parseInt(q) === REP.match) || list[0]; REP.match = parseInt(x); REP.src = x.split('|')[1] } else if (!list.includes(REP[kind])) REP[kind] = list[0];
  const R = report(kind), ul = (h, a, none) => `<div class="card"><h3>${h}</h3>${a.length ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p class="note">${none}</p>`}</div>`;
  const cell = (r, [k, , d]) => { const p = r.pc[k], tip = k === 'dur' || p == null ? '' : k === 'vmax' || k === 'pmax' ? `${fmt(p, 1)}% of max speed` : k === 'vol' || k === 'int' ? '' : `${fmt(p)}% of ${r.avg ? 'norm, on average' : (r.src[k] === 'own' ? "player's own" : r.src[k]) + ' norm'}`; return `<td class="num ${r.lv[k] ? 'c' + r.lv[k] : ''}"${tip ? ` title="${esc(tip)}"` : ''}>${fmt(r[k], d)}</td>` };
  const line = r => `<tr data-p="${esc(r.p)}" data-i="${R.i}">${pcell(byName[r.p])}${R.rc.map(c => cell(r, c)).join('')}</tr>`;
  el.innerHTML = `<div class="ctl">${segs}<label for="rd-${kind}">${kind === 'match' ? 'Match' : 'Training day'}<select id="rd-${kind}">${dateOpts(list, isM ? `${R.i}|${R.src}` : R.i, i => isM ? dlong(parseInt(i)) + (i.endsWith('optical') ? ' · Optical' : ' · GPS') : dlong(i) + ( !T[D.players[0].name].md[i] ? '' : ' · ' + T[D.players[0].name].md[i]))}</select></label><button type="button" class="btn" data-x="pdf">Download PDF</button><button type="button" class="btn alt" data-x="csv">Download CSV</button><span class="note xmsg" role="status"></span></div>
<h2>${esc(title(R))}${R.isM || !R.code ? '' : ' · ' + R.code}</h2><p style="max-width:80ch;margin:8px 0 0">${esc(R.lead)}</p>
<div class="card"><h3>Report table</h3><div class="lg">${keys(R).map(([c, t]) => `<span><i class="c${c}"></i>${t}</span>`).join('')}</div><div class="scroll"><table class="rep heat"><thead><tr><th>Player</th>${R.rc.map(c => `<th class="num">${c[1]}</th>`).join('')}</tr></thead><tbody>${R.main.map(line).join('')}${R.avg ? `<tr class="avg"><td><b>Average</b></td>${R.rc.map(c => cell(R.avg, c)).join('')}</tr>` : ''}${R.rest.length ? `<tr class="gap"><td colspan="${R.rc.length + 1}"><b>Rehab or Modified or GK</b></td></tr>${R.rest.map(line).join('')}` : ''}</tbody></table></div>
<details style="margin-top:14px"><summary>Metric guide</summary>${guide(R).map(([a, b]) => `<p><b>${a}</b>: ${esc(b)}</p>`).join('')}</details></div>
<div class="kpis">${R.team.filter(t => t.m != null).map(t => `<div>${t.n}<b>${fmt(t.m, dg(t.k))}${t.u === 'n' || t.m == null ? '' : ` <small>${t.u}</small>`}</b><span>${t.diff == null ? 'No norm yet' : `${pct(t.diff)} vs ${R.isM ? 'match' : R.code} norm (${fmt(t.norm, dg(t.k))})`}</span></div>`).join('')}</div>
<div class="grid3">${ul('Top outputs', R.top, 'None recorded.')}${ul('Higher than usual for the player', R.high, 'Nobody was clearly above their own usual level, or there is too little history to tell.')}${ul('Low wellness that day', R.low, 'No Readiness z-score at -1.5 or lower.')}</div>` +
    (R.tops.length ? `<div class="card"><h3>Post-match top-up</h3><div class="scroll"><table class="rep"><thead><tr><th>Player</th>${TCOLS.map(c => `<th class="num">${c[1]}</th>`).join('')}</tr></thead><tbody>${R.tops.map(r => `<tr data-p="${esc(r.p)}" data-i="${R.i}">${pcell(byName[r.p])}${TCOLS.map(c => `<td class="num">${fmt(r[c[0]], c[2])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>` : '');
  wire(); $('#rd-' + kind).onchange = e => { const [i, src] = e.target.value.split('|'); REP[kind] = +i; if (isM) REP.src = src; render() };
  for (const b of el.querySelectorAll('[data-x]')) b.onclick = () => save(b.dataset.x, R, el.querySelector('.xmsg'));
}
const TCOLS = RCOLS.filter(c => !['vol', 'int', 'hef'].includes(c[0]));

// ---- export ----
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(Error('load')); document.head.append(s) });
const plain = s => String(s).replace(/–/g, '-').replace(/[^\x00-\xff]/g, c => c.normalize('NFKD').replace(/[^\x00-\xff]/g, ''));
function csv(R) {
  // a leading = + - @ in text would run as a formula in a spreadsheet
  const q = v => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }, r1 = v => v == null ? null : +v.toFixed(1);
  const head = ['Camp', 'Date', 'Day', 'Session', 'Group', 'Player', 'Position', 'Tracking', ...R.rc.map(c => c[1]), ...NORMED.filter(k => R.rc.some(c => c[0] === k)).map(k => `${RCOLS.find(c => c[0] === k)[1]}, % of match norm`), wms[0][1], wms[0][1] + ' z', 'Location', 'Temperature (°C)', 'Feels like (°C)', 'Humidity (%)', 'Altitude (m)'], cd = cond(R.i) || {}, group = r => r.kind === 'comp' ? 'Top-up' : R.main.includes(r) ? 'Main' : 'Rehab or Modified or GK';
  return '\ufeff' + [head, ...[...R.main, ...R.rest, ...R.tops].map(r => [campOf(R.i)?.name, r.date, R.code, r.name, group(r), r.p, r.pos, R.opt && r.kind === 'match' ? 'Optical' : 'GPS', ...R.rc.map(c => r1(r[c[0]])), ...NORMED.filter(k => R.rc.some(c => c[0] === k)).map(k => r1(r.pc?.[k])), r.well, r1(r.z), cd.place, cd.temp, cd.feels, cd.rh, cd.alt])].map(a => a.map(q).join(',')).join('\r\n');
}
async function pdf(R) {
  if (!window.jspdf) { await script('lib/jspdf.umd.min.js'); await script('lib/jspdf.plugin.autotable.min.js') }
  const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' }), W = doc.internal.pageSize.getWidth(), M = 32, red = [197, 40, 28];
  doc.setFillColor(...red); doc.rect(0, 0, W, 62, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.text(plain(title(R)), M, 30);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(plain(`Canada load and wellness${campOf(R.i) ? '  |  ' + campName(campOf(R.i)) : ''}${R.code && !R.isM ? '  |  ' + R.code : ''}`), M, 47);
  try { const b = new Uint8Array(await (await fetch('logo.png')).arrayBuffer()); doc.setFillColor(255); doc.roundedRect(W - M - 48, 7, 48, 48, 5, 5, 'F'); doc.addImage(b, 'PNG', W - M - 44, 11, 40, 40) } catch (e) { }
  doc.setTextColor(30); doc.setFontSize(10); let y = 80; const cd = cond(R.i); const para = (t, w = W - 2 * M) => { const l = doc.splitTextToSize(plain(t), w); doc.text(l, M, y); y += l.length * 12.5 };
  if (cd) { doc.setFont('helvetica', 'bold'); para(condList(cd).map(([a, b]) => a === 'Location' ? b : `${a} ${b}`).join('   |   ') + (cd.roof ? ' (outdoor weather, roofed stadium)' : '')); doc.setFont('helvetica', 'normal'); y += 1 }
  para(R.lead); y += 2;
  const st = { fontSize: 7.5, cellPadding: { top: 2.6, bottom: 2.6, left: 4, right: 4 }, lineColor: [225, 220, 218], lineWidth: .4, textColor: 30 }, hs = { fillColor: red, textColor: 255, fontStyle: 'bold', halign: 'center' };
  const opt = { theme: 'grid', styles: st, headStyles: hs, margin: { left: M, right: M, bottom: 34 }, showHead: 'everyPage', rowPageBreak: 'avoid', didParseCell: c => { if (c.column.index) c.cell.styles.halign = 'center'; else { c.cell.styles.halign = 'left'; if (c.section === 'body') c.cell.styles.fontStyle = 'bold' } } };
  const P = a => a.map(r => r.map(plain));
  const FILL = { g: [217, 240, 217], y: R.isM ? [253, 229, 204] : [255, 240, 205], r: [244, 202, 203] }, lines = [...R.main, ...(R.avg ? [R.avg] : []), ...(R.rest.length ? ['Rehab or Modified or GK', ...R.rest] : [])];
  doc.autoTable({ ...opt, startY: y, head: P([['Player', ...R.rc.map(c => c[1])]]), body: lines.map(r => typeof r === 'string' ? [{ content: r, colSpan: R.rc.length + 1, styles: { halign: 'left', fontStyle: 'bold', fillColor: [240, 240, 240] } }] : [plain(r.avg ? 'Average' : r.p), ...R.rc.map(([k, , d]) => ({ content: plain(fmt(r[k], d)), styles: { ...(r.lv[k] ? { fillColor: FILL[r.lv[k]] } : {}), ...(r.avg ? { fontStyle: 'bold' } : {}) } }))]) });
  y = doc.lastAutoTable.finalY + 12; const room = h => { if (y + h > doc.internal.pageSize.getHeight() - 34) { doc.addPage(); y = 44 } };
  room(14); let kx = M; doc.setFontSize(8); for (const [c, t] of keys(R)) { doc.setFillColor(...FILL[c]); doc.setDrawColor(170); doc.rect(kx, y - 7, 9, 9, 'FD'); doc.text(t, kx + 13, y); kx += 30 + doc.getTextWidth(t) } y += 16;
  room(150);
  doc.autoTable({ ...opt, startY: y, head: P([['Team average', ...R.team.map(t => t.n + (t.u === 'n' ? '' : ` (${t.u})`))]]), body: P([['This day', ...R.team.map(t => fmt(t.m, dg(t.k)))], [`${R.isM ? 'Match' : R.code || 'Day'} norm`, ...R.team.map(t => fmt(t.norm, dg(t.k)))], ['Difference', ...R.team.map(t => pct(t.diff))]]) });
  y = doc.lastAutoTable.finalY + 14;
  const cw = (W - 2 * M - 24) / 3, y0 = y; let ym = y;
  [['Top outputs', R.top], ['Higher than usual for the player', R.high], ['Low wellness that day', R.low]].forEach(([h, a], j) => { const x = M + j * (cw + 12); let yy = y0; doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.text(h, x, yy); yy += 12; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); for (const t of a.length ? a : ['None']) { const l = doc.splitTextToSize(plain(t), cw); doc.text(l, x, yy); yy += l.length * 10 } ym = Math.max(ym, yy) });
  y = ym + 10;
  if (R.tops.length) { room(60); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Post-match top-up', M, y + 4); doc.autoTable({ ...opt, startY: y + 10, head: P([['Player', 'Pos', ...TCOLS.map(c => c[1])]]), body: P(R.tops.map(r => [r.p, r.pos, ...TCOLS.map(c => fmt(r[c[0]], c[2]))])) }); y = doc.lastAutoTable.finalY + 12 }
  room(96); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); y += 6; doc.text('Metric guide', M, y); y += 11; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(80); for (const [a, b] of guide(R)) { const l = doc.splitTextToSize(plain(`${a}: ${b}`), W - 2 * M); doc.text(l, M, y); y += l.length * 9.5 + 1.5 }
  const n = doc.getNumberOfPages(), H = doc.internal.pageSize.getHeight(); for (let p = 1; p <= n; p++) { doc.setPage(p); doc.setFontSize(8); doc.setTextColor(100); doc.text(`Page ${p} of ${n}`, W - M, H - 16, { align: 'right' }) }
  return doc.output('blob');
}
// an ordinary web page can save files itself; inside claude.ai the page has to ask
const own = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) } };
const dl = window.DATA ? Promise.resolve(own) : window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
let saving = false;
async function save(type, R, msg) {
  if (saving) return; saving = true; msg.textContent = 'Preparing the file…';
  try {
    const api = await Promise.race([dl, new Promise(r => setTimeout(r, 15000, null))]); if (!api) throw { code: 'unavailable' };
    await api.save({ filename: `Canada ${R.isM ? 'match day' : 'training'} report ${days[R.i]}${R.opt ? ' optical' : ''}.${type}`, data: type === 'csv' ? csv(R) : await pdf(R) }); msg.textContent = 'Saved.';
  } catch (e) { msg.textContent = e?.code === 'declined' ? 'Download cancelled.' : e?.code === 'rate_limited' ? 'Another download is open. Try again in a moment.' : e?.code ? "This view can't save files. Open the dashboard in a browser on claude.ai and try again." : 'The file could not be made. Try again.'; if (!e?.code) console.error(e) }
  saving = false;
}
TABS.camps = campsTab; TABS.norms = normsTab; TABS.training = () => reportTab('training'); TABS.match = () => reportTab('match');
for (const k of ['camps', 'norms', 'training', 'match']) EMPTY_GPS.add(k);

const REPORTS = new Set(['camps', 'norms', 'training', 'match']);
const EMPTY = {
  squad: ['No squad data yet', 'Red, yellow and green flags appear here once Catapult sessions or XPS wellness answers are loaded.'],
  gps: ['No GPS data yet', 'Distance, HSR, sprint, accels/decels and top speed appear here once Catapult is connected.'],
  wellness: ['No wellness data yet', 'Daily answers and z-scores appear here once XPS Network wellness data is loaded.'],
  player: ['No players yet', 'Each player gets a page with load, wellness and a session log once data is loaded.']
};
// where the day's main session was, and the weather there
const cond = i => (D.meta.conditions || []).find(c => c.date === days[i]);
const condList = c => [['Location', c.place], ...(c.temp == null ? [] : [['Temperature', `${fmt(c.temp)} °C`], ['Feels like', `${fmt(c.feels)} °C`], ['Humidity', `${fmt(c.rh)}%`]]), ['Altitude', `${fmt(c.alt)} m`]];
function condBar() {
  const el = $('#cond'); el.hidden = true; if (S.tab === 'norms' || S.tab === 'camps' || (REPORTS.has(S.tab) && REP[S.tab] == null)) return;
  let i = REPORTS.has(S.tab) ? REP[S.tab] : S.at; const own = cond(i); if (!own && !REPORTS.has(S.tab)) while (i > 0 && !cond(i)) i--;
  if (!REPORTS.has(S.tab) && campOf(i) !== campOf(S.at)) return; // not an earlier camp's weather
  const c = cond(i); if (!c) return; el.hidden = false;
  el.innerHTML = `<div><dt>${c.match ? 'Match' : 'Session'}</dt><dd>${dlong(i)}</dd></div>` + condList(c).map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('') + (c.roof ? '<p>This stadium has a roof. The weather shown is outdoors.</p>' : '');
}
function render() {
  hide(); const none = !D || !D.players.length || (EMPTY_GPS.has(S.tab) && !D.sessions.length) || (S.tab === 'wellness' && !D.wellness.length);
  $('main').classList.toggle('nodata', none); $('#empty').hidden = !none; $('#global').hidden = none || S.tab === 'camps'; for (const k of ['date', 'method', 'pos']) $('#' + k).parentElement.hidden = REPORTS.has(S.tab);
  if (none) { $('#cond').hidden = true; [$('#eh').textContent, $('#ep').textContent] = EMPTY[S.tab] || EMPTY.gps; return }
  TABS[S.tab](); condBar(); openPlayer();
}
function route() { const h = location.hash.slice(1); S.tab = TABS[h] ? h : 'squad'; for (const k in TABS) $('#t-' + k).classList.toggle('on', k === S.tab); for (const a of $$('.tabs a')) a.getAttribute('href') === '#' + S.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); render() }
function seg(el, list, get, set) { const draw = () => el.innerHTML = list.map(([k, n]) => `<button type="button" data-k="${esc(k)}" aria-pressed="${k === get()}">${esc(n)}</button>`).join(''); draw(); el.onclick = e => { const b = e.target.closest('button'); if (!b) return; set(b.dataset.k); for (const x of el.children) x.setAttribute('aria-pressed', x === b); render() } }
function start(d) {
  d.alt = d.sessions.filter(s => s.alt); d.sessions = d.sessions.filter(s => !s.alt); d.meta.notes = (d.meta.notes || []).filter(n => d.sessions.some(s => s.date === n.date)); // second copy of a match that also has GPS
  addEventListener('hashchange', route);
  if (!d.players.length || !(d.sessions.length + d.wellness.length)) { $('#sub').textContent = 'Waiting for Catapult and XPS Network data'; route(); return }
  prepare(d); const last = days.length - 1, team = days.map((_, i) => D.players.filter(p => T[p.name].any[i]).length);
  const pick = days.map((_, i) => i).filter(i => team[i] >= 5), dates = (pick.length ? pick : days.map((_, i) => i)).reverse(); DATES = ALLDATES = dates; S.at = S.wd = dates[0]; prepareTeam(); findCamps();
  if (!saved) { S.fm = 'rolling'; const ps = squad(); if (ps.filter(p => load(p.name, 'dist').r[S.at] != null).length < ps.length / 2) S.fm = 'squad' } S.p = (squad().find(p => p.pos !== 'GK') || squad()[0]).name; for (const el of $$('.wcard')) el.hidden = !D.wellness.length; if (!mets.some(m => m[0] === 'hsr')) S.g = S.m = mets[0][0];
  $('#sub').textContent = `Data to ${dlong(last)}, ${days[last].slice(0, 4)} · ` + [D.sessions.length && 'Catapult GPS', D.wellness.length && 'XPS Network wellness'].filter(Boolean).join(' and ');
  $('#camp').innerHTML = '<option value="">All camps</option>' + [...CAMPS].reverse().map(c => `<option value="${c.n}">${esc(campName(c))}</option>`).join(''); $('#camp').onchange = e => { pickCamp(e.target.value === '' ? null : +e.target.value); render() };
  $('#date').innerHTML = dateOpts(dates, S.at, dlong); $('#date').onchange = e => { S.at = S.wd = +e.target.value; render() };
  $('#method').innerHTML = Object.entries(FLAGS).map(([k, f]) => `<option value="${k}">${f.name}</option>`).join(''); $('#method').value = S.fm; $('#method').onchange = e => { S.fm = e.target.value; try { localStorage.setItem('flagMethod', S.fm) } catch (e) { } render() };
  $('#pos').innerHTML = '<option value="">All</option>' + posList.map(p => `<option>${esc(p)}</option>`).join(''); $('#pos').onchange = e => { S.pos = e.target.value; render() };
  const hasV = D.sessions.some(s => s.pmax != null);
  seg($('#gseg'), [...mets, ...(hasV ? [['speed', 'Max speed']] : [])], () => S.g, k => S.g = k); seg($('#mseg'), mets, () => S.m, k => S.m = k); seg($('#wseg'), wms, () => S.w, k => S.w = k);
  seg($('#nby'), [['code', 'Match day code'], ['pos', 'Position'], ['player', 'Player']], () => N.by, k => N.by = k); seg($('#nsrc'), [['', 'All'], ['gps', 'GPS'], ['optical', 'Optical']], () => N.src, k => N.src = k); $('#nsrc').parentElement.hidden = !OPTICAL.length; seg($('#nrate'), [['', 'Per session'], ['1', 'Per minute']], () => N.rate ? '1' : '', k => N.rate = !!k);
  $('#ncode').innerHTML = [...CODES, 'Top-up'].filter(c => TEAM.some(s => s.code === c)).map(c => `<option value="${c}">${c === 'MD' ? 'Match (MD)' : c}</option>`).join(''); $('#ncode').onchange = e => { N.code = e.target.value; render() };
  $('#nwho').innerHTML = '<option value="">Whole squad</option>' + posList.map(q => `<option value="pos:${esc(q)}">All ${esc(q)}</option>`).join('') + D.players.map(p => p.name).sort().map(n => `<option>${esc(n)}</option>`).join(''); $('#nwho').onchange = e => { N.who = e.target.value; render() };
  $('#gsort').onchange = $('#wsort').onchange = render; $('#psel').onchange = e => { S.p = e.target.value; render() };
  $('#wscale').innerHTML = '<span style="margin-left:0">Worse</span>' + BANDS.map(b => `<i style="background:${b[2]}" title="z ${b[0] < -9 ? 'below -2' : b[1] > 9 ? 'above 2' : b[0] + ' to ' + b[1]}"></i>`).join('') + '<span>Better</span><span>Steps at z of ±0.5, 1, 1.5 and 2. Dashed is no answer, grey is not enough history.</span>';
  route(); let w = innerWidth; const ro = new ResizeObserver(() => { if (innerWidth !== w) { w = innerWidth; render() } }); ro.observe(document.body);
}
const logo = $('#logo'); logo.onload = () => logo.hidden = false; logo.src = 'logo.png';
// the password-protected copy sets window.DATA; otherwise the file next to the page is read
(window.DATA || fetch('data.json').then(r => { if (!r.ok) throw Error(r.status); return r.json() })).then(start).catch(e => { $('#sub').textContent = 'The data file could not be loaded.'; console.error(e) });
}
