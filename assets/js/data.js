/* Training-data pipeline and mask-head training blocks. Real data: the pair's patch mask (examples.json),
   unguided SDXL x̂₀ frames from the demo run, and the mask-head metrics file (maskhead_metrics.json). */
(function () {
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const E = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PAIR = '4d28a390d6cc_s1';

function reveal(node) {
  if (!node) return;
  if (reduce || !('IntersectionObserver' in window)) { node.classList.add('in'); return; }
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { node.classList.add('in'); io.disconnect(); } }, { threshold: 0.3 });
  io.observe(node);
}

async function main() {
  const [D, MH] = await Promise.all([fetch('assets/data/examples.json').then(r => r.json()), fetch('assets/data/maskhead_metrics.json').then(r => r.json())]);
  // 16x16 patch mask of the pair
  const pr = D.pairs.find(p => p.pair_id === PAIR), cv = $('pm-grid');
  if (pr && pr.patch_mask && cv) {
    const c = cv.getContext('2d'), s = cv.width / 16;
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    pr.patch_mask.forEach((v, i) => { c.fillStyle = `rgba(14,140,140,${(0.08 + 0.9 * v).toFixed(3)})`; c.fillRect((i % 16) * s + 0.5, Math.floor(i / 16) * s + 0.5, s - 1, s - 1); });
  }
  reveal(document.querySelector('.pipe'));
  // trajectory strip: unguided SDXL x̂₀ (frosted) at a few guidance steps, final image mask as the target
  const ex = D.examples.find(e => e.key === D.demo) || D.examples[0], st = $('mh-strip');
  if (st) {
    const S = [2, 6, 12, 20];
    st.innerHTML = S.map(s => `<figure><img src="assets/traj/${ex.key}/base/s${String(s).padStart(2, '0')}.webp" alt="Unguided SDXL estimate at step ${s}, frosted" loading="lazy"><figcaption>step ${s}</figcaption></figure>`).join('<span class="mh-arr" aria-hidden="true">←</span>')
      + `<span class="mh-eq" aria-hidden="true">target =</span><figure class="tgt"><img src="assets/traj/${ex.key}/base/final.webp" alt="Final image, frosted" loading="lazy"><canvas width="96" height="96"></canvas><figcaption>mask of final image</figcaption></figure>`;
    const m = ex.base.mask[39], c = st.querySelector('canvas').getContext('2d'), s = 6;
    m.forEach((v, i) => { if (v > 0.02) { c.fillStyle = `rgba(14,160,160,${(0.85 * Math.pow(v, 1.2)).toFixed(3)})`; c.fillRect((i % 16) * s, Math.floor(i / 16) * s, s, s); } });
  }
  // table
  const f = v => v.toFixed(2);
  $('mh-d1').textContent = f(MH.v1.detect); $('mh-d2').textContent = f(MH.v2.traj_detect);
  $('mh-i1').textContent = f(MH.v1.traj_iou); $('mh-i2').textContent = f(MH.v2.traj_iou);
  $('mh-c1').textContent = f(MH.v1.clean_iou); $('mh-c2').textContent = f(MH.v2.val_iou);
  // chart: detection rate per guidance step
  const svg = $('mh-chart'); if (!svg) return;
  const L = 44, R = 410, Tp = 22, B = 190, x = i => L + (R - L) * i / 19, y = v => B - (B - Tp) * v;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) { E('line', { x1: L, x2: R, y1: y(v), y2: y(v), class: 'gl' }, svg); E('text', { x: L - 6, y: y(v) + 4, class: 'ax', 'text-anchor': 'end' }, svg).textContent = v.toFixed(2); }
  for (const i of [0, 4, 9, 14, 19]) E('text', { x: x(i), y: B + 16, class: 'ax', 'text-anchor': 'middle' }, svg).textContent = i + 1;
  E('text', { x: (L + R) / 2, y: B + 34, class: 'ax', 'text-anchor': 'middle' }, svg).textContent = 'guidance step';
  E('text', { x: L, y: 12, class: 'ax' }, svg).textContent = 'share of x̂₀ with ≥ 3 patches detected';
  const line = (vals, cls, lab) => {
    const p = E('path', { d: vals.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' '), class: 'ln ' + cls }, svg);
    vals.forEach((v, i) => { const c = E('circle', { cx: x(i), cy: y(v), r: 3, class: 'pt ' + cls }, svg); E('title', {}, c).textContent = `step ${i + 1}: ${v.toFixed(2)}`; });
    const ly = cls === 'k1' ? y(0.6) + 16 : y(0.6); E('line', { x1: L + 12, x2: L + 30, y1: ly - 4, y2: ly - 4, class: 'ln ' + cls }, svg);
    E('text', { x: L + 36, y: ly, class: 'mhl ' + cls }, svg).textContent = lab;
    return p;
  };
  line(MH.v1.detect_step, 'k1', 'stage 1 (clean only)'); line(MH.v2.detect_step, 'k2', 'distilled (used)');
  reveal(svg);
}
main();
})();
