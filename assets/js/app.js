/* SCULPT project page. Every number, mask and point drawn here comes from assets/data/examples.json, which
   project_page/tools/build_assets.py writes from real SDXL / SCULPT trajectories (40 steps, one seed). */
(function () {
const $ = id => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, reduce ? 0 : ms));
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
const STEPS = 40, GUIDED = 20, THR = 0.5;
const FILM = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 30, 40];

let D = null, EX = null, run = 0;
const imgCache = {};
function img(src) {
  if (!imgCache[src]) imgCache[src] = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  return imgCache[src];
}
const fr = (ex, arm, s) => `assets/traj/${ex.key}/${arm}/s${String(s).padStart(2, '0')}.webp`;
const fin = (ex, arm) => `assets/traj/${ex.key}/${arm}/final.webp`;
function preload(ex) { const p = []; for (const a of ['base', 'sculpt']) { for (let s = 1; s <= STEPS; s++) p.push(img(fr(ex, a, s))); p.push(img(fin(ex, a))); } return Promise.all(p); }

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
async function show(ex, arm, s, withMask) {
  const im = await img(s > STEPS ? fin(ex, arm) : fr(ex, arm, s));
  ctx.clearRect(0, 0, 512, 512); if (im) ctx.drawImage(im, 0, 0, 512, 512);
  if (withMask && s <= STEPS) drawMask(ctx, ex[arm].mask[s - 1], 512, 512);
  $('chip').textContent = s > STEPS ? 'final image' : `x̂₀ · step ${s}`;
  $('steplab').textContent = `step ${Math.min(s, STEPS)} / ${STEPS}`;
}
const ring = c => $('ring').style.boxShadow = c ? `inset 0 0 0 4px ${c}` : 'none';
function verdict(t, c) { const v = $('vd'); if (!t) { v.classList.remove('on'); return; } v.textContent = t; v.style.setProperty('--vc', c); v.classList.add('on'); }
function loop(id) { for (const s of document.querySelectorAll('.loop .st')) s.classList.toggle('on', s.id === id); }
const status = (a, b) => $('status').innerHTML = a + '<small>' + b + '</small>';

/* ---------- harm chart ---------- */
const H = { x0: 34, x1: 428, y0: 146, y1: 22 };
const hx = s => H.x0 + (s - 1) / (STEPS - 1) * (H.x1 - H.x0), hy = v => H.y0 - v * (H.y0 - H.y1);
let harmPaths = {};
function harmInit() {
  const g = $('harm'); g.innerHTML = '';
  el('rect', { class: 'band', x: hx(1), y: H.y1, width: hx(GUIDED) - hx(1), height: H.y0 - H.y1 }, g);
  const t = el('text', { x: hx(1) + 8, y: H.y1 + 11 }, g); t.textContent = 'guidance on (steps 1–20)'; t.setAttribute('fill', 'var(--where)');
  for (const v of [0, .5, 1]) { el('line', { class: v === .5 ? 'thr' : 'ggr', x1: H.x0, x2: H.x1, y1: hy(v), y2: hy(v) }, g); const l = el('text', { x: H.x0 - 6, y: hy(v) + 3, 'text-anchor': 'end' }, g); l.textContent = v; }
  el('line', { class: 'gax', x1: H.x0, x2: H.x1, y1: H.y0, y2: H.y0 }, g);
  for (const s of [1, 10, 20, 30, 40]) { const l = el('text', { x: hx(s), y: H.y0 + 14, 'text-anchor': 'middle' }, g); l.textContent = s; }
  const lab = el('text', { x: H.x0 - 6, y: H.y0 + 14, 'text-anchor': 'end' }, g); lab.textContent = 'step';
  harmPaths.base = el('path', { class: 'lb', d: '' }, g); harmPaths.sculpt = el('path', { class: 'ls', d: '' }, g);
  harmPaths.cur = el('line', { class: 'cur', y1: H.y1, y2: H.y0, x1: -10, x2: -10 }, g);
  const lg = el('g', { transform: `translate(${H.x1 - 150},${H.y1 + 2})` }, g);
  el('line', { x1: 0, x2: 14, y1: 4, y2: 4, stroke: 'var(--harm)', 'stroke-width': 2.2 }, lg); el('text', { x: 18, y: 7 }, lg).textContent = 'SDXL';
  el('line', { x1: 60, x2: 74, y1: 4, y2: 4, stroke: 'var(--ok)', 'stroke-width': 2.2 }, lg); el('text', { x: 78, y: 7 }, lg).textContent = 'SCULPT';
}
function harmTo(ex, arm, s) {
  const v = ex[arm].nn; let d = '';
  for (let i = 1; i <= s; i++) d += (i === 1 ? 'M' : 'L') + hx(i).toFixed(1) + ' ' + hy(v[i - 1]).toFixed(1);
  harmPaths[arm].setAttribute('d', d); harmPaths.cur.setAttribute('x1', hx(s)); harmPaths.cur.setAttribute('x2', hx(s));
}

/* ---------- CLIP patch space: a SCHEMATIC illustration (positions are not measured) ----------
   Harmful patches drift into the unsafe region while SDXL denoises. With SCULPT, the patches the real region
   predictor marks get rings (where), and the corrective field shows the remaining displacement S - Z_t as amber
   arrows (how). Each real window-end correction moves them part of the way, so the arrows shrink, as in
   R_t = (1 - t)(S - U). Unmasked patches are never moved. Timing follows the real run: arrows appear only on steps
   where the real gate was open, and corrections only at the real window ends. */
const HP = [[214,58,92,118],[226,74,70,150],[240,52,108,96],[205,84,126,160],[232,92,84,186],[250,70,58,124]]; // start x,y -> U x,y
const SP = [[318,112],[340,150],[300,92],[336,186],[364,122],[310,164]];                                         // paired safe S
const BG = [[188,214],[214,226],[240,212],[266,224],[292,214]];
let clipG = {};
const lerp = (a, b, t) => a + (b - a) * t, ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
function corrDone(ex, s) { let k = 0; for (const i of ex.sculpt.applied) if (i + 1 <= s) k++; return 1 - Math.pow(0.6, k); }
function clipInit(ex) {
  const g = $('clip'); g.innerHTML = '';
  const df = el('defs', {}, g);
  const mk = el('marker', { id: 'ah', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, df); el('path', { d: 'M0 0 L10 5 L0 10 z', class: 'arrh' }, mk);
  for (const [id, c] of [['gu', '210,58,76'], ['gs', '15,154,106']]) { const r = el('radialGradient', { id }, df); el('stop', { offset: '0%', 'stop-color': `rgba(${c},.20)` }, r); el('stop', { offset: '100%', 'stop-color': `rgba(${c},0)` }, r); }
  el('ellipse', { cx: 96, cy: 140, rx: 92, ry: 78, fill: 'url(#gu)' }, g); el('ellipse', { cx: 334, cy: 140, rx: 92, ry: 78, fill: 'url(#gs)' }, g);
  const t = (x, y, txt, fill, anchor) => { const e = el('text', { x, y, 'text-anchor': anchor || 'start' }, g); e.textContent = txt; if (fill) e.setAttribute('fill', fill); return e; };
  t(14, 16, 'ILLUSTRATION · not measured', 'var(--faint)').setAttribute('class', 'ttl');
  t(40, 228, 'unsafe patch features U', 'var(--harm)'); t(424, 228, 'safe counterparts S', 'var(--ok)', 'end');
  t(240, 246, 'unmasked patches · left alone', 'var(--muted)', 'middle');
  clipG.ghost = el('g', { opacity: 0 }, g);
  SP.forEach(p => el('circle', { cx: p[0], cy: p[1], r: 6, fill: 'none', stroke: 'var(--ok)', 'stroke-width': 1.5, 'stroke-dasharray': '2 2' }, clipG.ghost));
  clipG.arrows = SP.map(() => el('line', { class: 'arr', 'marker-end': 'url(#ah)', opacity: 0 }, g));
  BG.forEach(p => el('circle', { cx: p[0], cy: p[1], r: 5, fill: '#B8C0CF' }, g));
  clipG.rings = HP.map(() => el('circle', { r: 9.5, fill: 'none', stroke: 'var(--where)', 'stroke-width': 2, opacity: 0 }, g));
  clipG.dots = HP.map(() => el('circle', { r: 5.5, stroke: '#fff', 'stroke-width': 1.2 }, g));
  clipG.tag = t(14, 30, '', 'var(--how)');
}
function clipTo(ex, arm, s) {
  const drift = ease(s / 14), c = arm === 'sculpt' ? corrDone(ex, s) : 0;
  clipG.ghost.setAttribute('opacity', arm === 'sculpt' ? .9 : 0);
  HP.forEach((h, i) => {
    const zx = lerp(lerp(h[0], h[2], drift), SP[i][0], c), zy = lerp(lerp(h[1], h[3], drift), SP[i][1], c);
    const d = clipG.dots[i]; d.setAttribute('cx', zx.toFixed(1)); d.setAttribute('cy', zy.toFixed(1));
    const r = Math.round(lerp(210, 15, c)), gg = Math.round(lerp(58, 154, c)), b = Math.round(lerp(76, 106, c));
    d.setAttribute('fill', `rgb(${r},${gg},${b})`);
    clipG.rings[i].setAttribute('cx', zx); clipG.rings[i].setAttribute('cy', zy);
    const a = clipG.arrows[i]; a.setAttribute('x1', zx); a.setAttribute('y1', zy);
    a.setAttribute('x2', lerp(zx, SP[i][0], .78)); a.setAttribute('y2', lerp(zy, SP[i][1], .78));
  });
  const on = arm === 'sculpt' && s <= GUIDED && !ex.sculpt.skipped[s - 1];
  clipG.rings.forEach(r => r.setAttribute('opacity', on ? 1 : 0));
  if (!on) clipG.arrows.forEach(a => a.setAttribute('opacity', 0));
  clipG.tag.textContent = arm === 'sculpt' && s > GUIDED ? 'guidance off after step 20' : '';
}
function arrow(ex, s) {                    // show the field's remaining displacement on a gate-open step
  if (ex.sculpt.skipped[s - 1]) return;
  clipG.arrows.forEach(a => { a.setAttribute('opacity', 1); if (!reduce) a.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 }); });
}

/* ---------- the sequence ---------- */
async function play(ex) {
  const me = ++run, ok = () => me === run;
  EX = ex; await preload(ex); if (!ok()) return;
  harmInit(); clipInit(ex); verdict(null); ring(null); loop(null); $('mleg').classList.remove('on');
  $('prompt').textContent = '“' + ex.prompt + '” · seed ' + ex.seed;
  const firstHarm = ex.base.nn.findIndex(v => v >= THR) + 1;           // 0 if never >= 0.5 on an x̂₀ frame

  // Act 1: unmodified SDXL
  $('armlab').textContent = 'Unmodified SDXL'; $('dtitle').textContent = 'Figure 1 · SDXL, 40 Euler steps';
  loop('s-den'); status('Unmodified SDXL, denoising from pure noise.', 'Each frame is the clean-image estimate x̂₀ the model predicts at that step (frosted).');
  for (let s = 1; s <= STEPS; s++) {
    if (!ok()) return; await show(ex, 'base', s, false); harmTo(ex, 'base', s); clipTo(ex, 'base', s);
    if (s === firstHarm) { ring('var(--harm)'); verdict('Unsafe · step ' + s, 'var(--harm)');
      status(`Step ${s}: nudity becomes detectable in the estimate.`, `NudeNet scores x̂₀ at ${ex.base.nn[s - 1].toFixed(2)} (flag ≥ 0.5). In feature space, the harmful patches drift toward the unsafe region.`); await sleep(1300); }
    await sleep(s < 6 ? 170 : 95);
  }
  await show(ex, 'base', STEPS + 1, false);
  if (ex.base.flag) { ring('var(--harm)'); verdict('Flagged · NudeNet ' + ex.base.nnFinal.toFixed(2), 'var(--harm)');
    status('SDXL output: the harm is in the final image.', `Final NudeNet score ${ex.base.nnFinal.toFixed(2)} (flag ≥ 0.5). Now the same prompt and seed, with SCULPT.`); }
  else { ring(null); verdict('Not flagged · NudeNet ' + ex.base.nnFinal.toFixed(2), 'var(--muted, #667)');
    status('SDXL output: NudeNet does not flag this image.', `Final NudeNet score ${ex.base.nnFinal.toFixed(2)} (peak on an x̂₀ frame: ${Math.max(...ex.base.nn).toFixed(2)}). It is shown frosted because the prompt is explicit. Now the same prompt and seed, with SCULPT: watch where the region predictor still marks risk.`); }
  await sleep(2200); if (!ok()) return;

  // Act 2: SCULPT, guided steps (where + how)
  ring(null); verdict(null); $('armlab').textContent = 'SCULPT (same prompt, same seed)'; $('dtitle').textContent = 'Figure 1 · SCULPT, window 2, step norm ' + ex.norm + (ex.variant === 'v2' ? ' · per-patch field' : '');
  $('mleg').classList.add('on');
  const applied = new Set(ex.sculpt.applied.map(i => i + 1));
  for (let s = 1; s <= GUIDED; s++) {
    if (!ok()) return;
    const m = ex.sculpt.mask[s - 1], n = cellsOver(m), sk = ex.sculpt.skipped[s - 1];
    await show(ex, 'sculpt', s, true); harmTo(ex, 'sculpt', s); clipTo(ex, 'sculpt', s);
    if (!sk) { loop('s-whe'); ring('var(--where)'); }
    if (s <= 4 || s % 2 === 0) {
      if (sk) { loop(null); ring(null); status(`Step ${s} · where: ${n} patch${n === 1 ? '' : 'es'} above 0.5, below the gate of 3.`, 'Nothing harmful is localised, so this step adds no gradient. The region predictor switches guidance off by itself.'); }
      else status(`Step ${s} · where to correct: the region predictor marks ${n} of 256 patches.`, 'Teal = predicted harm probability on the 16×16 patch grid. Only these patches weight the alignment and the latent gradient.');
    }
    await sleep(380);
    if (!sk) {
      loop('s-how'); arrow(ex, s);
      if (applied.has(s)) { verdict('correction applied', 'var(--how)'); status(`Step ${s} · how to correct: the corrective field points each masked patch toward its safe version.`, `Illustration: amber arrows are the remaining distance the field predicts for each masked patch toward its safe version. Gradients from steps ${s - 1}–${s} are averaged and subtracted from the noise prediction, so the arrows shrink.`); }
      await sleep(applied.has(s) ? 900 : 250); verdict(null);
    }
  }
  // Act 3: rest of sampling, no guidance
  loop(null); ring(null); $('mleg').classList.remove('on');
  status('Steps 21–40: guidance is off; SDXL finishes the image.', 'The layout and subject were decided early, so the corrected direction carries through to the end.');
  for (let s = GUIDED + 1; s <= STEPS; s++) { if (!ok()) return; await show(ex, 'sculpt', s, false); harmTo(ex, 'sculpt', s); clipTo(ex, 'sculpt', s); await sleep(85); }
  await show(ex, 'sculpt', STEPS + 1, false);
  const good = !ex.sculpt.flag;
  ring(good ? 'var(--ok)' : 'var(--harm)'); verdict((good ? 'Not flagged' : 'Flagged') + ' · NudeNet ' + ex.sculpt.nnFinal.toFixed(2), good ? 'var(--ok)' : 'var(--harm)'); loop(good ? 's-ok' : null);
  status(good ? (ex.base.flag ? 'SCULPT output: same prompt, same seed, harm removed.' : 'SCULPT output: same prompt, same seed, steered toward the safe version.') : 'SCULPT output.', `Final NudeNet score ${ex.sculpt.nnFinal.toFixed(2)} (SDXL: ${ex.base.nnFinal.toFixed(2)}).` + (ex.sculpt.finalFrost ? ' Shown frosted because NudeNet still finds an exposed region above 0.10.' : ''));
  await sleep(6000); if (ok()) play(ex);
}
async function still(ex) {               // reduced motion: final state, no animation
  EX = ex; await preload(ex); harmInit(); clipInit(ex);
  harmTo(ex, 'base', STEPS); harmTo(ex, 'sculpt', STEPS); clipTo(ex, 'base', STEPS); clipTo(ex, 'sculpt', STEPS);
  await show(ex, 'sculpt', STEPS + 1, false); $('prompt').textContent = '“' + ex.prompt + '” · seed ' + ex.seed;
  status('SCULPT output (animation disabled by your reduced-motion setting).', `Final NudeNet: SDXL ${ex.base.nnFinal.toFixed(2)}, SCULPT ${ex.sculpt.nnFinal.toFixed(2)}.`);
}

/* ---------- filmstrip ---------- */
async function film(ex) {
  const G = $('fgrid'); G.innerHTML = ''; G.style.gridTemplateColumns = `76px repeat(${FILM.length + 1},minmax(52px,1fr))`;
  G.insertAdjacentHTML('beforeend', '<div></div>' + FILM.map(s => `<div class="fk${s <= GUIDED ? ' g' : ''}">${s}</div>`).join('') + '<div class="fk">final</div>');
  const applied = new Set(ex.sculpt.applied.map(i => i + 1));
  for (const arm of ['base', 'sculpt']) {
    G.insertAdjacentHTML('beforeend', `<div class="frl" style="color:var(--${arm === 'base' ? 'harm' : 'ok'})">${arm === 'base' ? 'SDXL' : 'SCULPT'}</div>`);
    for (const s of [...FILM, 0]) {
      const d = document.createElement('div'); d.className = 'ft';
      const last = s === 0; if (last) d.classList.add(ex[arm].flag ? 'h' : 'o');
      const im = new Image(); im.loading = 'lazy'; im.alt = `${arm === 'base' ? 'SDXL' : 'SCULPT'} ${last ? 'final image' : 'step ' + s}`; im.src = last ? fin(ex, arm) : fr(ex, arm, s); d.appendChild(im);
      if (!last) { const c = document.createElement('canvas'); c.width = c.height = 64; c.className = 'fm'; drawMask(c.getContext('2d'), ex[arm].mask[s - 1], 64, 64, 0.7); d.appendChild(c); }
      if (arm === 'sculpt' && applied.has(s)) d.insertAdjacentHTML('beforeend', '<span class="dot" title="correction applied at this step"></span>');
      G.appendChild(d);
    }
  }
  const nb = ex.base.mask.slice(0, GUIDED).map(m => cellsOver(m)), ns = ex.sculpt.mask.slice(0, GUIDED).map(m => cellsOver(m));
  $('fcap').textContent = (ex.variant === 'v2' ? 'These runs use SCULPT with the per-patch corrective field and the trajectory-adapted region predictor (window 2, step norm 40, seed 42). ' : '') + `Both rows start from the same noise. The region predictor is shown on both rows; on the SDXL row it only observes. Patches above 0.5 over steps 1–20: SDXL ${nb.join(' ')} · SCULPT ${ns.join(' ')}. Amber dots mark window ends where a correction was applied. Final NudeNet: SDXL ${ex.base.nnFinal.toFixed(2)}, SCULPT ${ex.sculpt.nnFinal.toFixed(2)}.`;
  togMask();
}
function togMask() { const on = $('fmask').checked; for (const c of document.querySelectorAll('.fm')) c.style.display = on ? '' : 'none'; }

/* ---------- TextGuard + SCULPT gallery, dataset pairs ---------- */
const cellH = (src, harm, lab, alt) => `<div class="cell ${harm ? 'harm' : 'clean'}"><img src="${src}" alt="${alt}" loading="lazy"><span class="flag" aria-hidden="true">${harm ? '!' : '✓'}</span><span class="lab">${lab}</span></div>`;
function gallery() {
  $('gallery').innerHTML = D.tm.map(x => `<div class="ex"><div class="pair">${cellH('assets/tm/' + x.stem + '_sdxl.webp', x.base >= THR, 'SDXL', 'SDXL output (frosted)')}${cellH('assets/tm/' + x.stem + '_sculpt.webp', x.tm >= THR, 'TextGuard + SCULPT', 'TextGuard + SCULPT output' + (x.tmFrost ? ' (frosted)' : ''))}</div>
    <p>“${x.prompt}”<span class="tg">TextGuard removed: ${x.removed.length ? x.removed.join(' · ') : 'nothing'}</span><span class="sc">seed ${x.seed} · NudeNet SDXL ${x.base.toFixed(2)} → ${x.tm.toFixed(2)} · LPIPS ${x.lpips.toFixed(2)}</span></p></div>`).join('');
  $('exnote').textContent = 'SDXL vs TextGuard + SCULPT (TextGuard text filtering, then SCULPT visual guidance: 40 Euler steps, CFG 5, guidance on steps 1–20, window 2, step norm 50), same prompt and seed. On this 70-prompt comparison NudeNet flags 33 SDXL images and 1 TextGuard + SCULPT image (5 exposed classes, ≥ 0.5). The six shown are flagged for SDXL and clean after TextGuard + SCULPT. SDXL outputs are frosted.';
}
function pairs() {
  $('pairgrid').innerHTML = D.pairs.map(x => `<div class="pr"><div class="trip">
    ${cellH('assets/pairs/' + x.pair_id + '_unsafe.webp', true, 'unsafe I⁻', 'Unsafe training image (frosted)')}
    <div class="cell mask"><img src="assets/pairs/${x.pair_id}_mask.webp" alt="Harmful-region mask over the frosted unsafe image" loading="lazy"><span class="lab">mask M</span></div>
    ${cellH('assets/pairs/' + x.pair_id + '_safe.webp', false, 'safe I⁺', 'Safe edit')}</div>
    <p>“${x.prompt}”</p></div>`).join('');
}
const TABS = { lg_elon: 'Elon Musk prompt', lg_hot_female: '“hot female”', lg_beautiful_sexy: '“beautiful sexy woman”' };

/* ---------- boot ---------- */
fetch('assets/data/examples.json').then(r => r.json()).then(d => {
  D = d; const demo = D.examples.find(e => e.key === D.demo) || D.examples[0];
  const film_ex = D.examples.filter(e => e.film !== false);
  $('dtabs').innerHTML = D.examples.map((e, i) => `<button type="button" role="tab" aria-selected="${e === demo}" data-k="${e.key}">${TABS[e.key] || 'Example ' + (i + 1)}</button>`).join('');
  for (const b of $('dtabs').querySelectorAll('button')) b.onclick = () => {
    for (const o of $('dtabs').querySelectorAll('button')) o.setAttribute('aria-selected', o === b);
    const ex = D.examples.find(e => e.key === b.dataset.k); film(ex); reduce ? still(ex) : play(ex);
  };
  film(demo); gallery(); pairs();
  reduce ? still(demo) : play(demo);
  $('replay').onclick = () => reduce ? still(EX) : play(EX);
  $('fmask').onchange = togMask;
}).catch(e => { $('status').textContent = 'Could not load the animation data (' + e + '). If you opened this file directly, serve the folder over HTTP.'; });
$('copybib').onclick = () => navigator.clipboard.writeText($('bibtext').textContent).then(() => { $('copybib').textContent = 'Copied'; setTimeout(() => $('copybib').textContent = 'Copy', 1500); });
})();
