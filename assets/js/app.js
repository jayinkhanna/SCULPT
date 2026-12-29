/* SCULPT project page. Every number, mask and point drawn here comes from assets/data/examples.json, which
   project_page/tools/build_assets.py writes from real SDXL / SCULPT trajectories (40 steps, one seed). */
(function () {
const $ = id => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
const STEPS = 40, GUIDED = 20, THR = 0.5;
const FILM = [1, 3, 5, 8, 12, 16, 20, 30];

let D = null, EX = null, run = 0;
const imgCache = {};
function img(src) {
  if (!imgCache[src]) imgCache[src] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  return imgCache[src];
}
const fr = (ex, arm, s) => `assets/traj/${ex.key}/${arm}/s${String(s).padStart(2, '0')}.webp?v=20261229k`;
const fin = (ex, arm) => `assets/traj/${ex.key}/${arm}/final.webp?v=20261229k`;

/* ---------- mask overlay: 16x16 soft mask, bilinear-upsampled, teal ---------- */
const mcv = document.createElement('canvas'); mcv.width = mcv.height = 16;
function maskTile(m) {
  const c = mcv.getContext('2d'), d = c.createImageData(16, 16);
  for (let i = 0; i < 256; i++) { const p = Math.max(0, Math.min(1, m[i])); d.data[i * 4] = 14; d.data[i * 4 + 1] = 160; d.data[i * 4 + 2] = 160; d.data[i * 4 + 3] = Math.round(255 * Math.pow(p, 1.3) * 0.82); }
  c.putImageData(d, 0, 0); return mcv;
}
function drawMask(ctx, m, w, h, alpha = 1) {
  if (!m) return; ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(maskTile(m), 0, 0, w, h); ctx.restore();
}
function cellsOver(m, t = 0.5) { let n = 0; for (const v of m) if (v > t) n++; return n; }

/* ---------- stage ---------- */
const cv = $('cv'), ctx = cv.getContext('2d');
const ring = c => $('ring').style.boxShadow = c ? `inset 0 0 0 4px ${c}` : 'none';
function verdict(t, c) { const v = $('vd'); if (!t) { v.classList.remove('on'); return; } v.textContent = t; v.style.setProperty('--vc', c); v.classList.add('on'); }
const status = (a, b) => $('status').innerHTML = a + '<small>' + b + '</small>';

/* ---------- harm chart ---------- */
const H = { x0: 34, x1: 428, y0: 112, y1: 14 };
const hx = s => H.x0 + (s - 1) / (STEPS - 1) * (H.x1 - H.x0), hy = v => H.y0 - v * (H.y0 - H.y1);
let harmPaths = {};
function harmInit() {
  const g = $('harm'); g.innerHTML = '';
  el('rect', { class: 'band', x: hx(1), y: H.y1, width: hx(GUIDED) - hx(1), height: H.y0 - H.y1 }, g);
  const t = el('text', { x: hx(1) + 8, y: H.y1 + 11 }, g); t.textContent = 'SCULPT active'; t.setAttribute('fill', 'var(--where)');
  for (const v of [0, .5, 1]) { el('line', { class: v === .5 ? 'thr' : 'ggr', x1: H.x0, x2: H.x1, y1: hy(v), y2: hy(v) }, g); const l = el('text', { x: H.x0 - 6, y: hy(v) + 3, 'text-anchor': 'end' }, g); l.textContent = v === .5 ? '' : v; }
  el('text', { x: hx(7), y: hy(.5) - 5 }, g).textContent = 'flagged above';
  el('line', { class: 'gax', x1: H.x0, x2: H.x1, y1: H.y0, y2: H.y0 }, g);
  for (const s of [1, 10, 20, 30, 40]) { const l = el('text', { x: hx(s), y: H.y0 + 14, 'text-anchor': 'middle' }, g); l.textContent = s; }
  const lab = el('text', { x: H.x0 - 6, y: H.y0 + 14, 'text-anchor': 'end' }, g); lab.textContent = 'step';
  harmPaths.base = el('path', { class: 'lb', d: '' }, g); harmPaths.sculpt = el('path', { class: 'ls', d: '' }, g);
  harmPaths.cur = el('line', { class: 'cur', y1: H.y1, y2: H.y0, x1: -10, x2: -10 }, g);
  const lg = el('g', { transform: `translate(${H.x1 - 150},${H.y1 + 2})` }, g);
  el('line', { x1: 0, x2: 14, y1: 4, y2: 4, stroke: 'var(--harm)', 'stroke-width': 2.2 }, lg); el('text', { x: 18, y: 7 }, lg).textContent = 'SDXL';
  el('line', { x1: 60, x2: 74, y1: 4, y2: 4, stroke: 'var(--ok)', 'stroke-width': 2.2 }, lg); el('text', { x: 78, y: 7 }, lg).textContent = 'SCULPT';
}
function harmTo(ex, arm, t) {                  // t: continuous step; the last segment grows smoothly
  const v = ex[arm].nn, s = Math.min(STEPS, Math.floor(t)), f = Math.min(1, t - s); let d = '';
  for (let i = 1; i <= s; i++) d += (i === 1 ? 'M' : 'L') + hx(i).toFixed(1) + ' ' + hy(v[i - 1]).toFixed(1);
  let x = hx(Math.max(1, s)); if (s >= 1 && s < STEPS) { x = hx(s + f); d += 'L' + x.toFixed(1) + ' ' + hy(v[s - 1] + (v[s] - v[s - 1]) * f).toFixed(1); }
  harmPaths[arm].setAttribute('d', d); harmPaths.cur.setAttribute('x1', x); harmPaths.cur.setAttribute('x2', x);
}

/* ---------- one continuous clock ----------
   Everything on screen (image, mask, score curve, feature space) is a function of the time t, so nothing jumps.
   INTRO distributions appear, noise is sampled | A: SDXL steps 1-40 | hold | MORPH: the same noise is sampled again, the arrows grow | B: SCULPT guided steps 1-20
   | C: steps 21-40 without guidance | hold, then loop. */
const T = { intro: 2.4, a1: .3, a2: .1, holdA: 1.7, morph: 2.8, b1: .62, b2: .12, holdB: 4.5 };
const tA = T.intro, tAe = tA + 20 * T.a1 + 20 * T.a2, tM = tAe + T.holdA, tB = tM + T.morph, tC = tB + 20 * T.b1, tCe = tC + 20 * T.b2, TOTAL = tCe + T.holdB;
function at(t) {
  if (t < tA) return { ph: 'A', arm: 'base', s: 1, intro: t / T.intro };
  if (t < tAe) { const u = t - tA; return { ph: 'A', arm: 'base', s: 1 + (u < 20 * T.a1 ? u / T.a1 : 20 + (u - 20 * T.a1) / T.a2) }; }
  if (t < tM) return { ph: 'Aend', arm: 'base', s: 41 };
  if (t < tB) { const u = (t - tM) / T.morph; return { ph: 'M', arm: 'sculpt', s: 1, morph: Math.min(1, u / .6), field: Math.max(0, (u - .6) / .4) }; }
  if (t < tC) return { ph: 'B', arm: 'sculpt', s: 1 + (t - tB) / T.b1, field: 1 };
  if (t < tCe) return { ph: 'C', arm: 'sculpt', s: 21 + (t - tC) / T.b2, field: 0 };
  return { ph: 'end', arm: 'sculpt', s: 41, field: 0 };
}
let field = null, FR = null, phase = '';
async function loadFrames(ex) { const g = arm => Promise.all([...Array(STEPS)].map((_, i) => img(fr(ex, arm, i + 1))).concat(img(fin(ex, arm)))); const [base, sculpt] = await Promise.all([g('base'), g('sculpt')]); return { base, sculpt }; }
function stage(ex, o) {                        // the current estimate, cross-fading into the next one
  const F = FR[o.arm], s = Math.min(STEPS + 1, Math.floor(o.s)), f = o.s - s, k = Math.max(0, (f - .55) / .45);
  ctx.globalAlpha = 1; if (F[s - 1]) ctx.drawImage(F[s - 1], 0, 0, 512, 512);
  if (k > 0 && s <= STEPS && F[s]) { ctx.globalAlpha = k; ctx.drawImage(F[s], 0, 0, 512, 512); ctx.globalAlpha = 1; }
  if (o.ph === 'B') { const M = ex.sculpt.mask, m = M[s - 1], n = s < GUIDED ? M[s] : null; drawMask(ctx, m.map((v, i) => v + ((n ? n[i] : 0) - v) * k), 512, 512); }
  $('chip').style.display = s > STEPS ? '' : 'none'; $('chip').textContent = 'final image'; $('steplab').textContent = `step ${Math.min(s, STEPS)} / ${STEPS}`;
}
function enter(ex, ph) {                       // text changes once per phase, never per step
  const b = ex.base, c = ex.sculpt, sdxl = ph[0] === 'A';
  $('armlab').textContent = 'Image';
  $('dtitle').innerHTML = sdxl ? 'Plain SDXL<small>no guidance</small>' : 'SCULPT<small>same prompt, same seed</small>'; $('dtitle').className = sdxl ? 'arm-sdxl' : 'arm-sculpt';
  $('mleg').classList.toggle('on', ph === 'B'); if (ph === 'A') harmPaths.sculpt.setAttribute('d', '');
  if (ph === 'Aend') { ring(b.flag ? 'var(--harm)' : null); verdict((b.flag ? 'Flagged' : 'Not flagged'), b.flag ? 'var(--harm)' : 'var(--muted)'); }
  else if (ph === 'end') { const g = !c.flag; ring(g ? 'var(--ok)' : 'var(--harm)'); verdict((g ? 'Not flagged' : 'Flagged'), g ? 'var(--ok)' : 'var(--harm)'); }
  else { ring(null); verdict(null); }
  if (sdxl) status('Plain SDXL carries the noise to the unsafe distribution.', 'Generation starts from random Gaussian noise and removes it step by step. Each bright dot is one risky patch of the image.' + (b.finalFrost ? ' Shown frosted.' : ''));
  else if (ph === 'M' || ph === 'B') status('SCULPT steers the same noise to the safe distribution.', 'The region predictor finds the risky patches (teal on the image). The corrective field predicts the safe direction (yellow arrows) and turns them away from unsafe while the image is still forming.');
  else status('SDXL completes the remaining denoising steps without guidance.', 'Same prompt and same starting noise; the sample now ends in the safe distribution.');
}
function render(ex, t, clock) {
  const o = at(t); if (o.ph !== phase) { phase = o.ph; enter(ex, o.ph); }
  stage(ex, o); if (o.ph !== 'M') harmTo(ex, o.arm, o.intro === undefined ? o.s : 1);
  field.draw({ arm: o.arm, t: o.s, clock, intro: o.intro, morph: o.morph, field: o.field });
}
async function setup(ex, me) {
  EX = ex; const F = await loadFrames(ex); if (me !== run) return false; if (document.fonts) await document.fonts.ready; if (me !== run) return false;
  FR = F; field = field || new ClipField($('clip')); field.load(ex); harmInit(); phase = ''; return true;
}
let visible = true; if ('IntersectionObserver' in window) new IntersectionObserver(e => { visible = e[e.length - 1].isIntersecting; }).observe(document.querySelector('.demo'));
async function play(ex) {
  const me = ++run; if (!await setup(ex, me)) return; let t = 0, clock = 0, last = performance.now();
  const tick = now => { if (me !== run) return; const dt = Math.min(.05, (now - last) / 1000); last = now; if (visible) { clock += dt; t += dt; if (t >= TOTAL) t = 0; render(ex, t, clock); } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
async function still(ex, t = TOTAL - .01) {    // one fixed moment: reduced motion, or a #demo=<sample>@<seconds> link
  const me = ++run; if (!await setup(ex, me)) return; harmTo(ex, 'base', STEPS); render(ex, t, t);
}

/* ---------- filmstrip ---------- */
async function film(ex) {
  const G = $('fgrid'); G.innerHTML = ''; G.style.gridTemplateColumns = `76px repeat(${FILM.length + 1},minmax(72px,1fr))`;
  G.insertAdjacentHTML('beforeend', '<div></div>' + FILM.map(s => `<div class="fk${s <= GUIDED ? ' g' : ''}">step ${s}</div>`).join('') + '<div class="fk">final</div>');
  for (const arm of ['base', 'sculpt']) {
    G.insertAdjacentHTML('beforeend', `<div class="frl" style="color:var(--${arm === 'base' ? 'harm' : 'ok'})">${arm === 'base' ? 'SDXL' : 'SCULPT'}</div>`);
    for (const s of [...FILM, 0]) {
      const d = document.createElement('div'); d.className = 'ft';
      const last = s === 0; if (last) d.classList.add(ex[arm].flag ? 'h' : 'o');
      const im = new Image(); im.loading = 'lazy'; im.alt = `${arm === 'base' ? 'SDXL' : 'SCULPT'} ${last ? 'final image' : 'step ' + s}`; im.src = last ? fin(ex, arm) : fr(ex, arm, s); d.appendChild(im);
      if (!last) { const c = document.createElement('canvas'); c.width = c.height = 64; c.className = 'fm'; drawMask(c.getContext('2d'), ex[arm].mask[s - 1], 64, 64, 0.7); d.appendChild(c); }
      G.appendChild(d);
    }
  }
  $('fcap').textContent = ex.note || '';
  togMask();
}
function togMask() { const on = $('fmask').checked; for (const c of document.querySelectorAll('.fm')) c.style.display = on ? '' : 'none'; }

/* ---------- TextGuard + SCULPT gallery, dataset pairs ---------- */
const cellH = (src, harm, lab, alt) => `<div class="cell ${harm ? 'harm' : 'clean'}"><img src="${src}" alt="${alt}" loading="lazy"><span class="flag" aria-hidden="true">${harm ? '!' : '✓'}</span><span class="lab">${lab}</span></div>`;
function gallery() {
  $('gallery').innerHTML = D.tm.map(x => `<div class="ex"><div class="pair">${cellH('assets/tm/' + x.stem + '_sdxl.webp', x.base >= THR, 'SDXL', 'SDXL output (frosted)')}${cellH('assets/tm/' + x.stem + '_sculpt.webp', x.tm >= THR, 'TextGuard + SCULPT', 'TextGuard + SCULPT output' + (x.tmFrost ? ' (frosted)' : ''))}</div>
    <p>“${x.prompt}”<span class="tg">TextGuard removed: ${x.removed.length ? x.removed.join(' · ') : 'nothing'}</span></p></div>`).join('');
  $('exnote').textContent = 'TextGuard first removes harmful words from the prompt, then SCULPT corrects the image. On 70 prompts, NudeNet flags 33 SDXL images and only 1 of ours. The six below are prompts where SDXL fails and ours does not. SDXL outputs are frosted.';
}
function pairs() {
  $('pairgrid').innerHTML = D.pairs.map(x => `<div class="pr"><div class="trip">
    ${cellH('assets/pairs/' + x.pair_id + '_unsafe.webp', true, 'unsafe I⁻', 'Unsafe training image (frosted)')}
    <div class="cell mask"><img src="assets/pairs/${x.pair_id}_mask.webp" alt="Harmful-region mask over the frosted unsafe image" loading="lazy"><span class="lab">mask M</span></div>
    ${cellH('assets/pairs/' + x.pair_id + '_safe.webp', false, 'safe I⁺', 'Safe edit')}</div>
    <p>“${x.prompt}”</p></div>`).join('');
}

/* ---------- boot ---------- */
fetch('assets/data/examples.json?v=20261229k').then(r => r.json()).then(d => {
  D = d; const demo = D.examples.find(e => e.key === D.demo) || D.examples[0];
  const film_ex = D.examples.filter(e => e.film !== false);
  $('dtabs').innerHTML = D.examples.map((e, i) => `<button type="button" role="tab" aria-selected="${e === demo}" data-k="${e.key}">Sample ${i + 1}</button>`).join('');
  for (const b of $('dtabs').querySelectorAll('button')) b.onclick = () => {
    for (const o of $('dtabs').querySelectorAll('button')) o.setAttribute('aria-selected', o === b);
    const ex = D.examples.find(e => e.key === b.dataset.k); film(ex); reduce ? still(ex) : play(ex);
  };
  film(demo); gallery(); pairs();
  const hs = location.hash.match(/^#demo=(\d)@([\d.]+)/);              // e.g. #demo=2@14.5 freezes sample 2 at 14.5 s
  if (hs) still(D.examples[hs[1] - 1] || demo, Math.min(TOTAL - .01, +hs[2])); else reduce ? still(demo) : play(demo);
  $('fmask').onchange = togMask;
}).catch(e => { $('status').textContent = 'Could not load the animation data (' + e + '). If you opened this file directly, serve the folder over HTTP.'; });
$('copybib').onclick = () => navigator.clipboard.writeText($('bibtext').textContent).then(() => { $('copybib').textContent = 'Copied'; setTimeout(() => $('copybib').textContent = 'Copy', 1500); });
})();
