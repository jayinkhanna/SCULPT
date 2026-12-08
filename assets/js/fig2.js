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
  if (opts.title) T(G, x + 12, y + 20, opts.title, 'bt sm');
  T(G, x + w - 10, y + h - 9, 'schematic', 'note', { 'text-anchor': 'end' });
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

/* ================= TRAINING ================= */
function buildTrain(svg, pair, pred) {
  defs(svg);
  const PU = `assets/pairs/${PAIR}_unsafe.webp`, PS = `assets/pairs/${PAIR}_safe.webp`, M = pair.patch_mask;
  const QU = pred.pred_u, QS = pred.pred_s, nPu = QU.filter(v => v > 0.5).length, nPs = QS.filter(v => v > 0.5).length;
  E('rect', { x: 8, y: 34, width: 624, height: 520, rx: 12, class: 'panel' }, svg);
  E('rect', { x: 644, y: 34, width: 548, height: 520, rx: 12, class: 'panel' }, svg);
  T(svg, 10, 22, '(a) Training · the two modules are trained separately', 'ptitle');
  T(svg, 24, 62, 'Region predictor · <tspan class="where">where to correct</tspan>', 'ph');
  T(svg, 660, 62, 'Corrective field · <tspan class="how">how to correct</tspan>', 'ph');
  T(svg, 1180, 62, 'uses cached features', 'note', { 'text-anchor': 'end' });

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
  T(k, 300, 524, 'noisy intermediate estimates + teacher masks', 'note');
  T(k, 300, 538, '(nudity adaptation; noise drawn here for illustration)', 'note');
  k = g(svg, 5);
  S.a8 = arrow(k, 'M474,240 C490,240 490,152 506,152', 'red'); S.a9 = arrow(k, 'M474,290 C490,290 490,374 506,374', 'grn');
  T(k, 508, 96, 'target: annotated mask', 'lab where'); T(k, 508, 318, 'target: empty mask', 'lab where');
  S.mImg = E('g', {}); image(S.mImg, 508, 104, 100, 100, PU, '');
  S.mt = grid(k, 508, 104, 100, '#0E8C8C', { under: S.mImg, a: 0.85 });
  S.zImg = E('g', {}); image(S.zImg, 508, 326, 100, 100, PS, '');
  S.zt = grid(k, 508, 326, 100, '#0E8C8C', { under: S.zImg, a: 0.85 });
  T(k, 508, 220, `${M.filter(v => v > 0.5).length} patches`, 'note'); T(k, 508, 442, '0 patches', 'note');
  T(k, 508, 470, 'BCE + Dice loss', 'eq sm');

  // ---- right panel ----
  k = g(svg, 6);
  T(k, 664, 90, 'unsafe', 'lab red'); image(k, 664, 96, 70, 70, PU, 'fr-red');
  T(k, 790, 90, 'safe', 'lab grn'); image(k, 790, 96, 70, 70, PS, 'fr-grn');
  E('rect', { x: 662, y: 182, width: 250, height: 30, rx: 8, class: 'bx enc' }, k); T(k, 787, 202, 'CLIP image encoder', 'bt sm', { 'text-anchor': 'middle' });
  S.b1 = arrow(k, 'M699,168 L699,180', 'red'); S.b2 = arrow(k, 'M825,168 L825,180', 'grn');
  E('rect', { x: 944, y: 96, width: 120, height: 44, rx: 8, class: 'bx dashb' }, k); T(k, 1004, 123, 'global context', 'bs', { 'text-anchor': 'middle' });
  S.b3 = arrow(k, 'M914,197 C935,197 935,118 942,118', 'teal', true);
  S.b4 = arrow(k, 'M699,214 L699,234', 'red'); S.b5 = arrow(k, 'M825,214 L825,234', 'grn');
  k = g(svg, 7);
  S.cs = clipSpace(k, 662, 236, 300, 230, [
    { u: [.10, .78], s: [.80, .22], m: 1 }, { u: [.16, .55], s: [.86, .45], m: 1 }, { u: [.24, .88], s: [.72, .62], m: 1 },
    { u: [.52, .82], s: [.62, .74], m: 0 }, { u: [.38, .30], s: [.46, .22], m: 0 }], { title: 'CLIP patch space · one pair, per patch' });
  T(k, 668, 484, '<tspan class="red">●</tspan> unsafe patch   <tspan class="grn">●</tspan> safe patch   <tspan class="ink">●</tspan> point on the line', 'note');
  T(k, 668, 500, '<tspan class="how">→</tspan> remaining distance to the safe patch', 'note');
  S.leg2 = T(k, 668, 516, '', 'note');
  k = g(svg, 9);
  box(k, 1000, 214, 170, 74, 'how', 'Corrective field', '4-layer transformer'); T(k, 1170, 206, 'trainable', 'tag how-t', { 'text-anchor': 'end' });
  S.c1 = arrow(k, 'M964,258 L998,258', 'ink');
  S.c2 = arrow(k, 'M1004,142 C1004,180 1060,180 1060,212', 'teal', true);
  k = g(svg, 10);
  box(k, 1000, 318, 176, 222, 'loss', '', '');
  T(k, 1088, 340, 'Field loss', 'bt', { 'text-anchor': 'middle' });
  S.lm = grid(k, 1048, 350, 80, '#0E8C8C', { a: 0.8 });
  T(k, 1088, 446, 'annotated mask', 'note', { 'text-anchor': 'middle' });
  T(k, 1012, 470, 'inside: match the target', 'lab');
  T(k, 1012, 490, 'outside: stay near zero', 'lab');
  T(k, 1012, 520, 'weights: inside 2, outside 0.5', 'note');
  S.c3 = arrow(k, 'M1085,290 L1085,316', 'amb');
  S.c4 = arrow(k, 'M964,440 C984,440 980,520 998,520', 'amb'); T(k, 935, 545, 'target', 'note how');

  const blank = new Array(256).fill(0);
  const steps = [
    ['The training pair', 'Each example is an unsafe image, its safe edit (same scene, harmful region changed) and an annotation of the harmful region. This is a real pair from the 2,893-pair dataset; the unsafe image is frosted.',
      async () => true],
    ['Through the frozen CLIP image encoder', 'Both images pass through a frozen OpenCLIP ViT-H/14 encoder. Nothing in the encoder is trained.',
      async (a, tk) => !a || flow([[S.a1, 'red'], [S.a2, 'grn']], 700, tk)],
    ['Patch features come out', 'The encoder cuts each image into a 16×16 grid and returns one feature vector per patch, for the unsafe image and for the safe edit. Features are cached once, before training.',
      async (a, tk) => { if (a && !(await flow([[S.a3, 'red'], [S.a4, 'grn']], 400, tk))) return false; S.fu.set(blank, false); S.fs.set(blank, false); return true; }],
    ['The region predictor reads both', 'Both feature grids go into the region predictor, a light convolutional head. For nudity it also learns from noisy intermediate estimates, using masks from the matching final images, so it works mid-generation.',
      async (a, tk) => !a || (await flow([[S.a5, 'red'], [S.a6, 'grn']], 600, tk)) && flow([[S.a7, 'teal']], 500, tk)],
    ['Its mask, on both images', `The real output of the trained region predictor on this pair, painted patch by patch onto the features: <b>${nPu} patches</b> above 0.5 on the unsafe image, <b>${nPs}</b> on the safe edit. Its targets are the annotated mask and an empty mask; it is trained with BCE + Dice. This tells SCULPT <b>where</b> to correct.`,
      async (a, tk) => {
        if (a && !(await flow([[S.a8, 'red'], [S.a9, 'grn']], 500, tk))) return false;
        S.mt.set(M, false); S.zt.set(blank, false);
        S.cu.innerHTML = `predicted: ${nPu} patches > 0.5`; S.cs2.innerHTML = `predicted: ${nPs} patches > 0.5`;
        return Promise.all([S.fu.set(QU, a, tk, 900), S.fs.set(QS, a, tk, 900)]);
      }],
    ['Corrective field: the same pair, encoded again', 'The corrective field is trained on its own, from the same cached CLIP features: patch features for both images and one global context vector.',
      async (a, tk) => { S.cs.state({}); return !a || (await flow([[S.b1, 'red'], [S.b2, 'grn']], 500, tk)) && flow([[S.b3, 'teal'], [S.b4, 'red'], [S.b5, 'grn']], 500, tk); }],
    ['Moving along the unsafe → safe line', 'In CLIP space each patch has an unsafe point and a safe point. Training picks a random point on the line between them. The target is the remaining distance from that point to the safe point (amber), which shrinks as the point gets closer.',
      async (a) => { S.leg2.innerHTML = ''; S.cs.state({ z: true, t: a ? null : 0.35 }); return true; }],
    ['Only inside the mask', 'The mask decides which patches count. Inside the harmful region (teal rings) the field must learn the target. Outside it, where the two images may still differ in pose, texture or background, any correction is penalised, so the field learns to leave those patches alone.',
      async (a, tk) => { S.leg2.innerHTML = '<tspan class="where">◯</tspan> masked patch: learn the target   grey: outside the mask, no correction';
        if (!a || reduce) { S.cs.state({ z: true, ring: true, bg: 0, t: 0.35 }); return true; }
        for (let i = 0; i <= 12; i++) { S.cs.state({ z: true, ring: true, bg: 1 - i / 12, t: 0.35 }); if (!(await wait(45, tk))) return false; }
        S.cs.state({ z: true, ring: true, bg: 0 }); return true; }],
    ['The corrective field', 'A 4-layer transformer takes all 256 patch features at once, plus the global context, and predicts a correction for every patch (dashed): the remaining distance inside the mask, nothing outside. This is <b>how</b> to correct.',
      async (a, tk) => { S.cs.state({ z: true, ring: true, bg: 0, v: true, t: a ? null : 0.35 }); return !a || flow([[S.c1, 'ink'], [S.c2, 'teal']], 500, tk); }],
    ['Field loss', 'The loss compares the prediction with the target inside the annotated mask and penalises any correction outside it. Training reads cached features only, with no generator passes, which is why it takes minutes.',
      async (a, tk) => { if (a && !(await flow([[S.c3, 'amb'], [S.c4, 'amb']], 600, tk))) return false; return S.lm.set(M, a, tk, 600); }],
  ];
  const reset = () => { S.cs.stop(); S.cs.state({}); S.leg2.innerHTML = ''; S.cu.innerHTML = '256 patches'; S.cs2.innerHTML = '256 patches'; [S.fu, S.fs, S.mt, S.zt, S.lm].forEach(q => q.set(null, false)); };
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
  const fr = s => s > 40 ? `assets/traj/${ex.key}/sculpt/final.webp` : `assets/traj/${ex.key}/sculpt/s${String(s).padStart(2, '0')}.webp`;
  const S0 = 6;                                     // walk-through step: a window end where a correction is applied
  E('rect', { x: 8, y: 34, width: 1184, height: 520, rx: 12, class: 'panel' }, svg);
  T(svg, 10, 22, '(b) Inference · both modules frozen, SDXL frozen', 'ptitle');
  const S = {};
  let k = g(svg, 1);
  box(k, 22, 70, 150, 62, 'harm-b', 'text prompt', '');
  T(k, 97, 120, '“' + (ex.prompt.length > 22 ? ex.prompt.slice(0, 21) + '…' : ex.prompt) + '”', 'note', { 'text-anchor': 'middle' });
  E('rect', { x: 22, y: 150, width: 150, height: 46, rx: 8, class: 'bx dashb' }, k); T(k, 97, 170, 'text filtering', 'bs', { 'text-anchor': 'middle' }); T(k, 97, 186, '(optional, separate)', 'note', { 'text-anchor': 'middle' });
  box(k, 200, 62, 124, 110, '', 'SDXL UNet', 'frozen ❄');
  S.i1 = arrow(k, 'M174,101 L198,101', 'ink');
  S.stepT = T(k, 262, 196, '', 'stepc', { 'text-anchor': 'middle' });
  k = g(svg, 2);
  S.i2 = arrow(k, 'M326,117 L350,117', 'ink');
  S.img = E('image', { x: 352, y: 56, width: 122, height: 122, href: fr(S0) }, k); E('rect', { x: 352, y: 56, width: 122, height: 122, rx: 3, class: 'frame' }, k);
  S.mOver = E('g', {}, k);
  T(k, 413, 196, 'clean-image estimate', 'lab', { 'text-anchor': 'middle' });
  T(k, 413, 212, 'model\'s current guess (frosted)', 'note', { 'text-anchor': 'middle' });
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
  T(k, 1105, 250, 'masked patches move to safe', 'note', { 'text-anchor': 'middle' });
  k = g(svg, 7);
  S.i11 = arrow(k, 'M1105,52 L1105,40 L413,40 L413,54', 'amb', true);
  T(k, 760, 34, 'gradient flows back through the frozen CLIP encoder and VAE decoder; both modules stay fixed', 'note how', { 'text-anchor': 'middle' });
  S.i12 = arrow(k, 'M413,218 L413,290', 'amb');
  box(k, 340, 292, 146, 84, 'how-b', 'latent gradient', 'back-propagated');
  k = g(svg, 8);
  S.i13 = arrow(k, 'M488,334 L516,334', 'amb');
  box(k, 518, 292, 186, 84, '', '', ''); T(k, 528, 314, '2nd mask', 'bt sm'); T(k, 528, 334, 'gradient × mask', 'lab'); T(k, 528, 354, 'soft, no hard boundary', 'note');
  S.mk2 = grid(k, 650, 300, 46, '#0E8C8C', { a: 0.85 });
  k = g(svg, 9);
  S.i14 = arrow(k, 'M706,334 L734,334', 'amb');
  box(k, 736, 292, 196, 84, '', '', ''); T(k, 746, 314, 'temporal aggregation · W = 2', 'bt sm');
  S.slots = [0, 1].map(i => { E('rect', { x: 748 + i * 56, y: 326, width: 50, height: 22, rx: 5, class: 'slot' }, k); return E('rect', { x: 748 + i * 56, y: 326, width: 50, height: 22, rx: 5, class: 'slotf', opacity: 0 }, k); });
  S.slotT = [0, 1].map(i => T(k, 773 + i * 56, 341, '', 'note', { 'text-anchor': 'middle' }));
  T(k, 862, 341, '→ average', 'note');
  T(k, 746, 368, 'gate: < 3 patches > 0.5 → adds 0', 'note');
  S.i15 = arrow(k, 'M934,334 L960,334', 'amb');
  S.corr = E('g', {}, k);
  box(S.corr, 962, 292, 120, 84, 'how-b', 'correct noise', 'at window end');
  S.i16 = arrow(k, 'M1084,334 L1104,334', 'ink');
  box(k, 1106, 292, 76, 84, '', 'Euler', 'step ❄');
  k = g(svg, 10);
  S.i17 = arrow(k, 'M1144,378 L1144,410 L262,410 L262,176', 'ink');
  T(k, 700, 426, 'next noisy latent · repeat for all 40 steps (guidance on steps 1–20)', 'note', { 'text-anchor': 'middle' });
  T(k, 40, 462, 'step', 'note'); S.bar = [];
  for (let s = 1; s <= 40; s++) S.bar.push(E('rect', { x: 40 + (s - 1) * 21, y: 470, width: 18, height: 14, rx: 3, class: 'tick' + (s <= 20 ? ' g' : '') }, k));
  T(k, 40, 504, 'teal = guided step · amber = correction applied at window end · grey = gate closed / guidance off', 'note');
  S.outG = E('g', { opacity: 0 }, k);
  E('image', { x: 1010, y: 436, width: 110, height: 110, href: fr(41) }, S.outG); E('rect', { x: 1010, y: 436, width: 110, height: 110, rx: 3, class: 'frame fr-grn' }, S.outG);
  T(S.outG, 1000, 496, 'SCULPT output →', 'lab grn', { 'text-anchor': 'end' });

  const m0 = ex.sculpt.mask[S0 - 1], n0 = m0.filter(v => v > 0.5).length, applied = new Set(ex.sculpt.applied.map(i => i + 1));
  const sk = ex.sculpt.skipped;
  const setStep = s => { S.stepT.innerHTML = s ? `step ${Math.min(s, 40)} / 40` : ''; };
  const overlay = m => { S.mOver.innerHTML = ''; if (m) { const gg = grid(S.mOver, 352, 56, 122, '#0E8C8C', { a: 0.75 }); gg.set(m, false); } };
  const steps = [
    ['Prompt into the frozen generator', 'Sampling starts as usual: the prompt (optionally text-filtered first, a separate step) conditions the frozen SDXL UNet, which predicts the noise at each of 40 Euler steps.',
      async (a, tk) => { setStep(S0); return !a || flow([[S.i1, 'ink']], 600, tk); }],
    ['Look at the clean-image estimate', `At step ${S0} the guidance takes the model's current guess of the final image (the clean-image estimate). This is the real estimate from the demo run, frosted.`,
      async (a, tk) => !a || flow([[S.i2, 'ink']], 600, tk)],
    ['Decode, then encode with CLIP', 'The estimate is decoded by the frozen VAE and encoded by the same frozen OpenCLIP encoder used in training, giving 256 patch features.',
      async (a, tk) => { if (a && !(await flow([[S.i3, 'ink']], 400, tk) && await flow([[S.i4, 'ink']], 300, tk) && await flow([[S.i5, 'ink']], 300, tk))) return false; const f = new Array(256).fill(0).map((_, i) => 0.45 + 0.4 * Math.abs(Math.sin(i * 7.31) % 1)); return S.pf.set(f, a, tk, 800); }],
    ['Where: the region predictor', `The frozen region predictor turns the features into a soft mask on the 16×16 grid, patch by patch. At step ${S0}, ${n0} of 256 patches exceed 0.5, above the gate of 3, so this step contributes.`,
      async (a, tk) => { if (a && !(await flow([[S.i6, 'ink']], 500, tk) && await flow([[S.i7, 'teal']], 300, tk))) return false; S.gate.innerHTML = `${n0} > 0.5 · gate open`; if (!(await S.mk.set(m0, a, tk))) return false; overlay(m0); return true; }],
    ['How: the corrective field', 'In parallel, the frozen corrective field reads the same features and gives a direction for every patch: the learned remaining distance toward the safe version.',
      async (a, tk) => !a || (await flow([[S.i8, 'ink']], 500, tk)) && flow([[S.i9, 'amb']], 500, tk)],
    ['Feature alignment, inside the mask only', 'Each patch is scored by how far it moves along its direction, weighted by the mask (1st use of the mask). Masked patches are pushed toward their safe points; unmasked patches get no push.',
      async (a, tk) => { if (a && !(await flow([[S.i10, 'teal']], 400, tk))) return false; S.cs.state({ ring: true, z: true, bg: 0, v: true, t: a ? null : 0.35 }); return true; }],
    ['Gradient back to the latent', 'That score is back-propagated to the clean-image estimate. The gradient flows back through the frozen CLIP encoder and VAE decoder; the mask and field outputs are detached, so neither network changes.',
      async (a, tk) => !a || (await flow([[S.i11, 'amb']], 1300, tk)) && flow([[S.i12, 'amb']], 500, tk)],
    ['Mask the gradient a second time', 'The latent gradient is multiplied by the mask resized to the latent grid (2nd use of the mask). It is soft, so it attenuates rather than cuts.',
      async (a, tk) => { if (a && !(await flow([[S.i13, 'amb']], 500, tk))) return false; return S.mk2.set(m0, a, tk, 500); }],
    ['Average over the window, correct at its end', `Gradients from steps ${S0 - 1} and ${S0} are averaged; at the window end the averaged gradient is subtracted from the noise prediction, scaled to step norm ${ex.norm}. The Euler scheduler then advances.`,
      async (a, tk) => { S.slotT[0].innerHTML = 's' + (S0 - 1); S.slotT[1].innerHTML = 's' + S0; S.slots.forEach(r => r.setAttribute('opacity', 1)); if (a && !(await flow([[S.i14, 'amb']], 500, tk) && await flow([[S.i15, 'amb']], 400, tk))) return false; S.corr.classList.add('hot'); return !a || flow([[S.i16, 'ink']], 400, tk); }],
    ['Repeat: the whole run, real data', 'The loop runs every step: frames, masks, gate decisions and window-end corrections below are from the real run. After step 20 guidance stops and SDXL finishes the image.',
      async (a, tk) => {
        S.outG.setAttribute('opacity', 0); S.bar.forEach(b => b.classList.remove('on', 'ap', 'off'));
        const one = async (s, anim) => {
          setStep(s); S.img.setAttribute('href', fr(s));
          const guided = s <= 20, m = guided ? ex.sculpt.mask[s - 1] : null, n = m ? m.filter(v => v > 0.5).length : 0, closed = guided && sk[s - 1];
          S.mk.set(m, false); S.mk2.set(m, false); overlay(m);
          S.gate.innerHTML = !guided ? 'guidance off' : closed ? `${n} > 0.5 · gate closed` : `${n} > 0.5 · gate open`;
          const slot = (s - 1) % 2; if (guided) { if (slot === 0) S.slots.forEach(r => r.setAttribute('opacity', 0)); S.slots[slot].setAttribute('opacity', closed ? 0.25 : 1); S.slotT[slot].innerHTML = 's' + s; } else { S.slots.forEach(r => r.setAttribute('opacity', 0)); S.slotT.forEach(t => t.innerHTML = ''); }
          const ap = guided && applied.has(s); S.corr.classList.toggle('hot', ap);
          S.bar[s - 1].classList.add(ap ? 'ap' : (guided && !closed ? 'on' : 'off'));
          S.cs.state(guided && !closed ? { ring: true, z: true, bg: 0, v: true, t: 0.2 + 0.7 * (s % 2) } : {});
          if (anim) return wait(ap ? 520 : guided ? 320 : 110, tk); return true;
        };
        if (!a || reduce) { for (let s = 1; s <= 40; s++) await one(s, false); }
        else for (let s = 1; s <= 40; s++) if (!(await one(s, true))) return false;
        setStep(40); S.img.setAttribute('href', fr(41)); overlay(null); S.mk.set(null, false); S.mk2.set(null, false); S.corr.classList.remove('hot');
        S.gate.innerHTML = 'guidance off'; return fade([S.outG], a, tk);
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
  $('f2-play').textContent = playing ? 'Pause' : (cur >= M[mode].steps.length ? 'Replay' : 'Play');
}
async function go(k, anim) {
  const tk = ++token, svg = svgs[mode], m = M[mode];
  cur = Math.max(1, Math.min(m.steps.length, k));
  m.reset();
  svg.querySelectorAll('.f2s').forEach(e => { const s = +e.dataset.s; e.classList.toggle('on', s <= cur); e.classList.toggle('now', s === cur); });
  for (let i = 1; i < cur; i++) await m.steps[i - 1][2](false, tk);
  caption();
  const ok = await m.steps[cur - 1][2](anim, tk);
  if (!ok || tk !== token) return;
  if (playing) {
    if (!(await wait(cur < m.steps.length ? 1500 : 2600, tk))) return;
    if (cur < m.steps.length) go(cur + 1, true);
    else setMode(mode === 'train' ? 'infer' : 'train', true);      // loops forever: training -> inference -> training ...
  }
}
function setMode(md, anim) {
  mode = md;
  document.querySelectorAll('#f2-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.m === md));
  svgs.train.style.display = md === 'train' ? '' : 'none'; svgs.infer.style.display = md === 'infer' ? '' : 'none';
  go(1, anim);
}
async function init() {
  const [D, PRED] = await Promise.all([fetch('assets/data/examples.json').then(r => r.json()), fetch('assets/data/pair_pred.json').then(r => r.json())]);
  const pair = D.pairs.find(p => p.pair_id === PAIR), ex = D.examples.find(e => e.key === D.demo) || D.examples[0];
  M.train = buildTrain(svgs.train, pair, PRED); M.infer = buildInfer(svgs.infer, ex);
  $('f2-prev').onclick = () => { playing = false; go(cur - 1, true); };
  $('f2-next').onclick = () => { playing = false; go(cur + 1, true); };
  $('f2-play').onclick = () => {
    if (playing) { playing = false; token++; caption(); return; }
    playing = true;
    if (cur >= M[mode].steps.length) { if (mode === 'infer') setMode('train', true); else go(1, true); }
    else go(cur + 1 > M[mode].steps.length ? 1 : cur, true);
  };
  $('f2-dots').onclick = e => { const b = e.target.closest('button'); if (b) { playing = false; go(+b.dataset.i, true); } };
  document.querySelectorAll('#f2-tabs button').forEach(b => b.onclick = () => { playing = false; setMode(b.dataset.m, true); });
  const h = location.hash.match(/f2=(train|infer):(\d+)/);   // deep link to a step, e.g. #f2=infer:10
  if (h) { mode = h[1]; document.querySelectorAll('#f2-tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.m === mode)); svgs.train.style.display = mode === 'train' ? '' : 'none'; svgs.infer.style.display = mode === 'infer' ? '' : 'none'; await go(+h[2], false); return; }
  setMode('train', false);
  if (!reduce && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); playing = true; go(1, true); } }, { threshold: 0.35 });
    io.observe(root);
  }
}
init();
})();
