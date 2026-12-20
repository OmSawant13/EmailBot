import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'framer-motion';
import { INK, SAFFRON, CORAL, PAPER, serif, ease } from './tokens';
import { KineticTitle, MagneticButton } from './kit';

// The hero: ~1,500 tiny envelopes drifting in chaos (they scatter away from the cursor).
// Scrolling sorts them: important mail flies to "Needs you", the rest into tidy columns,
// junk falls off the page and scams are caught in red. Canvas 2D, paused when off screen.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);

function computeLayout(w, h) {
  const wide = w >= 960;
  const x0 = wide ? w * 0.5 : w * 0.07;
  const x1 = w * (wide ? 0.93 : 0.93);
  const y0 = wide ? h * 0.2 : h * 0.47;
  const cellW = 13; const cellH = 10;
  return { wide, x0, x1, y0, cellW, cellH, colGap: 26, h, w };
}

function assignTargets(parts, L) {
  const width = L.x1 - L.x0;
  // "Needs you" band
  const imp = parts.filter((p) => p.kind === 'imp');
  const perRow = Math.max(8, Math.floor(width / L.cellW));
  imp.forEach((p, i) => { p.tx = L.x0 + (i % perRow) * L.cellW; p.ty = L.y0 + Math.floor(i / perRow) * L.cellH; });
  const bandBottom = L.y0 + Math.ceil(imp.length / perRow) * L.cellH;
  // three section columns
  const colW = (width - 2 * L.colGap) / 3;
  const perCol = Math.max(4, Math.floor(colW / L.cellW));
  const cols = [[], [], []];
  parts.filter((p) => p.kind === 'norm').forEach((p, i) => cols[i % 3].push(p));
  const colTop = bandBottom + 54;
  cols.forEach((list, c) => list.forEach((p, i) => {
    p.tx = L.x0 + c * (colW + L.colGap) + (i % perCol) * L.cellW;
    p.ty = colTop + Math.floor(i / perCol) * L.cellH;
  }));
  const colBottom = colTop + Math.ceil(cols[0].length / perCol) * L.cellH;
  // scams: a small quarantined block
  const scam = parts.filter((p) => p.kind === 'scam');
  const scamY = colBottom + 50;
  scam.forEach((p, i) => { p.tx = L.x0 + (i % 12) * L.cellW; p.ty = scamY + Math.floor(i / 12) * L.cellH; });
  // junk falls off the bottom
  parts.filter((p) => p.kind === 'noise').forEach((p) => { p.tx = p.hx; p.ty = L.h + 40 + Math.random() * 160; });
  return {
    band: { x: L.x0, y: L.y0 - 30 },
    cols: [0, 1, 2].map((c) => ({ x: L.x0 + c * (colW + L.colGap), y: colTop - 28 })),
    scam: { x: L.x0, y: scamY - 28, w: Math.min(12, Math.max(scam.length, 1)) * L.cellW, rows: Math.ceil(scam.length / 12) },
  };
}

export default function ParticleHero({ onLogin, loading }) {
  const section = useRef(null);
  const canvas = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const [labels, setLabels] = useState(null);

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv.getContext('2d');
    let w = 0; let h = 0; let dpr = 1; let parts = []; let raf = 0; let visible = true;
    const mouse = { x: -9999, y: -9999 };

    const build = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      const n = Math.round(clamp((w * h) / 820, 500, 1500));
      parts = Array.from({ length: n }, (_, i) => {
        const r = (i * 0.618034) % 1; // even spread of kinds
        const kind = r < 0.07 ? 'imp' : r < 0.085 ? 'scam' : r < 0.36 ? 'noise' : 'norm';
        const hx = Math.random() * w; const hy = Math.random() * h;
        return {
          kind, hx, hy, x: hx, y: hy, vx: 0, vy: 0, tx: hx, ty: hy,
          ph: Math.random() * Math.PI * 2, sp: 0.6 + Math.random() * 0.8,
          rot: (Math.random() - 0.5) * 1.6, delay: Math.random(), s: 0.8 + Math.random() * 0.5,
        };
      });
      const L = computeLayout(w, h);
      setLabels({ ...assignTargets(parts, L), wide: L.wide });
    };

    const draw = (t) => {
      const p = reduce ? 0 : scrollYProgress.get();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      for (const q of parts) {
        const e = smooth(clamp((p - 0.08 - q.delay * 0.22) / 0.42));
        const cx = q.hx + Math.sin(t * 0.00035 * q.sp + q.ph) * 34;
        const cy = q.hy + Math.cos(t * 0.00042 * q.sp + q.ph) * 26;
        const gx = cx + (q.tx - cx) * e;
        const gy = cy + (q.ty - cy) * e;
        const dx = q.x - mouse.x; const dy = q.y - mouse.y;
        const d = Math.hypot(dx, dy);
        if (d < 130 && d > 0.1) {
          const f = (1 - d / 130) * (e > 0.95 ? 1.2 : 3.2);
          q.vx += (dx / d) * f; q.vy += (dy / d) * f;
        }
        q.vx *= 0.86; q.vy *= 0.86;
        q.x += (gx - q.x) * 0.1 + q.vx;
        q.y += (gy - q.y) * 0.1 + q.vy;

        const a = q.rot * (1 - e) + Math.sin(t * 0.0006 + q.ph) * 0.15 * (1 - e);
        let color = INK; let alpha = 0.7;
        if (q.kind === 'noise') alpha = 0.32 * (1 - e * 0.85);
        if (q.kind === 'imp' && e > 0.5) { color = SAFFRON; alpha = 1; }
        if (q.kind === 'scam' && e > 0.5) { color = CORAL; alpha = 1; }
        const bw = 8 * q.s * (1 - e) + 9 * e; const bh = 6 * q.s * (1 - e) + 7 * e;
        const cos = Math.cos(a); const sin = Math.sin(a);
        ctx.setTransform(dpr * cos, dpr * sin, -dpr * sin, dpr * cos, dpr * q.x, dpr * q.y);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
        // the envelope flap
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-bw / 2 + 0.5, -bh / 2 + 0.5); ctx.lineTo(0, 0.6); ctx.lineTo(bw / 2 - 0.5, -bh / 2 + 0.5);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const loop = (t) => {
      if (visible) draw(t);
      raf = reduce ? 0 : requestAnimationFrame(loop);
    };
    const onMove = (e) => { const r = cv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
    const onLeave = () => { mouse.x = -9999; mouse.y = -9999; };
    const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; }, { threshold: 0 });

    build();
    io.observe(cv);
    window.addEventListener('resize', build);
    window.addEventListener('pointermove', onMove);
    document.addEventListener('pointerleave', onLeave);
    if (reduce) draw(0); else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); io.disconnect();
      window.removeEventListener('resize', build); window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [reduce, scrollYProgress]);

  const introOpacity = useTransform(scrollYProgress, [0, 0.16, 0.26], [1, 1, 0]);
  const introY = useTransform(scrollYProgress, [0, 0.26], [0, -60]);
  const sortedOpacity = useTransform(scrollYProgress, [0.36, 0.5], [0, 1]);
  const sortedY = useTransform(scrollYProgress, [0.36, 0.5], [40, 0]);
  const labelOpacity = useTransform(scrollYProgress, [0.55, 0.68], [0, 1]);
  const hintOpacity = useTransform(scrollYProgress, [0, 0.05], [1, 0]);

  return (
    <section ref={section} className="relative" style={{ height: reduce ? '100vh' : '320vh' }}>
      <div className="sticky top-0 h-screen overflow-hidden">
        <canvas ref={canvas} className="absolute inset-0 w-full h-full" aria-hidden />

        {/* before: chaos */}
        <motion.div style={{ opacity: introOpacity, y: introY }} className="absolute inset-0 flex items-center pointer-events-none">
          <div className="w-full max-w-7xl mx-auto px-6 sm:px-10">
            <div className="max-w-3xl pointer-events-auto relative isolate">
              <div aria-hidden className="absolute -inset-x-24 -inset-y-20 -z-10" style={{ background: `radial-gradient(closest-side, ${PAPER} 62%, transparent)` }} />
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}
                className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>
                1,482 unread · 0 idea what matters
              </motion.p>
              <h1 className="mt-5 text-[64px] sm:text-[120px] leading-[0.86] tracking-[-0.045em]" style={{ color: INK, fontFamily: '"Bricolage Grotesque"' }}>
                <KineticTitle text="Your inbox" min={250} max={800} /><br />
                <span className="inline-flex items-baseline gap-4">
                  <KineticTitle text="is" min={250} max={800} delay={0.3} />
                  <motion.em initial={{ opacity: 0, filter: 'blur(12px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ delay: 0.7, duration: 1 }}
                    className="not-italic" style={{ ...serif, fontStyle: 'italic', color: CORAL }}>chaos.</motion.em>
                </span>
              </h1>
              <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.8, ease }}
                className="mt-7 max-w-lg text-[18px] sm:text-[20px] leading-relaxed" style={{ color: 'rgba(20,18,16,.72)' }}>
                Somewhere in there: a deadline, a payment, a meeting that moved, and one mail pretending to be your bank.
              </motion.p>
              <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, duration: 0.8, ease }} className="mt-9">
                <MagneticButton onClick={onLogin} loading={loading} />
              </motion.div>
            </div>
          </div>
        </motion.div>

        {/* after: sorted */}
        <motion.div style={{ opacity: sortedOpacity, y: sortedY }} className="absolute inset-0 pointer-events-none">
          <div className={`h-full w-full max-w-7xl mx-auto px-6 sm:px-10 flex ${labels?.wide ? 'items-center' : 'items-start pt-24'}`}>
            <div className={labels?.wide ? 'max-w-[44%]' : 'max-w-xl'}>
              <h2 className="text-[56px] sm:text-[104px] leading-[0.88] font-bold tracking-[-0.045em]" style={{ color: INK }}>
                EmailBot<br /><span style={{ ...serif, fontStyle: 'italic', fontWeight: 400 }}>sorts it.</span>
              </h2>
              <p className="mt-6 text-[17px] sm:text-[19px] leading-relaxed" style={{ color: 'rgba(20,18,16,.72)' }}>
                What needs you, up top. Everything else in its place. Junk gone. Scams caught. Before you even open it.
              </p>
            </div>
          </div>
        </motion.div>

        {labels && (
          <motion.div style={{ opacity: labelOpacity }} className="absolute inset-0 pointer-events-none text-[12px] font-semibold uppercase tracking-[0.16em]">
            <span className="absolute" style={{ left: labels.band.x, top: labels.band.y, color: '#b35f00' }}>● Needs you today</span>
            {['Work', 'Life', 'Money'].map((n, i) => (
              <span key={n} className="absolute" style={{ left: labels.cols[i].x, top: labels.cols[i].y, color: INK }}>{n}</span>
            ))}
            <span className="absolute" style={{ left: labels.scam.x, top: labels.scam.y, color: CORAL }}>✕ Scams, caught</span>
            <span className="absolute bottom-6" style={{ left: labels.band.x, color: 'rgba(20,18,16,.45)' }}>↓ 1,204 junk mails, gone</span>
          </motion.div>
        )}

        <motion.div style={{ opacity: hintOpacity }} className="absolute bottom-7 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.2em]">
          <span style={{ color: INK }}>Scroll to sort it</span>
          <motion.span animate={reduce ? {} : { y: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 1.6 }} className="w-px h-10" style={{ background: INK }} />
        </motion.div>
      </div>
    </section>
  );
}
