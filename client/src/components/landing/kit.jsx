import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';

import { PAPER, INK, SAFFRON, ease } from './tokens';

const finePointer = () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

// ------------------------------------------------------------------ magnetic button
// Pulled toward the cursor; on hover an ink circle grows from where the cursor entered.
export function MagneticButton({ onClick, loading, children = 'Continue with Google', big = false }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [fill, setFill] = useState({ x: '50%', y: '50%', on: false });
  const reduce = useReducedMotion();
  const move = (e) => {
    if (reduce) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ x: (e.clientX - r.left - r.width / 2) * 0.28, y: (e.clientY - r.top - r.height / 2) * 0.4 });
  };
  const enter = (e) => {
    const r = ref.current.getBoundingClientRect();
    setFill({ x: `${e.clientX - r.left}px`, y: `${e.clientY - r.top}px`, on: true });
  };
  const leave = (e) => {
    const r = ref.current.getBoundingClientRect();
    setPos({ x: 0, y: 0 });
    setFill({ x: `${e.clientX - r.left}px`, y: `${e.clientY - r.top}px`, on: false });
  };
  return (
    <motion.button ref={ref} onClick={onClick} disabled={loading} data-cursor="Let's go"
      onPointerMove={move} onPointerEnter={enter} onPointerLeave={leave}
      animate={{ x: pos.x, y: pos.y }} transition={{ type: 'spring', stiffness: 220, damping: 16, mass: 0.6 }}
      className={`group relative overflow-hidden rounded-full font-semibold tracking-tight disabled:opacity-60 ${big ? 'h-20 px-12 text-xl' : 'h-16 px-9 text-[17px]'}`}
      style={{ background: SAFFRON, color: INK, boxShadow: `0 1px 0 rgba(255,255,255,.5) inset, 0 18px 40px -14px ${SAFFRON}` }}>
      <span aria-hidden className="absolute rounded-full pointer-events-none transition-[width,height] duration-500 ease-[cubic-bezier(.22,1,.36,1)]"
        style={{ left: fill.x, top: fill.y, width: fill.on ? 900 : 0, height: fill.on ? 900 : 0, transform: 'translate(-50%,-50%)', background: INK }} />
      <motion.span className="relative z-10 flex items-center gap-3 transition-colors duration-300 group-hover:text-[#f3efe6]"
        animate={{ x: pos.x * 0.35, y: pos.y * 0.35 }} transition={{ type: 'spring', stiffness: 220, damping: 16 }}>
        {loading ? <span className="w-5 h-5 rounded-full border-2 border-current border-t-transparent animate-spin" /> : (
          <span className="w-7 h-7 rounded-full bg-white flex items-center justify-center">
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" className="w-4 h-4" />
          </span>
        )}
        {loading ? 'Signing in…' : children}
        <ArrowRight size={big ? 22 : 19} className="transition-transform duration-300 group-hover:translate-x-1" />
      </motion.span>
    </motion.button>
  );
}

// ------------------------------------------------------------------ kinetic title
// Each letter is drawn with a variable font; letters near the cursor swell (weight + width).
// Letters also rise in from behind a mask on load.
export function KineticTitle({ text, className = '', style, min = 300, max = 800, delay = 0 }) {
  const refs = useRef([]);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce || !finePointer()) return undefined;
    const cur = refs.current.map(() => ({ w: min, d: 100 }));
    let mx = -9999; let my = -9999; let raf;
    const onMove = (e) => { mx = e.clientX; my = e.clientY; };
    const tick = () => {
      refs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const k = Math.max(0, 1 - Math.hypot(r.left + r.width / 2 - mx, r.top + r.height / 2 - my) / 280);
        const e = k * k * (3 - 2 * k);
        cur[i].w += (min + (max - min) * e - cur[i].w) * 0.14;
        cur[i].d += (100 - 25 * e - cur[i].d) * 0.14;
        el.style.fontVariationSettings = `'wght' ${cur[i].w.toFixed(0)}, 'wdth' ${(75 + (cur[i].d - 75)).toFixed(1)}`;
      });
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener('pointermove', onMove);
    raf = requestAnimationFrame(tick);
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
  }, [reduce, min, max]);

  let n = 0;
  return (
    <span className={className} style={style}>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word, wi) => (
        <span key={wi} aria-hidden className="inline-block overflow-hidden align-bottom pb-[0.08em] -mb-[0.08em] mr-[0.22em] last:mr-0">
          {[...word].map((ch) => {
            const i = n++;
            return (
              <motion.span key={i} ref={(el) => { refs.current[i] = el; }} className="inline-block"
                style={{ fontVariationSettings: `'wght' ${min}, 'wdth' 100` }}
                initial={reduce ? false : { y: '110%', rotate: 8 }} animate={{ y: '0%', rotate: 0 }}
                transition={{ duration: 0.9, delay: delay + i * 0.028, ease }}>
                {ch}
              </motion.span>
            );
          })}
        </span>
      ))}
    </span>
  );
}

// ------------------------------------------------------------------ cursor
// A small ink dot + a ring that trails it; over [data-cursor] elements the ring grows and shows a label.
export function Cursor() {
  const dot = useRef(null);
  const ring = useRef(null);
  const [label, setLabel] = useState('');
  const reduce = useReducedMotion();
  const [enabled] = useState(() => finePointer());
  useEffect(() => {
    if (!enabled || reduce) return undefined;
    let x = -100; let y = -100; let rx = -100; let ry = -100; let raf;
    const move = (e) => {
      x = e.clientX; y = e.clientY;
      const t = e.target.closest?.('[data-cursor]');
      setLabel(t ? t.getAttribute('data-cursor') : '');
    };
    const tick = () => {
      rx += (x - rx) * 0.16; ry += (y - ry) * 0.16;
      if (dot.current) dot.current.style.transform = `translate(${x}px, ${y}px)`;
      if (ring.current) ring.current.style.transform = `translate(${rx}px, ${ry}px)`;
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener('pointermove', move);
    raf = requestAnimationFrame(tick);
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, [enabled, reduce]);
  if (!enabled || reduce) return null;
  return (
    <>
      <div ref={dot} aria-hidden className="fixed top-0 left-0 z-[100] pointer-events-none">
        <span className="block -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full" style={{ background: INK }} />
      </div>
      <div ref={ring} aria-hidden className="fixed top-0 left-0 z-[99] pointer-events-none">
        <span className="flex items-center justify-center -translate-x-1/2 -translate-y-1/2 rounded-full border text-[11px] font-semibold uppercase tracking-wider transition-[width,height,background-color] duration-300"
          style={{ width: label ? 88 : 34, height: label ? 88 : 34, borderColor: label ? INK : 'rgba(20,18,16,.35)', background: label ? PAPER : 'transparent', color: INK }}>
          {label}
        </span>
      </div>
    </>
  );
}
