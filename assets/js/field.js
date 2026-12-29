/* The sampling story, drawn as one smooth Manim-style scene on a canvas: samples leave a Gaussian; plain SDXL carries them to the
   unsafe distribution; SCULPT starts from the same samples and bends the paths to the safe distribution while they are forming.
   SCHEMATIC: distributions, positions, arrows and the size of each move are illustrative, not measured.
   REAL (from the run being shown): one point per risky image patch, when the gate is open, and the steps corrections are applied at.
   Everything is a pure function of (run, arm, continuous step); points have no idle motion. */
window.ClipField = (function () {
const W = 640, H = 430, C = { bg: '#0E1118', red: [252, 98, 85], grn: [131, 193, 103], yel: [255, 211, 94], teal: [92, 208, 179], blue: [88, 160, 205], grey: [150, 162, 182], white: [236, 240, 247] };
const U = [505, 312], S = [505, 118], N = [118, 215];
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const lerp = (a, b, t) => a + (b - a) * t, mix = (a, b, t) => [0, 1, 2].map(i => lerp(a[i], b[i], t));
const cl = t => t < 0 ? 0 : t > 1 ? 1 : t, smooth = t => { t = cl(t); return t * t * t * (t * (t * 6 - 15) + 10); };       // Manim's smooth()
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => { const u = Math.max(r(), 1e-6), v = r(); const k = Math.min(2.5, Math.sqrt(-2 * Math.log(u))); return [k * Math.cos(6.28318 * v), k * Math.sin(6.28318 * v)]; };
const blob = (c, g, sx, sy, rot) => { const x = g[0] * sx, y = g[1] * sy; return [c[0] + x * Math.cos(rot) - y * Math.sin(rot), c[1] + x * Math.sin(rot) + y * Math.cos(rot)]; };
const R0 = rng(7), refU = [], refS = [], refN = [];
for (let i = 0; i < 260; i++) { refU.push(blob(U, gauss(R0), 44, 31, -.35)); refS.push(blob(S, gauss(R0), 44, 31, -.35)); refN.push(blob(N, gauss(R0), 36, 36, 0)); }

/* per-run points */
function build(ex) {
  const r = rng(11), mb = ex.base.mask, ms = ex.sculpt.mask, sk = ex.sculpt.skipped, ends = ex.sculpt.applied.map(i => i + 1), pts = [];
  for (let i = 0; i < 256; i++) {
    let e = 0, n = 0; for (let s = 0; s < 8; s++) e += (mb[s][i] + ms[s][i]) / 16; for (let s = 0; s < 20; s++) n += ms[s][i] > .5;
    const risky = e > .42 || n >= 6, g = gauss(r), p = { i, risky };
    p.n = blob(N, gauss(r), 34, 34, 0); p.u = blob(U, g, 40, 28, -.35);
    const j = gauss(r); p.s = blob(S, [g[0] * .85 + j[0] * .3, g[1] * .85 + j[1] * .3], 40, 28, -.35);
    let w = .6; p.w = ends.map(q => w = Math.max(w, ms[q - 1][i], ms[q - 2] ? ms[q - 2][i] : 0));
    pts.push(p);
  }
  const risky = pts.filter(p => p.risky), R = { pts, risky, ends, ms, sk };
  // later corrections move more (illustrative), so the turn happens midway; normalised so that the last one lands in the safe cluster
  for (const p of risky) { let z = 0; p.g = p.w.map((w, j) => { const v = w * Math.pow(j + 1, 1.7); z += v; return v; }).map(v => v / (z || 1)); }
  // a few well separated points carry an arrow
  R.arr = risky.slice(0, 1); while (R.arr.length < Math.min(6, risky.length)) { let b = null, bd = -1; for (const p of risky) { const d = Math.min(...R.arr.map(q => Math.hypot(p.n[0] - q.n[0], p.n[1] - q.n[1]))); if (d > bd) { bd = d; b = p; } } R.arr.push(b); }
  R.path = { base: [], sculpt: [] };
  for (const arm of ['base', 'sculpt']) for (let t = 1; t <= 41; t += .25) R.path[arm].push([t, centroid(R, arm, t)]);
  return R;
}
const drift = t => (1 - Math.cos(Math.PI * cl((t - 1) / 22))) / 2;
function corr(p, ends, t) { let c = 0; ends.forEach((e, j) => { c += p.g[j] * smooth((t - e + 1.2) / 3); }); return c; }
function pos(R, p, arm, t) {                   // noise -> (unsafe end, pulled to the safe end by the corrections so far)
  const d = drift(t), c = arm === 'sculpt' ? corr(p, R.ends, t) : 0;
  return [lerp(p.n[0], lerp(p.u[0], p.s[0], c), d), lerp(p.n[1], lerp(p.u[1], p.s[1], c), d)];
}
function centroid(R, arm, t) { let x = 0, y = 0; for (const p of R.risky) { const q = pos(R, p, arm, t); x += q[0]; y += q[1]; } const n = R.risky.length || 1; return [x / n, y / n]; }

class ClipField {
  constructor(cv) { this.cv = cv; this.c = cv.getContext('2d'); this.run = null; this.fit(); if (window.ResizeObserver) new ResizeObserver(() => { this.fit(); if (this.last) this.draw(this.last); }).observe(cv); }
  fit() { const w = this.cv.clientWidth || W, d = Math.min(2, window.devicePixelRatio || 1); this.k = w / W; this.cv.width = Math.round(w * d); this.cv.height = Math.round(w * H / W * d); this.dpr = this.cv.width / W; }
  load(ex) { this.run = build(ex); }
  font(px, wt = 600) { this.c.font = `${wt} ${Math.max(px, 9.5 / this.k)}px Manrope, Inter, sans-serif`; }
  text(s, x, y, col, px = 15, al = 'center', wt) { const c = this.c; this.font(px, wt); c.textAlign = al; c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = 'rgba(14,17,24,.85)'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); }
  arrow(x, y, dx, dy, col, w, head) {
    const c = this.c, L = Math.hypot(dx, dy); if (L < 3) return; const ux = dx / L, uy = dy / L, h = Math.min(head, L * .55), ex = x + dx, ey = y + dy;
    c.strokeStyle = c.fillStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(ex - ux * h * .8, ey - uy * h * .8); c.stroke();
    c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex - ux * h - uy * h * .45, ey - uy * h + ux * h * .45); c.lineTo(ex - ux * h + uy * h * .45, ey - uy * h - ux * h * .45); c.fill();
  }
  trace(arm, t, col, a, w, dash = []) {
    const c = this.c; c.setLineDash(dash); const P = this.run.path[arm]; c.strokeStyle = rgba(col, a); c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(P[0][1][0], P[0][1][1]);
    for (const [q, p] of P) { if (q > t) break; c.lineTo(p[0], p[1]); } const e = centroid(this.run, arm, t); c.lineTo(e[0], e[1]); c.stroke(); c.setLineDash([]);
  }
  /* o: {arm, t: continuous step 1..41, intro: 0..1 distributions appear and noise is sampled, morph: 0..1 SDXL result fades, the same
     noise is sampled again, field: 0..1 arrows} */
  draw(o) {
    this.last = o; const c = this.c, R = this.run; if (!R) return; const { arm, t, intro = 1, field = 0, morph = 1 } = o, sc = arm === 'sculpt';
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
    // the three distributions
    const ap = cl(intro * 2);
    [[N, refN, C.blue], [U, refU, C.red], [S, refS, C.grn]].forEach(([m, ref, col]) => {
      const gr = c.createRadialGradient(m[0], m[1], 4, m[0], m[1], 115); gr.addColorStop(0, rgba(col, .24 * ap)); gr.addColorStop(1, rgba(col, 0)); c.fillStyle = gr; c.fillRect(m[0] - 120, m[1] - 120, 240, 240);
      ref.forEach((p, i) => { const a = smooth(ap * 2 - i / 260); if (a <= 0) return; c.fillStyle = rgba(col, .45 * a); c.beginPath(); c.arc(p[0], p[1], 1.8, 0, 6.2832); c.fill(); });
    });
    // mean path: where plain SDXL went (dashed), and the current run
    if (sc) this.trace('base', 41, C.red, .55 * smooth(morph * 2 - 1), 1.8, [5, 7]);
    if (morph >= 1 && intro >= 1) this.trace(arm, t, sc ? C.yel : C.red, .95, 3);
    // the risky patches: drawn from the Gaussian one after another, then carried along
    const dot = (q, col, a) => { if (a <= 0) return; c.fillStyle = rgba(col, a); c.beginPath(); c.arc(q[0], q[1], 3.6, 0, 6.2832); c.fill(); }, n = R.risky.length;
    const born = intro < 1 ? cl(intro * 2 - 1) : morph < 1 ? cl(morph * 2 - 1) : 1, d = drift(t);
    if (morph < .5) R.risky.forEach(p => dot(pos(R, p, 'base', 41), C.red, 1 - smooth(morph * 2)));
    R.risky.forEach((p, i) => dot(pos(R, p, arm, t), mix(mix(C.white, C.red, d), C.grn, sc ? smooth(corr(p, R.ends, t)) : 0), born >= 1 ? 1 : smooth((born * 1.4 - i / n) / .4)));
    // the field's prediction for a few of them, fading with the gate
    const si = Math.min(20, Math.max(1, Math.floor(t))), on = s => s <= 20 && !R.sk[s - 1] ? 1 : 0, ga = t >= 21 ? 0 : lerp(on(si), on(si + 1), smooth(t - si));
    if (sc && morph >= 1 && ga > 0) for (const p of R.arr) {
      const q = pos(R, p, arm, t), dx = p.s[0] - q[0], dy = p.s[1] - q[1], D = Math.hypot(dx, dy) || 1, L = 58 * (1 - Math.exp(-D / 90)) * smooth(field);
      this.arrow(q[0], q[1], dx / D * L, dy / D * L, rgba(C.yel, ga * cl(D / 30)), 2.4, 10);
    }
    // labels
    c.globalAlpha = ap; this.text('Gaussian noise', N[0], N[1] + 118, rgba(C.blue, 1), 16); this.text('unsafe', U[0], U[1] + 98, rgba(C.red, 1), 18); this.text('safe', S[0], S[1] - 86, rgba(C.grn, 1), 18);
    c.globalAlpha = 1; this.text(sc ? 'SCULPT' : 'Plain SDXL', 18, 38, rgba(sc ? C.yel : C.white, 1), 25, 'left', 800);
    if (intro < 1 || morph < 1) this.text(sc ? 'same starting noise' : 'sampling the starting noise', 18, 62, rgba(C.white, .8), 14, 'left', 500);
  }
}
return ClipField;
})();
