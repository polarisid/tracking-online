import React, { useLayoutEffect, useState } from 'react';
import { motion } from 'framer-motion';

// Borda da frente dispara primeiro; a de trás vem depois — a pílula estica na
// direção do movimento e recolhe no destino.
const LEAD = { duration: 0.32, ease: [0.22, 1, 0.36, 1] };
const TRAIL = { duration: 0.46, ease: [0.76, 0, 0.24, 1] };

/**
 * Indicador elástico do item ativo. `containerRef` precisa ser `relative`; o
 * item ativo é o filho marcado com data-pill="active".
 */
export default function LiquidPill({ containerRef, activeKey, axis = 'y', className = '' }) {
  const [box, setBox] = useState(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const measure = () => {
      const el = container.querySelector('[data-pill="active"]');
      if (!el || !el.offsetWidth) { setBox(null); return; }
      const start = axis === 'y' ? el.offsetTop : el.offsetLeft;
      const size = axis === 'y' ? el.offsetHeight : el.offsetWidth;
      const total = axis === 'y' ? container.scrollHeight : container.clientWidth;
      setBox((prev) => ({ start, end: total - start - size, forward: prev ? start >= prev.start : true }));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef, activeKey, axis]);

  if (!box) return null;

  const [a, b] = axis === 'y' ? ['top', 'bottom'] : ['left', 'right'];
  return (
    <motion.span
      aria-hidden="true"
      className={`absolute pointer-events-none ${className}`}
      initial={false}
      animate={{ [a]: box.start, [b]: box.end }}
      transition={{ [a]: box.forward ? TRAIL : LEAD, [b]: box.forward ? LEAD : TRAIL }}
    />
  );
}
