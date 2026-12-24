import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, MousePointerClick, X } from 'lucide-react';

export type TourStep = {
  target: string;
  title?: string;
  text: string;
};

export type Tour = {
  id: string;
  title: string;
  description: string | null;
  steps: TourStep[];
};

function rectForTarget(target: string): DOMRect | null {
  if (!target) return null;
  const el = document.querySelector(`[data-tour="${CSS.escape(target)}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return r;
}

function useSpotlight(step: TourStep | undefined) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [ready, setReady] = useState(false);
  const stepKey = step ? `${step.target}|${step.text}` : '';

  useEffect(() => {
    setReady(false);
    if (!step) return;
    let raf = 0;
    let tries = 0;
    const tick = () => {
      const r = step.target ? rectForTarget(step.target) : null;
      if (step.target && !r && tries < 40) {
        tries += 1;
        raf = requestAnimationFrame(tick);
        return;
      }
      setRect(r);
      setReady(true);
    };
    raf = requestAnimationFrame(tick);
    const onResize = () => setRect(step.target ? rectForTarget(step.target) : null);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);

  return { rect, ready };
}

function Arrow({ from, to }: { from: { x: number; y: number }; to: { x: number; y: number } }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);
  const head = 12;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const bx = to.x - ux * head;
  const by = to.y - uy * head;
  const d = [
    `M ${from.x} ${from.y}`,
    `L ${bx} ${by}`,
    `M ${bx + px * head * 0.6 - ux * head * 0.6} ${by + py * head * 0.6 - uy * head * 0.6}`,
    `L ${bx} ${by}`,
    `L ${bx - px * head * 0.6 - ux * head * 0.6} ${by - py * head * 0.6 - uy * head * 0.6}`,
  ].join(' ');
  return (
    <line
      x1={from.x} y1={from.y} x2={bx} y2={by}
      stroke="url(#bubbleTourArrow)" strokeWidth={4} strokeLinecap="round"
      markerEnd=""
      style={{ filter: 'drop-shadow(0 2px 6px rgba(0,0,0,0.45))' }}
      pathLength={1}
      strokeDasharray={1}
      className="bubble-tour-arrow-draw"
    />
  );
}

export default function TourPlayer({
  tour,
  onClose,
  onComplete,
}: {
  tour: Tour;
  onClose: () => void;
  onComplete?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [closing, setClosing] = useState(false);
  const step: TourStep | undefined = tour.steps[index];
  const { rect, ready } = useSpotlight(step);

  function finish() {
    setClosing(true);
    window.setTimeout(() => {
      onComplete?.();
      onClose();
    }, 180);
  }

  function next() {
    if (index + 1 < tour.steps.length) setIndex(index + 1);
    else finish();
  }

  function back() {
    if (index > 0) setIndex(index - 1);
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') finish();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') back();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, tour]);

  // Center the card over the spotlight hole; fallback: centered screen card.
  const pad = 10;
  const hole = rect
    ? {
        top: rect.top - pad,
        left: rect.left - pad,
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      }
    : null;

  // Card placement: prefer below the target, then above, then beside, else center.
  const cardW = Math.min(340, window.innerWidth - 32);
  let cardStyle: React.CSSProperties = {};
  let arrow: { from: { x: number; y: number }; to: { x: number; y: number } } | null = null;

  if (hole && ready) {
    const below = hole.top + hole.height + 16 + 150 < window.innerHeight;
    const above = hole.top - 16 - 150 > 0;
    const cardH = 150; // approximation used for placement math only
    let top: number;
    let left = Math.min(Math.max(12, hole.left + hole.width / 2 - cardW / 2), window.innerWidth - cardW - 12);
    let from: { x: number; y: number };
    let to: { x: number; y: number };
    if (below) {
      top = hole.top + hole.height + 18;
      from = { x: hole.left + hole.width / 2, y: hole.top + hole.height + 2 };
      to = { x: hole.left + hole.width / 2, y: top - 2 };
    } else if (above) {
      top = hole.top - 18 - cardH;
      from = { x: hole.left + hole.width / 2, y: hole.top - 2 };
      to = { x: hole.left + hole.width / 2, y: top + cardH + 2 };
    } else {
      top = Math.min(Math.max(12, hole.top), window.innerHeight - cardH - 12);
      const side = hole.left + hole.width + cardW + 24 < window.innerWidth ? 'right' : 'left';
      left = side === 'right'
        ? hole.left + hole.width + 24
        : Math.max(12, hole.left - cardW - 24);
      from = side === 'right'
        ? { x: hole.left + hole.width + 2, y: hole.top + hole.height / 2 }
        : { x: hole.left - 2, y: hole.top + hole.height / 2 };
      to = side === 'right'
        ? { x: left - 2, y: top + cardH / 2 }
        : { x: left + cardW + 2, y: top + cardH / 2 };
    }
    cardStyle = { position: 'fixed', top, left, width: cardW, zIndex: 100001 };
    arrow = { from, to };
  } else {
    cardStyle = {
      position: 'fixed',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: cardW,
      zIndex: 100001,
    };
  }

  return createPortal(
    <div className={`fixed inset-0 z-[100000] ${closing ? 'opacity-0' : 'opacity-100'} transition-opacity duration-200`}>
      {/* Backdrop with a real cut-out hole over the target */}
      {hole ? (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" width="100%" height="100%">
          <defs>
            <linearGradient id="bubbleTourArrow" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>
          </defs>
          <mask id="bubbleTourHole">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            <rect
              x={hole.left} y={hole.top} width={hole.width} height={hole.height}
              rx={12} fill="black"
            />
          </mask>
          <rect
            x="0" y="0" width="100%" height="100%"
            fill="rgba(2,8,20,0.78)" mask="url(#bubbleTourHole)"
          />
          {arrow && ready && (
            <g className="bubble-tour-arrow-group">
              <Arrow from={arrow.from} to={arrow.to} />
            </g>
          )}
        </svg>
      ) : (
        <div className="absolute inset-0 bg-[rgba(2,8,20,0.78)] transition-opacity duration-300" />
      )}

      {/* Four click-catcher slabs around the hole: clicking outside advances,
          while the highlighted element itself stays fully clickable. */}
      {hole ? (
        <>
          <div className="absolute left-0 right-0 top-0" style={{ height: Math.max(0, hole.top) }} onClick={next} />
          <div className="absolute left-0 right-0 bottom-0" style={{ height: Math.max(0, window.innerHeight - hole.top - hole.height) }} onClick={next} />
          <div className="absolute" style={{ top: hole.top, height: hole.height, left: 0, width: Math.max(0, hole.left) }} onClick={next} />
          <div className="absolute" style={{ top: hole.top, height: hole.height, left: hole.left + hole.width, right: 0 }} onClick={next} />
        </>
      ) : (
        <div className="absolute inset-0" onClick={next} />
      )}

      {/* Card */}
      <div
        style={cardStyle}
        className={`bg-white dark:bg-[#0d1420] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/[0.08] p-5 transition-all duration-300 ${
          ready ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 flex items-center justify-center flex-shrink-0">
              <MousePointerClick size={16} className="text-sky-500" />
            </div>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-slate-900 dark:text-white leading-tight truncate">
                {step?.title || tour.title}
              </p>
              {step?.title && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">{tour.title}</p>
              )}
            </div>
          </div>
          <button
            onClick={finish}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-all flex-shrink-0"
            aria-label="Skip tour"
          >
            <X size={14} />
          </button>
        </div>

        <p className="mt-3 text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">{step?.text}</p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {tour.steps.map((_, i) => (
              <div
                key={i}
                className={`rounded-full transition-all ${i === index ? 'w-4 h-1.5 bg-sky-500' : 'w-1.5 h-1.5 bg-slate-300 dark:bg-white/[0.15]'}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <button
                onClick={back}
                className="px-3 py-1.5 rounded-lg text-[12px] font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-all flex items-center gap-1"
              >
                <ChevronLeft size={13} /> Back
              </button>
            )}
            <button
              onClick={next}
              className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[12px] font-semibold transition-all flex items-center gap-1 shadow-lg shadow-sky-500/25"
            >
              {index + 1 < tour.steps.length ? 'Next' : 'Finish'} <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
