import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'framer-motion';
import Lenis from 'lenis';
import { PAPER, INK, SAFFRON, serif } from './landing/tokens';
import { MagneticButton, Cursor } from './landing/kit';
import ParticleHero from './landing/ParticleHero';
import { XRay } from './landing/Scenes';
import { PersonaRail, AskStrip, Keyboard, Trust } from './landing/Scenes2';
import { BuiltBy, Faq } from './landing/Scenes3';
import { NeverMiss, WriteLine } from './landing/Scenes4';
import { RealThing } from './landing/Scenes5';

// Marketing page shown before sign-in. "Paper & ink": warm paper, black ink, saffron as a
// highlighter pen. Scroll drives the story (smooth-scrolled with Lenis). All names and mails
// in the demos are made up.

function FinalCTA({ onLogin, loading }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end end'] });
  const scale = useTransform(scrollYProgress, [0, 0.8], [0.55, 1]);
  const spacing = useTransform(scrollYProgress, [0, 0.8], ['0.12em', '-0.045em']);
  return (
    <section ref={ref} className="relative min-h-screen flex flex-col items-center justify-center text-center px-6 py-28 overflow-hidden">
      <motion.h2 style={{ scale, letterSpacing: spacing, color: INK }} className="text-[18vw] sm:text-[15vw] leading-[0.95] font-bold">
        Inbox<br /><span className="block -mt-[0.06em]" style={{ ...serif, fontStyle: 'italic', fontWeight: 400 }}>handled.</span>
      </motion.h2>
      <p className="mt-10 text-[18px] sm:text-[20px] max-w-md" style={{ color: 'rgba(20,18,16,.7)' }}>
        Join the pilot. Connect Gmail in 30 seconds; your own sections are ready a few minutes later.
      </p>
      <div className="mt-10"><MagneticButton onClick={onLogin} loading={loading} big>Join the pilot</MagneticButton></div>
      <p className="mt-6 max-w-md text-[13px] leading-relaxed" style={{ color: 'rgba(20,18,16,.66)' }}>
        Heads-up: while Google reviews EmailBot, it shows an “unverified app” screen. Click <b>Advanced</b> → <b>Go to EmailBot</b> to continue.
      </p>
    </section>
  );
}

export default function Landing({ onLogin, loading }) {
  const reduce = useReducedMotion();
  // The glass header turns dark while it sits over a dark section.
  const [darkNav, setDarkNav] = useState(false);
  useEffect(() => {
    const check = () => {
      const over = [...document.querySelectorAll('[data-nav-dark]')].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top < 50 && r.bottom > 50;
      });
      setDarkNav(over);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => window.removeEventListener('scroll', check);
  }, []);
  useEffect(() => {
    if (reduce) return undefined;
    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95 });
    let raf = requestAnimationFrame(function loop(t) { lenis.raf(t); raf = requestAnimationFrame(loop); });
    return () => { cancelAnimationFrame(raf); lenis.destroy(); };
  }, [reduce]);

  return (
    <div className="relative min-h-screen overflow-x-clip md:cursor-none" style={{ background: PAPER, color: INK }}>
      <Cursor />
      {/* paper grain */}
      <div aria-hidden className="hidden md:block pointer-events-none fixed inset-0 z-[60] opacity-[0.22] mix-blend-multiply"
        style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.5 0 0 0 0 0.45 0 0 0 0 0.4 0 0 0 0.35 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")" }} />

      {/* nav: inverts over dark sections */}
      <header className="fixed top-3 inset-x-0 z-50 px-3 sm:px-6">
        {/* Same colour as the page behind it, see-through, with a blur: content melts under it. */}
        <div className={`max-w-7xl mx-auto h-16 pl-3 pr-2 sm:pl-4 flex items-center rounded-full backdrop-blur-xl transition-colors duration-500
          ${darkNav ? 'bg-[#141210]/70 text-[#f3efe6]' : 'bg-[#f3efe6]/70 text-[#141210]'}`}>
          <span className="flex items-center gap-2.5 text-[19px] font-bold tracking-tight">
            <img src="/brand/logo-app.svg" alt="" className="w-9 h-9 rounded-[10px]" />
            EmailBot
          </span>
          <button onClick={onLogin} data-cursor="Hi" className={`ml-auto h-11 px-5 rounded-full text-[15px] font-semibold hover:opacity-85 transition-colors duration-500
            ${darkNav ? 'bg-[#f3efe6] text-[#141210]' : 'bg-[#141210] text-[#f3efe6]'}`}>
            Sign in
          </button>
        </div>
      </header>

      <main>
        <ParticleHero onLogin={onLogin} loading={loading} />
        <XRay />
        <NeverMiss />
        <RealThing />
        <PersonaRail />
        <AskStrip />
        <WriteLine />
        <Keyboard />
        <Trust />
        <BuiltBy />
        <Faq />
        <FinalCTA onLogin={onLogin} loading={loading} />
      </main>

      <footer className="border-t px-6 sm:px-10 py-8 flex flex-wrap gap-4 justify-between text-[13px]" style={{ borderColor: 'rgba(20,18,16,.15)', color: 'rgba(20,18,16,.66)' }}>
        <span>EmailBot · Made in India <span style={{ color: SAFFRON }}>●</span></span>
        <span>Works with Gmail · Not affiliated with Google</span>
      </footer>
    </div>
  );
}
