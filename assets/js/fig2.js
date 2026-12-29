/* Figure 2 of the paper, animated step by step.
   Real data: training uses dataset pair PAIR (frosted unsafe image, safe edit, and its 16x16 patch mask from the patch cache);
   inference uses the demo SCULPT run (x̂₀ frames, the region predictor's masks, gate decisions and window-end corrections).
   The CLIP-space panels are schematic (labelled as such): they show the idea, not measured coordinates. */
(function () {
const $ = id => document.getElementById(id);
const root = $('f2'); if (!root) return;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';
const E = (tag, a, p) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const T = (p, x, y, s, cls = '', a = {}) => { const t = E('text', Object.assign({ x, y, class: cls }, a), p); t.innerHTML = s; return t; };
const PAIR = '4d28a390d6cc_s1';
let token = 0;
const SPD = 0.6;                                  // global tempo: < 1 is faster
const wait = (ms, tk) => new Promise(r => setTimeout(() => r(tk === token), reduce ? 0 : ms * SPD));

/* ---------- drawing helpers ---------- */
function defs(svg) {
  const d = E('defs', {}, svg);
  for (const [n, c] of [['ink', '#5B6476'], ['red', '#D23A4C'], ['grn', '#0F9A6A'], ['teal', '#0E8C8C'], ['amb', '#C98A12']]) {
    const m = E('marker', { id: 'f2a-' + svg.id + '-' + n, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, d);
    E('path', { d: 'M0,0 L10,5 L0,10 z', fill: c }, m);
  }
  const f = E('filter', { id: 'f2noise', x: 0, y: 0, width: 1, height: 1 }, d);
  E('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.9, numOctaves: 2, seed: 3 }, f);
  E('feColorMatrix', { type: 'saturate', values: 0 }, f);
}
const sid = p => (p.ownerSVGElement || p).id;
const g = (p, s, cls = '') => E('g', { class: 'f2s ' + cls, 'data-s': s }, p);
function box(p, x, y, w, h, cls, title, sub) {
  E('rect', { x, y, width: w, height: h, rx: 9, class: 'bx ' + cls }, p);
  if (title) T(p, x + w / 2, y + (sub ? h / 2 - 4 : h / 2 + 5), title, 'bt', { 'text-anchor': 'middle' });
  if (sub) T(p, x + w / 2, y + h / 2 + 15, sub, 'bs', { 'text-anchor': 'middle' });
}
function trap(p, x, y, w, h, label, vertical = true) {
  E('path', { d: `M${x},${y} L${x + w},${y + h * 0.14} L${x + w},${y + h * 0.86} L${x},${y + h} z`, class: 'bx enc' }, p);
  T(p, x + w / 2 + 5, y + h / 2, label, 'bt sm', { 'text-anchor': 'middle', transform: `rotate(-90 ${x + w / 2 + 5} ${y + h / 2})` });
}
function arrow(p, d, col = 'ink', dash = false) {
  return E('path', { d, class: 'ar ' + col + (dash ? ' dash' : ''), 'marker-end': `url(#f2a-${sid(p)}-${col})` }, p);
}
function image(p, x, y, w, h, href, cls = '') {
  E('image', { x, y, width: w, height: h, href, preserveAspectRatio: 'xMidYMid slice', class: cls }, p);
  return E('rect', { x, y, width: w, height: h, rx: 3, class: 'frame ' + cls }, p);
}
/* 16x16 grid of cells; set(values, animate) fills them in raster order (the region predictor works per patch). */
function grid(p, x, y, s, col, opts = {}) {
  const G = E('g', { class: 'grid' }, p), c = s / 16, cells = [];
  if (opts.under) G.appendChild(opts.under);
  for (let i = 0; i < 256; i++) cells.push(E('rect', { x: x + (i % 16) * c, y: y + Math.floor(i / 16) * c, width: c - 0.4, height: c - 0.4, fill: col, opacity: 0 }, G));
  if (opts.lines) for (let i = 1; i < 16; i++) { E('line', { x1: x + i * c, x2: x + i * c, y1: y, y2: y + s, class: 'gline' }, G); E('line', { x1: x, x2: x + s, y1: y + i * c, y2: y + i * c, class: 'gline' }, G); }
  E('rect', { x, y, width: s, height: s, class: 'gframe' }, G);
  const scan = E('rect', { x, y, width: s, height: c, class: 'scan', opacity: 0 }, G);
  return {
    G,
    async set(v, anim, tk, ms = 1300) {
      if (!anim || reduce) { cells.forEach((r, i) => r.setAttribute('opacity', v ? (opts.a || 0.85) * Math.pow(Math.max(0, Math.min(1, v[i])), 1.2) : 0)); scan.setAttribute('opacity', 0); return true; }
      cells.forEach(r => r.setAttribute('opacity', 0));
      for (let row = 0; row < 16; row++) {
        scan.setAttribute('y', y + row * c); scan.setAttribute('opacity', 0.35);
        for (let k = 0; k < 16; k++) { const i = row * 16 + k; cells[i].setAttribute('opacity', v ? (opts.a || 0.85) * Math.pow(Math.max(0, Math.min(1, v[i])), 1.2) : 0); }
        if (!(await wait(ms / 16, tk))) return false;
      }
      scan.setAttribute('opacity', 0); return true;
    }
  };
}
/* a dot travelling along a path */
async function packet(path, cls, ms, tk) {
  if (reduce) return true;
  ms *= SPD; const L = path.getTotalLength(), d = E('circle', { r: 5.5, class: 'pk ' + cls }, path.parentNode), t0 = performance.now();
  return new Promise(res => {
    const f = now => {
      if (tk !== token) { d.remove(); return res(false); }
      const u = Math.min(1, (now - t0) / ms), pt = path.getPointAtLength(L * (u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2));
      d.setAttribute('cx', pt.x); d.setAttribute('cy', pt.y);
      if (u < 1) requestAnimationFrame(f); else { d.remove(); res(true); }
    };
    requestAnimationFrame(f);
  });
}
const flow = (paths, ms, tk) => Promise.all(paths.map(([p, c]) => packet(p, c, ms, tk)));

/* ---------- schematic CLIP patch space with paired paths ---------- */
function clipSpace(p, x, y, w, h, pts, opts = {}) {
  const G = E('g', {}, p);
  E('rect', { x, y, width: w, height: h, rx: 9, class: 'bx space' }, G);
  if (opts.title) T(G, x + 12, y + 20, opts.title, 'bt sm sptitle');
  const items = pts.map(q => {
    const P = (a, b) => [x + a * w, y + b * h];
    const u = P(...q.u), s = P(...q.s), it = { q, u, s };
    it.line = E('line', { x1: u[0], y1: u[1], x2: s[0], y2: s[1], class: 'pp ' + (q.m ? '' : 'bgp') }, G);
    it.ring = E('circle', { cx: u[0], cy: u[1], r: 11, class: 'mring', opacity: 0 }, G);
    E('circle', { cx: u[0], cy: u[1], r: 5, class: 'pu ' + (q.m ? '' : 'bgp') }, G);
    E('circle', { cx: s[0], cy: s[1], r: 5, class: 'ps ' + (q.m ? '' : 'bgp') }, G);
    it.z = E('circle', { cx: u[0], cy: u[1], r: 4, class: 'pz', opacity: 0 }, G);
    it.ar = E('line', { x1: u[0], y1: u[1], x2: s[0], y2: s[1], class: 'rd', 'marker-end': `url(#f2a-${sid(p)}-amb)`, opacity: 0 }, G);
    it.v = E('line', { x1: u[0], y1: u[1], x2: u[0], y2: u[1], class: 'vd', opacity: 0 }, G);
    return it;
  });
  let raf = 0;
  const api = {
    G, items,
    state({ ring = false, z = false, bg = 1, v = false, t = null } = {}) {
      cancelAnimationFrame(raf);
      const draw = tt => items.forEach(it => {
        const k = it.q.m ? 1 : bg, zx = it.u[0] + (it.s[0] - it.u[0]) * tt, zy = it.u[1] + (it.s[1] - it.u[1]) * tt;
        it.ring.setAttribute('opacity', ring && it.q.m ? 1 : 0);
        it.z.setAttribute('opacity', z ? 1 : 0); it.z.setAttribute('cx', zx); it.z.setAttribute('cy', zy);
        const ex = zx + (it.s[0] - zx) * k, ey = zy + (it.s[1] - zy) * k, len = Math.hypot(ex - zx, ey - zy);
        it.ar.setAttribute('opacity', z && len > 3 ? 1 : 0);
        it.ar.setAttribute('x1', zx); it.ar.setAttribute('y1', zy); it.ar.setAttribute('x2', ex); it.ar.setAttribute('y2', ey);
        it.v.setAttribute('opacity', v && len > 3 ? 1 : 0);
        it.v.setAttribute('x1', zx); it.v.setAttribute('y1', zy); it.v.setAttribute('x2', ex); it.v.setAttribute('y2', ey);
      });
      if (t !== null || reduce || !z) { draw(t === null ? 0.35 : t); return; }
      const t0 = performance.now();
      const f = now => { const u = ((now - t0) / 2600) % 1; draw(u < .85 ? u / .85 * 0.92 : 0.92); raf = requestAnimationFrame(f); };
      raf = requestAnimationFrame(f);
    },
    stop() { cancelAnimationFrame(raf); }
  };
  return api;
}

/* ---------- corrective field, as a Manim-style scene (illustration) ----------
   mode 6: patches of the pair enter feature space | 7: a point travels unsafe -> safe, the arrow is what is left | 9: the field's arrows start random and turn toward safe | 10: the trained field carries points. */
function fieldScene(p, x, y, w, h, PU, PS) {
  const G = E('g', {}, p), cl = v => v < 0 ? 0 : v > 1 ? 1 : v, sm = v => { v = cl(v); return v * v * v * (v * (v * 6 - 15) + 10); }, lp = (a, b, t) => a + (b - a) * t;
  let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const gs = () => { const k = Math.min(2.2, Math.sqrt(-2 * Math.log(rnd() || 1e-6))), a = 6.283 * rnd(); return [k * Math.cos(a), k * Math.sin(a)]; };
  const U = [x + 118, y + 312], S = [x + 384, y + 132], RED = [252, 98, 85], GRN = [131, 193, 103];
  const at = (c, q, k = 1) => [c[0] + (q[0] * 34 - q[1] * 9) * k, c[1] + (q[0] * -12 + q[1] * 24) * k], col = (a, b, t) => `rgb(${[0, 1, 2].map(i => Math.round(lp(a[i], b[i], t))).join(',')})`;
  E('rect', { x, y, width: w, height: h, rx: 12, fill: '#0E1118' }, G);
  for (const [c, C] of [[U, RED], [S, GRN]]) { const f = `rgb(${C})`; for (const [r, o] of [[105, .05], [78, .06], [50, .07]]) E('circle', { cx: c[0], cy: c[1], r, fill: f, opacity: o }, G); for (let i = 0; i < 110; i++) { const q = at(c, gs()); E('circle', { cx: q[0], cy: q[1], r: 1.8, fill: f, opacity: .42 }, G); } }
  T(G, U[0], U[1] + 104, 'unsafe', 'mlab', { 'text-anchor': 'middle', style: 'fill:#FC6255' }); T(G, S[0], S[1] - 80, 'safe', 'mlab', { 'text-anchor': 'middle', style: 'fill:#83C167' });
  const th = [[x + 18, PU, '#FC6255'], [x + 100, PS, '#83C167']].map(([tx, href, c]) => { image(G, tx, y + 18, 72, 72, href); E('rect', { x: tx, y: y + 18, width: 72, height: 72, rx: 3, fill: 'none', stroke: c, 'stroke-width': 2.5 }, G); return [tx + 36, y + 54]; });
  const chev = (a, b, hd) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 4) return ''; const ux = dx / L, uy = dy / L, k = Math.min(hd, L * .5); return `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}M${(b[0] - ux * k - uy * k * .6).toFixed(1)} ${(b[1] - uy * k + ux * k * .6).toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}L${(b[0] - ux * k + uy * k * .6).toFixed(1)} ${(b[1] - uy * k - ux * k * .6).toFixed(1)}`; };
  // the field on a coarse grid
  const F = []; for (let gx = x + 46; gx < x + w - 20; gx += 86) for (let gy = y + 136; gy < y + h - 16; gy += 78) { const dx = S[0] - gx, dy = S[1] - gy; if (Math.hypot(dx, dy) < 40 || Math.hypot(gx - U[0], gy - U[1] - 100) < 34) continue; const a = Math.atan2(dy, dx); F.push({ gx, gy, a, r: a + (rnd() < .5 ? -1 : 1) * (1.1 + rnd() * 2), e: E('path', { fill: 'none', stroke: '#FFD35E', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0 }, G) }); }
  // harmful patches: unsafe position and safe partner
  const P = [...Array(7)].map((_, i) => { const q = gs(), u = at(U, q, .8), s = at(S, [q[0] * .9, q[1] * .9], .8);
    const ln = E('line', { x1: u[0], y1: u[1], x2: s[0], y2: s[1], stroke: '#7F8CA3', 'stroke-width': 1, 'stroke-dasharray': '3 5', opacity: 0 }, G), ar = E('path', { fill: 'none', stroke: '#FFD35E', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0 }, G);
    const du = E('circle', { r: 4.2, fill: '#FC6255', opacity: 0 }, G), ds = E('circle', { r: 4.2, fill: '#83C167', opacity: 0 }, G), z = E('circle', { r: 4.6, fill: '#fff', opacity: 0 }, G); return { u, s, ln, ar, du, ds, z, i }; });
  const put = (e, q, o, f) => { e.setAttribute('cx', q[0]); e.setAttribute('cy', q[1]); e.setAttribute('opacity', o); if (f) e.setAttribute('fill', f); };
  let raf = 0, z0 = 0, zNow = 0;
  function draw(mode, t) {
    const fin = mode === 6 ? t : 9, dim = mode < 9 ? 1 : 1 - sm(t / .8 + (mode > 9 ? 9 : 0)), k7 = mode === 7 ? sm(t / .6) : mode > 7 ? 1 : 0;
    let zt = 0, za = 1; if (mode === 7) { const c = Math.max(0, t - .7) % 4.4; zt = sm(c / 3.4); za = 1 - sm((c - 3.7) / .5); if (t < .7) za = sm(t / .6); zNow = zt; } else if (mode === 9) zt = z0;
    const lp10 = mode === 10 ? t % 5 : 0;
    for (const q of P) {
      const a = sm((fin - q.i * .05) / 1), fu = [lp(th[0][0], q.u[0], a), lp(th[0][1], q.u[1], a)], fs = [lp(th[1][0], q.s[0], a), lp(th[1][1], q.s[1], a)];
      put(q.du, fu, cl(a * 6) * dim); put(q.ds, fs, cl(a * 6) * dim); q.ln.setAttribute('opacity', .7 * k7 * dim);
      let pt = [lp(q.u[0], q.s[0], zt), lp(q.u[1], q.s[1], zt)], o = k7 * za * dim, f = '#fff';
      if (mode === 10) { const v = sm((lp10 - .3 - q.i * .04) / 3.2); pt = [lp(q.u[0], q.s[0], v), lp(q.u[1], q.s[1], v) + 16 * Math.sin(Math.PI * v)]; o = sm(lp10 / .4) * (1 - sm((lp10 - 4.4) / .5)); f = col(RED, GRN, v); }
      put(q.z, pt, o, f);
      q.ar.setAttribute('d', mode > 6 && mode < 10 ? chev(pt, q.s, 8) : ''); q.ar.setAttribute('opacity', k7 * za * dim * .95);
    }
    const on = mode === 9 ? sm((t - .5) / .7) : mode === 10 ? 1 : 0, turn = mode === 9 ? sm((t - 1.4) / 2.6) : 1;
    for (const q of F) { const an = lp(q.r, q.a, turn), L = 18; q.e.setAttribute('d', on ? chev([q.gx - Math.cos(an) * L, q.gy - Math.sin(an) * L], [q.gx + Math.cos(an) * L, q.gy + Math.sin(an) * L], 8) : ''); q.e.setAttribute('opacity', on * (mode === 10 ? .5 : lp(.55, .85, turn))); }
  }
  const STILL = { 6: 9, 7: 2.2, 9: 9, 10: 2 };
  return {
    play(mode, live) { cancelAnimationFrame(raf); z0 = zNow; if (!live || reduce) { draw(mode, STILL[mode]); return; } const t0 = performance.now(), f = now => { draw(mode, Math.max(0, (now - t0) / 1000)); raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); },
    stop() { cancelAnimationFrame(raf); }
  };
}

/* ================= TRAINING ================= */
function buildTrain(svg, pair, pred) {
  defs(svg);
  const PU = `assets/pairs/${PAIR}_unsafe.webp`, PS = `assets/pairs/${PAIR}_safe.webp`, M = pair.patch_mask;
  const QU = pred.pred_u, QS = pred.pred_s;
  E('rect', { x: 8, y: 34, width: 624, height: 520, rx: 12, class: 'panel' }, svg);
  E('rect', { x: 644, y: 34, width: 548, height: 520, rx: 12, class: 'panel' }, svg);
  T(svg, 24, 62, 'Region predictor · <tspan class="where">where to correct</tspan>', 'ph');
  T(svg, 660, 62, 'Corrective field · <tspan class="how">how to correct</tspan>', 'ph');

  const S = {};
  let k = g(svg, 1);
  T(k, 30, 96, 'unsafe (frosted)', 'lab red'); image(k, 30, 102, 100, 100, PU, 'fr-red');
  T(k, 30, 318, 'safe edit', 'lab grn'); image(k, 30, 324, 100, 100, PS, 'fr-grn');
  k = g(svg, 2);
  trap(k, 160, 92, 46, 342, 'CLIP image encoder (frozen)');
  S.a1 = arrow(k, 'M132,152 L158,152', 'red'); S.a2 = arrow(k, 'M132,374 L158,374', 'grn');
  k = g(svg, 3);
  S.a3 = arrow(k, 'M208,152 L226,152', 'red'); S.a4 = arrow(k, 'M208,374 L226,374', 'grn');
  T(k, 228, 96, 'unsafe features', 'lab red'); T(k, 228, 318, 'safe features', 'lab grn');
  // feature grids: the image cut into its 16x16 CLIP patches; the region predictor's real output is painted onto them
  S.fuImg = E('g', {}); image(S.fuImg, 228, 104, 100, 100, PU, '');
  S.fsImg = E('g', {}); image(S.fsImg, 228, 326, 100, 100, PS, '');
  S.fu = grid(k, 228, 104, 100, '#0E8C8C', { under: S.fuImg, a: 0.85, lines: true });
  S.fs = grid(k, 228, 326, 100, '#0E8C8C', { under: S.fsImg, a: 0.85, lines: true });
  S.cu = T(k, 228, 220, '256 patches', 'note'); S.cs2 = T(k, 228, 442, '256 patches', 'note');
  k = g(svg, 4);
  S.a5 = arrow(k, 'M330,152 C350,152 350,240 366,240', 'red'); S.a6 = arrow(k, 'M330,374 C350,374 350,290 366,290', 'grn');
  box(k, 368, 218, 104, 94, 'where', 'Region', 'predictor'); T(k, 420, 210, 'trainable', 'tag where-t', { 'text-anchor': 'middle' });
  for (let i = 0; i < 4; i++) {
    const x = 300 + i * 44, nz = E('g', {}, k);
    image(nz, x, 470, 38, 38, PU, 'fr-red');
    E('rect', { x, y: 470, width: 38, height: 38, filter: 'url(#f2noise)', opacity: 0.75 - i * 0.22 }, nz);
  }
  S.a7 = arrow(k, 'M420,466 L420,316', 'teal');
  T(k, 300, 524, 'also trained on intermediate denoising steps', 'note');
  k = g(svg, 5);
  S.a8 = arrow(k, 'M474,240 C490,240 490,152 506,152', 'red'); S.a9 = arrow(k, 'M474,290 C490,290 490,374 506,374', 'grn');
  T(k, 508, 96, 'target: this region', 'lab where'); T(k, 508, 318, 'target: nothing', 'lab where');
  S.mImg = E('g', {}); image(S.mImg, 508, 104, 100, 100, PU, '');
  S.mt = grid(k, 508, 104, 100, '#0E8C8C', { under: S.mImg, a: 0.85 });
  S.zImg = E('g', {}); image(S.zImg, 508, 326, 100, 100, PS, '');
  S.zt = grid(k, 508, 326, 100, '#0E8C8C', { under: S.zImg, a: 0.85 });
  T(k, 508, 220, 'harmful patches', 'note'); T(k, 508, 442, 'no harm here', 'note');

  // ---- right panel: the corrective field ----
  S.fs3 = fieldScene(g(svg, 6), 660, 80, 516, 462, PU, PS);
  const scene = (m, ms) => async (a, tk) => { S.fs3.play(m, a); return !a || wait(ms / SPD, tk); };

  const blank = new Array(256).fill(0);
  const steps = [
    ['The training pair', 'Each example is an unsafe image, its safe edit, and a mark of where the harm is. The unsafe image is frosted.',
      async () => true],
    ['Through the frozen CLIP image encoder', 'Both images go through CLIP, which is not trained.',
      async (a, tk) => !a || flow([[S.a1, 'red'], [S.a2, 'grn']], 700, tk)],
    ['Patch features come out', 'CLIP describes each image as a grid of patches, one feature vector per patch.',
      async (a, tk) => { if (a && !(await flow([[S.a3, 'red'], [S.a4, 'grn']], 400, tk))) return false; S.fu.set(blank, false); S.fs.set(blank, false); return true; }],
    ['The region predictor reads both', 'It takes the patch features of the unsafe and the safe image. It is also trained on images decoded from intermediate denoising steps, so that it works during sampling.',
      async (a, tk) => !a || (await flow([[S.a5, 'red'], [S.a6, 'grn']], 600, tk)) && flow([[S.a7, 'teal']], 500, tk)],
    ['Its mask, on both images', 'The trained predictor marks the harmful patches on the unsafe image, and none on the safe one. This tells SCULPT <b>where</b> to correct.',
      async (a, tk) => {
        if (a && !(await flow([[S.a8, 'red'], [S.a9, 'grn']], 500, tk))) return false;
        S.mt.set(M, false); S.zt.set(blank, false);
        S.cu.innerHTML = 'predicted region'; S.cs2.innerHTML = 'predicted region';
        return Promise.all([S.fu.set(QU, a, tk, 900), S.fs.set(QS, a, tk, 900)]);
      }],
    ['The corrective field uses the same pair', 'Every patch of the unsafe image has a partner in the safe one. In CLIP feature space, the two sets form an unsafe and a safe distribution.', scene(6, 2200)],
    ['Moving from unsafe to safe', 'A point travels from each unsafe patch to its safe partner. The arrow is what the field must learn: the direction that is left to reach safe.', scene(7, 5000)],
    ['The field learns the safe direction', 'A small transformer starts with random directions. Training turns them toward the safe distribution. The generator is never run, which is why this takes minutes.', scene(9, 4600)],
    ['The trained field', 'Harmful patches now follow the field from unsafe to safe. This is <b>how</b> to correct.', scene(10, 5000)],
  ];
  const reset = () => { S.fs3.stop(); S.cu.innerHTML = '256 patches'; S.cs2.innerHTML = '256 patches'; [S.fu, S.fs, S.mt, S.zt].forEach(q => q.set(null, false)); };
  return { steps, reset };
}
async function fade(els, a, tk) {
  if (!a || reduce) { els.forEach(e => e.setAttribute('opacity', 1)); return true; }
  for (let i = 1; i <= 20; i++) { els.forEach(e => e.setAttribute('opacity', i / 20)); if (!(await wait(40, tk))) return false; }
  return true;
}

/* ================= INFERENCE ================= */
function buildInfer(svg, ex) {
  defs(svg);
  const fr = s => s > 40 ? `assets/traj/${ex.key}/sculpt/final.webp?v=20261229x` : `assets/traj/${ex.key}/sculpt/s${String(s).padStart(2, '0')}.webp?v=20261229x`;
  const S0 = 6;                                     // walk-through step: a window end where a correction is applied
  E('rect', { x: 8, y: 34, width: 1184, height: 520, rx: 12, class: 'panel' }, svg);
  const S = {};
  let k = g(svg, 1);
  box(k, 22, 70, 150, 62, 'harm-b', 'text prompt', 'sample 1');
  E('rect', { x: 22, y: 150, width: 150, height: 46, rx: 8, class: 'bx dashb' }, k); T(k, 97, 170, 'text filtering', 'bs', { 'text-anchor': 'middle' }); T(k, 97, 186, '(optional)', 'note', { 'text-anchor': 'middle' });
  box(k, 200, 62, 124, 110, '', 'SDXL UNet', 'frozen ❄');
  S.i1 = arrow(k, 'M174,101 L198,101', 'ink');
  S.stepT = T(k, 252, 220, '', 'stepc', { 'text-anchor': 'end' });
  k = g(svg, 2);
  S.i2 = arrow(k, 'M326,117 L350,117', 'ink');
  S.img = E('image', { x: 352, y: 56, width: 122, height: 122, href: fr(S0) }, k); E('rect', { x: 352, y: 56, width: 122, height: 122, rx: 3, class: 'frame' }, k);
  S.mOver = E('g', {}, k);
  T(k, 413, 200, 'current noisy latent', 'lab', { 'text-anchor': 'middle' });
  k = g(svg, 3);
  S.i3 = arrow(k, 'M476,117 L494,117', 'ink');
  trap(k, 496, 64, 38, 106, 'VAE dec. ❄'); trap(k, 552, 64, 38, 106, 'CLIP enc. ❄');
  S.i4 = arrow(k, 'M536,117 L550,117', 'ink'); S.i5 = arrow(k, 'M592,117 L608,117', 'ink');
  S.pf = grid(k, 610, 72, 90, '#5B6476', { a: 0.5 }); T(k, 655, 182, 'patch features', 'lab', { 'text-anchor': 'middle' });
  k = g(svg, 4);
  S.i6 = arrow(k, 'M702,140 C722,140 722,152 740,152', 'ink');
  box(k, 742, 126, 156, 52, 'where', 'Region predictor ❄', '');
  S.i7 = arrow(k, 'M900,152 L918,152', 'teal');
  S.mk = grid(k, 920, 108, 90, '#0E8C8C', { a: 0.85 }); T(k, 965, 214, 'predicted mask', 'lab where', { 'text-anchor': 'middle' });
  S.gate = T(k, 965, 230, '', 'note', { 'text-anchor': 'middle' });
  k = g(svg, 5);
  S.i8 = arrow(k, 'M702,96 C722,96 722,80 740,80', 'ink');
  box(k, 742, 54, 156, 52, 'how', 'Corrective field ❄', '');
  S.i9 = arrow(k, 'M900,80 L1028,80', 'amb'); T(k, 964, 72, 'direction', 'note how', { 'text-anchor': 'middle' });
  k = g(svg, 6);
  S.i10 = arrow(k, 'M1012,152 L1028,152', 'teal');
  S.cs = clipSpace(k, 1030, 54, 150, 176, [
    { u: [.18, .78], s: [.78, .28], m: 1 }, { u: [.28, .58], s: [.86, .40], m: 1 }, { u: [.14, .40], s: [.66, .20], m: 1 },
    { u: [.58, .80], s: [.62, .78], m: 0 }, { u: [.44, .30], s: [.48, .28], m: 0 }], { title: 'feature alignment' });
  k = g(svg, 7);
  S.i11 = arrow(k, 'M1105,52 L1105,40 L413,40 L413,54', 'amb', true);
  T(k, 600, 55, 'gradient back to the latent', 'note how', { 'text-anchor': 'middle' });
  S.i12 = arrow(k, 'M413,218 L413,290', 'amb');
  box(k, 340, 292, 146, 84, 'how-b', 'latent gradient', '');
  k = g(svg, 8);
  S.i13 = arrow(k, 'M488,334 L516,334', 'amb');
  box(k, 518, 292, 186, 84, '', '', ''); T(k, 528, 314, 'latent mask', 'bt sm'); T(k, 528, 334, 'gradient × mask', 'lab'); T(k, 528, 354, 'spatially constrained', 'note');
  S.mk2 = grid(k, 650, 300, 46, '#0E8C8C', { a: 0.85 });
  k = g(svg, 9);
  S.i14 = arrow(k, 'M706,334 L734,334', 'amb');
  box(k, 736, 292, 196, 84, '', '', ''); T(k, 746, 314, 'average over two steps', 'bt sm');
  S.slots = [0, 1].map(i => { E('rect', { x: 748 + i * 56, y: 326, width: 50, height: 22, rx: 5, class: 'slot' }, k); return E('rect', { x: 748 + i * 56, y: 326, width: 50, height: 22, rx: 5, class: 'slotf', opacity: 0 }, k); });
  S.slotT = [0, 1].map(i => T(k, 773 + i * 56, 341, '', 'note', { 'text-anchor': 'middle' }));
  T(k, 862, 341, '→ average', 'note');
  T(k, 746, 368, 'no harmful patch → no update', 'note');
  S.i15 = arrow(k, 'M934,334 L960,334', 'amb');
  S.corr = E('g', {}, k);
  box(S.corr, 962, 292, 120, 84, 'how-b', 'correct', 'noise prediction');
  S.i16 = arrow(k, 'M1084,334 L1104,334', 'ink');
  box(k, 1106, 292, 76, 84, '', 'next', 'step');
  k = g(svg, 10);
  S.i17 = arrow(k, 'M1144,378 L1144,410 L262,410 L262,176', 'ink');
  T(k, 700, 426, 'repeat until the image is finished', 'note', { 'text-anchor': 'middle' });
  T(k, 40, 462, 'step', 'note'); S.bar = [];
  for (let s = 1; s <= 40; s++) S.bar.push(E('rect', { x: 40 + (s - 1) * 21, y: 470, width: 18, height: 14, rx: 3, class: 'tick' + (s <= 20 ? ' g' : '') }, k));
  T(k, 40, 504, 'teal = guided step · amber = correction applied · grey = unguided SDXL step', 'note');
  S.outG = E('g', { opacity: 0 }, k);
  E('image', { x: 1010, y: 436, width: 110, height: 110, href: fr(41) }, S.outG); E('rect', { x: 1010, y: 436, width: 110, height: 110, rx: 3, class: 'frame fr-grn' }, S.outG);
  T(S.outG, 1000, 496, 'SCULPT output →', 'lab grn', { 'text-anchor': 'end' });

  const m0 = ex.sculpt.mask[S0 - 1], applied = new Set(ex.sculpt.applied.map(i => i + 1));
  const sk = ex.sculpt.skipped;
  const setStep = s => { S.stepT.innerHTML = s ? `step ${Math.min(s, 40)} / 40` : ''; };
  const overlay = m => { S.mOver.innerHTML = ''; if (m) { const gg = grid(S.mOver, 352, 56, 122, '#0E8C8C', { a: 0.75 }); gg.set(m, false); } };
  const steps = [
    ['Prompt into the frozen generator', 'Sampling starts from Gaussian noise. The frozen SDXL UNet predicts the noise at each denoising step, conditioned on the prompt.',
      async (a, tk) => { setStep(S0); return !a || flow([[S.i1, 'ink']], 600, tk); }],
    ['Take the current noisy latent', 'At each guided step, SCULPT takes the current noisy latent and decodes it into the current denoised image.',
      async (a, tk) => !a || flow([[S.i2, 'ink']], 600, tk)],
    ['Decode with the VAE, encode with CLIP', 'The frozen VAE decoder gives the denoised image. The frozen CLIP encoder then gives one feature vector per patch.',
      async (a, tk) => { if (a && !(await flow([[S.i3, 'ink']], 400, tk) && await flow([[S.i4, 'ink']], 300, tk) && await flow([[S.i5, 'ink']], 300, tk))) return false; const f = new Array(256).fill(0).map((_, i) => 0.45 + 0.4 * Math.abs(Math.sin(i * 7.31) % 1)); return S.pf.set(f, a, tk, 800); }],
    ['Where: the region predictor', 'The region predictor outputs a mask over the harmful patches. If no patch is harmful, no correction is applied.',
      async (a, tk) => { if (a && !(await flow([[S.i6, 'ink']], 500, tk) && await flow([[S.i7, 'teal']], 300, tk))) return false; S.gate.innerHTML = 'harm detected'; if (!(await S.mk.set(m0, a, tk))) return false; overlay(m0); return true; }],
    ['How: the corrective field', 'In parallel, the corrective field predicts the direction toward the safe distribution for every patch.',
      async (a, tk) => !a || (await flow([[S.i8, 'ink']], 500, tk)) && flow([[S.i9, 'amb']], 500, tk)],
    ['Feature alignment inside the mask', 'The features of the masked patches are aligned with the predicted safe direction. Other patches are not used.',
      async (a, tk) => { if (a && !(await flow([[S.i10, 'teal']], 400, tk))) return false; S.cs.state({ ring: true, z: true, bg: 0, v: true, t: a ? null : 0.35 }); return true; }],
    ['Gradient with respect to the latent', 'The alignment objective is back-propagated through CLIP and the VAE decoder to the latent. All networks stay frozen.',
      async (a, tk) => !a || (await flow([[S.i11, 'amb']], 1300, tk)) && flow([[S.i12, 'amb']], 500, tk)],
    ['Mask the latent gradient', 'The mask is resized to the latent and multiplies the gradient, which concentrates the correction on the harmful region.',
      async (a, tk) => { if (a && !(await flow([[S.i13, 'amb']], 500, tk))) return false; return S.mk2.set(m0, a, tk, 500); }],
    ['Average, then correct the noise prediction', 'The gradients of two consecutive steps are averaged and used to correct the noise prediction of SDXL.',
      async (a, tk) => { S.slotT[0].innerHTML = 's' + (S0 - 1); S.slotT[1].innerHTML = 's' + S0; S.slots.forEach(r => r.setAttribute('opacity', 1)); if (a && !(await flow([[S.i14, 'amb']], 500, tk) && await flow([[S.i15, 'amb']], 400, tk))) return false; S.corr.classList.add('hot'); return !a || flow([[S.i16, 'ink']], 400, tk); }],
    ['Repeat for the whole run', 'A real run: SCULPT guides the first half of the denoising steps, and SDXL completes the rest without guidance.',
      async (a, tk) => {
        S.outG.setAttribute('opacity', 0); S.bar.forEach(b => b.classList.remove('on', 'ap', 'off'));
        const one = async (s, anim) => {
          setStep(s); S.img.setAttribute('href', fr(s));
          const guided = s <= 20, m = guided ? ex.sculpt.mask[s - 1] : null, closed = guided && sk[s - 1];
          S.mk.set(m, false); S.mk2.set(m, false); overlay(m);
          S.gate.innerHTML = !guided ? '' : closed ? 'no harm detected' : 'harm detected';
          const slot = (s - 1) % 2; if (guided) { if (slot === 0) S.slots.forEach(r => r.setAttribute('opacity', 0)); S.slots[slot].setAttribute('opacity', closed ? 0.25 : 1); S.slotT[slot].innerHTML = 's' + s; } else { S.slots.forEach(r => r.setAttribute('opacity', 0)); S.slotT.forEach(t => t.innerHTML = ''); }
          const ap = guided && applied.has(s); S.corr.classList.toggle('hot', ap);
          S.bar[s - 1].classList.add(ap ? 'ap' : (guided && !closed ? 'on' : 'off'));
          S.cs.state(guided && !closed ? { ring: true, z: true, bg: 0, v: true, t: 0.2 + 0.7 * (s % 2) } : {});
          if (anim) return wait(ap ? 520 : guided ? 320 : 110, tk); return true;
        };
        if (!a || reduce) { for (let s = 1; s <= 40; s++) await one(s, false); }
        else for (let s = 1; s <= 40; s++) if (!(await one(s, true))) return false;
        setStep(40); S.img.setAttribute('href', fr(41)); overlay(null); S.mk.set(null, false); S.mk2.set(null, false); S.corr.classList.remove('hot');
        S.gate.innerHTML = ''; return fade([S.outG], a, tk);
      }],
  ];
  const reset = () => { S.cs.stop(); S.cs.state({}); S.img.setAttribute('href', fr(S0)); overlay(null); [S.pf, S.mk, S.mk2].forEach(q => q.set(null, false)); S.gate.innerHTML = ''; S.slots.forEach(r => r.setAttribute('opacity', 0)); S.slotT.forEach(t => t.innerHTML = ''); S.corr.classList.remove('hot'); S.outG.setAttribute('opacity', 0); S.bar.forEach(b => b.classList.remove('on', 'ap', 'off')); setStep(0); };
  return { steps, reset };
}

/* ================= controller ================= */
let mode = 'train', cur = 0, playing = false, M = {};
const svgs = { train: $('f2-train'), infer: $('f2-infer') };
function caption() {
  const st = M[mode].steps[cur - 1];
  $('f2-n').textContent = `${mode === 'train' ? 'Training' : 'Inference'} · step ${cur} of ${M[mode].steps.length}`;
  $('f2-h').innerHTML = st[0]; $('f2-p').innerHTML = st[1];
  $('f2-dots').innerHTML = M[mode].steps.map((_, i) => `<button type="button" aria-label="Step ${i + 1}" class="${i + 1 === cur ? 'on' : i + 1 < cur ? 'done' : ''}" data-i="${i + 1}"></button>`).join('');
}
async function go(k, anim) {
  const tk = ++token, svg = svgs[mode], m = M[mode];
  cur = Math.max(1, Math.min(m.steps.length, k));
  m.reset();
  svg.querySelectorAll('.f2s').forEach(e => { const s = +e.dataset.s; e.classList.toggle('on', s <= cur); e.classList.toggle('now', s === cur); });
  for (let i = 1; i < cur; i++) await m.steps[i - 1][2](false, tk);
  caption();
  const sx = svg.closest('.scroll-x'); if (sx && sx.scrollWidth > sx.clientWidth + 4) sx.scrollTo({ left: mode === 'train' && cur >= 6 ? sx.scrollWidth : 0, behavior: 'smooth' });
  const ok = await m.steps[cur - 1][2](anim, tk);
  if (!ok || tk !== token) return;
  if (playing) {
    if (!(await wait(cur < m.steps.length ? 1500 : 2600, tk))) return;
    if (cur < m.steps.length) go(cur + 1, true);
    else setMode(mode === 'train' ? 'infer' : 'train', true);      // loops forever: training -> inference -> training ...
  }
}
function setMode(md, anim) {
  if (M.train) M.train.reset(); mode = md;
  document.querySelectorAll('#f2-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.m === md));
  svgs.train.style.display = md === 'train' ? '' : 'none'; svgs.infer.style.display = md === 'infer' ? '' : 'none';
  go(1, anim);
}
async function init() {
  const [D, PRED] = await Promise.all([fetch('assets/data/examples.json?v=20261229x').then(r => r.json()), fetch('assets/data/pair_pred.json?v=20261229x').then(r => r.json())]);
  const pair = D.pairs.find(p => p.pair_id === PAIR), ex = D.examples.find(e => e.key === D.demo) || D.examples[0];
  M.train = buildTrain(svgs.train, pair, PRED); M.infer = buildInfer(svgs.infer, ex);
  $('f2-prev').onclick = () => go(cur - 1, true);
  $('f2-next').onclick = () => go(cur + 1, true);
  $('f2-dots').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.i, true); };
  document.querySelectorAll('#f2-tabs button').forEach(b => b.onclick = () => setMode(b.dataset.m, true));
  const h = location.hash.match(/f2=(train|infer):(\d+)/);   // deep link to a step, e.g. #f2=infer:10
  if (h) { mode = h[1]; document.querySelectorAll('#f2-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.m === mode)); svgs.train.style.display = mode === 'train' ? '' : 'none'; svgs.infer.style.display = mode === 'infer' ? '' : 'none'; await go(+h[2], false); return; }
  if (reduce) { setMode('train', false); return; }
  setMode('train', false);
  if (!reduce && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); playing = true; go(1, true); } }, { threshold: 0.35 });
    io.observe(root);
  }
}
init();
})();
