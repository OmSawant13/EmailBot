import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'framer-motion';
import { INK, SAFFRON, CORAL, PAPER, serif, ease } from './tokens';
import { KineticTitle, MagneticButton } from './kit';

// The hero: ~1,500 tiny envelopes drifting in chaos (they scatter away from the cursor).
// Scrolling sorts them: important mail flies to "Needs you", the rest into tidy columns,
// junk falls off the page and scams are caught in red. Canvas 2D, paused when off screen.

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);

// Layout: the envelope grid lives in the SAME frame as the text (the 1280px centered column), and is
// sized to fit the space it has, so text and grid line up on every screen size.
const FRAME = 1280; // = max-w-7xl
const WIDE = 1024;
const share = (n) => ({ imp: Math.round(n * 0.07), scam: Math.round(n * 0.015), norm: Math.round(n * 0.64) });
const LABEL = 30; // room above a block for its label
const GAP_COLS = 54; // band -> columns
const GAP_SCAM = 50; // columns -> scams
const JUNK_LINE = 40; // the "junk mails, gone" line under the scams

// Height the sorted grid needs at cell size s, for a grid gW wide holding n envelopes.
function gridHeight(s, gW, n) {
  const cw = s * 1.3; const ch = s; const gap = s * 2;
  const k = share(n);
  const perRow = Math.max(8, Math.floor(gW / cw));
  const colW = (gW - 2 * gap) / 3;
  const perCol = Math.max(4, Math.floor(colW / cw));
  const scamPer = Math.min(12, perRow);
  return LABEL + Math.ceil(k.imp / perRow) * ch + GAP_COLS + Math.ceil(Math.ceil(k.norm / 3) / perCol) * ch
    + GAP_SCAM + Math.ceil(k.scam / scamPer) * ch + JUNK_LINE;
}

// textBottom: where the sorted headline ends (narrow screens put the grid under it).
function computeLayout(w, h, n, textBottom = 0) {
  const wide = w >= WIDE;
  const pad = w >= 640 ? 40 : 24; // = px-6 / sm:px-10
  const fx0 = Math.max(pad, (w - FRAME) / 2 + pad);
  const fx1 = w - fx0;
  const x0 = wide ? fx0 + (fx1 - fx0) * 0.5 : fx0;
  const x1 = fx1;
  const gW = x1 - x0;
  // The space the grid may use: wide = vertically centred like the text; narrow = below the text.
  const top = wide ? 80 : Math.max(textBottom + 28, h * 0.3);
  const bottom = wide ? h - 80 : h - 36;
  // Biggest cell size (7–14px) whose grid fits that space; smaller still if the screen is tiny.
  let sz = 14;
  while (sz > 5 && gridHeight(sz, gW, n) > bottom - top) sz -= 0.5;
  const H = gridHeight(sz, gW, n);
  const y0 = (wide ? top + Math.max(0, (bottom - top - H) / 2) : top) + LABEL; // first row (label sits above)
  return { wide, x0, x1, y0, cellW: sz * 1.3, cellH: sz, colGap: sz * 2, h, w, size: sz };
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
  const colTop = bandBottom + GAP_COLS;
  cols.forEach((list, c) => list.forEach((p, i) => {
    p.tx = L.x0 + c * (colW + L.colGap) + (i % perCol) * L.cellW;
    p.ty = colTop + Math.floor(i / perCol) * L.cellH;
  }));
  const colBottom = colTop + Math.ceil(cols[0].length / perCol) * L.cellH;
  // scams: a small quarantined block
  const scam = parts.filter((p) => p.kind === 'scam');
  const scamPer = Math.min(12, perRow);
  const scamY = colBottom + GAP_SCAM;
  scam.forEach((p, i) => { p.tx = L.x0 + (i % scamPer) * L.cellW; p.ty = scamY + Math.floor(i / scamPer) * L.cellH; });
  const scamBottom = scamY + Math.ceil(scam.length / scamPer) * L.cellH;
  // junk falls off the bottom
  parts.filter((p) => p.kind === 'noise').forEach((p) => { p.tx = p.hx; p.ty = L.h + 40 + Math.random() * 160; });
  return {
    band: { x: L.x0, y: L.y0 - 30 },
    cols: [0, 1, 2].map((c) => ({ x: L.x0 + c * (colW + L.colGap), y: colTop - 28 })),
    scam: { x: L.x0, y: scamY - 28 },
    junk: { x: L.x0, y: scamBottom + 16 },
  };
}

export default function ParticleHero({ onLogin, loading }) {
  const section = useRef(null);
  const canvas = useRef(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const [labels, setLabels] = useState(null);
  const sortedText = useRef(null);

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv.getContext('2d');
    let w = 0; let h = 0; let dpr = 1; let parts = []; let raf = 0; let visible = true; let scale = 1;
    const mouse = { x: -9999, y: -9999 };

    const build = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      // Fewer on small screens: same look, much less work for a phone's CPU.
      const n = Math.round(w < 768 ? clamp((w * h) / 1100, 260, 600) : clamp((w * h) / 820, 500, 1500));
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
      // Where the sorted headline ends (offsets ignore the fade-in transform).
      const el = sortedText.current;
      const textBottom = el ? el.offsetTop + el.offsetHeight + (el.offsetParent?.offsetTop || 0) : 0;
      const L = computeLayout(w, h, n, textBottom);
      scale = L.size / 10;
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
        const bw = 8 * q.s * (1 - e) + 9 * scale * e; const bh = 6 * q.s * (1 - e) + 7 * scale * e; // sorted size follows the grid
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
    document.fonts?.ready.then(() => build()).catch(() => {}); // the headline's height changes once its font loads
    io.observe(cv);
    window.addEventListener('resize', build);
    window.addEventListener('pointermove', onMove);
    document.addEventListener('pointerleave', onLeave);
    // Start drawing just after the first paint: the headline shows first, then the envelopes move.
    const start = () => { if (reduce) draw(0); else raf = requestAnimationFrame(loop); };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 600 }) : setTimeout(start, 200);
    return () => {
      cancelAnimationFrame(raf); io.disconnect();
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle); else clearTimeout(idle);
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
    <section ref={section} className="relative" style={{ height: reduce ? '100vh' : '280vh' }}>
      <div className="sticky top-0 h-screen overflow-hidden">
        <canvas ref={canvas} className="absolute inset-0 w-full h-full" aria-hidden />

        {/* before: chaos */}
        <motion.div style={{ opacity: introOpacity, y: introY }} className="absolute inset-0 flex items-center pointer-events-none">
          <div className="w-full max-w-7xl mx-auto px-6 sm:px-10">
            <div className="max-w-3xl pointer-events-auto relative isolate">
              <div aria-hidden className="absolute -inset-x-24 -inset-y-20 -z-10" style={{ background: `radial-gradient(closest-side, ${PAPER} 62%, transparent)` }} />
              <motion.p initial={{ y: 6 }} animate={{ y: 0 }} transition={{ duration: 0.6, ease }}
                className="text-[13px] font-semibold uppercase tracking-[0.2em]" style={{ color: INK }}>
                1,482 unread · 0 idea what matters
              </motion.p>
              <h1 className="mt-5 text-[clamp(52px,9vw,128px)] leading-[0.86] tracking-[-0.045em]" style={{ color: INK, fontFamily: '"Bricolage Grotesque"' }}>
                <KineticTitle text="Your inbox" min={250} max={800} /><br />
                <span className="inline-flex items-baseline gap-4">
                  <KineticTitle text="is" min={250} max={800} delay={0.3} />
                  <motion.em initial={{ opacity: 0, filter: 'blur(12px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} transition={{ delay: 0.7, duration: 1 }}
                    className="not-italic" style={{ ...serif, fontStyle: 'italic', color: CORAL }}>chaos.</motion.em>
                </span>
              </h1>
              <motion.p initial={{ y: 12 }} animate={{ y: 0 }} transition={{ duration: 0.7, ease }}
                className="mt-7 max-w-lg text-[clamp(16px,1.5vw,20px)] leading-relaxed" style={{ color: 'rgba(20,18,16,.72)' }}>
                Somewhere in there: a deadline, a payment, a meeting that moved, and one mail pretending to be your bank.
              </motion.p>
              <motion.div initial={{ y: 12 }} animate={{ y: 0 }} transition={{ duration: 0.7, ease }} className="mt-9">
                <MagneticButton onClick={onLogin} loading={loading} />
                <p className="mt-4 text-[13px]" style={{ color: 'rgba(20,18,16,.66)' }}>Free during the pilot · Works with your Gmail · Never sends on its own</p>
              </motion.div>
            </div>
          </div>
        </motion.div>

        {/* after: sorted */}
        <motion.div style={{ opacity: sortedOpacity, y: sortedY }} className="absolute inset-0 pointer-events-none">
          <div className={`h-full w-full max-w-7xl mx-auto px-6 sm:px-10 flex ${labels?.wide ? 'items-center' : 'items-start pt-24'}`}>
            <div ref={sortedText} className={labels?.wide ? 'max-w-[46%]' : 'max-w-xl'}>
              <h2 className="text-[clamp(44px,7vw,112px)] leading-[0.88] font-bold tracking-[-0.045em]" style={{ color: INK }}>
                Never miss<br /><span style={{ ...serif, fontStyle: 'italic', fontWeight: 400 }}>what matters.</span>
              </h2>
              <p className="mt-6 text-[clamp(16px,1.4vw,19px)] leading-relaxed" style={{ color: 'rgba(20,18,16,.72)' }}>
                EmailBot reads every mail, puts what needs you on top, and pings you the moment something important lands. Even with the app closed.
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
            <span className="absolute" style={{ left: labels.junk.x, top: labels.junk.y, color: 'rgba(20,18,16,.66)' }}>↓ 1,204 junk mails, gone</span>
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
