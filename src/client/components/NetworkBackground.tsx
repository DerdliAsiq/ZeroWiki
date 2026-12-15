import { useEffect, useRef } from 'react';

const LINK = 140;

/** Yavaşça süzülen, birbirine ve imlece bağlanan noktalar. "Hareketi azalt" açıksa tek kare çizilir. */
export function NetworkBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const colors = ['--neon-cyan', '--neon-violet', '--neon-pink'].map((v) => getComputedStyle(canvas).getPropertyValue(v));
    let width = 0, height = 0, frame = 0;
    let dots: { x: number; y: number; vx: number; vy: number }[] = [];
    let mouse = { x: -999, y: -999 };

    const resize = () => {
      const ratio = devicePixelRatio || 1;
      width = innerWidth;
      height = innerHeight;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      dots = Array.from({ length: Math.min(90, Math.round((width * height) / 14000)) }, () => ({
        x: Math.random() * width, y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35,
      }));
    };

    const line = (a: { x: number; y: number }, b: { x: number; y: number }, color: string) => {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance > LINK) return;
      ctx.globalAlpha = (1 - distance / LINK) * 0.55;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      dots.forEach((dot, i) => {
        if (!still) {
          dot.x = (dot.x + dot.vx + width) % width;
          dot.y = (dot.y + dot.vy + height) % height;
        }
        const color = colors[i % colors.length]!;
        for (let j = i + 1; j < dots.length; j++) line(dot, dots[j]!, color);
        line(dot, mouse, colors[0]!);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = color;
        ctx.fillRect(dot.x - 1.5, dot.y - 1.5, 3, 3);
      });
      if (!still) frame = requestAnimationFrame(draw);
    };

    const onResize = () => {
      resize();
      if (still) draw();
    };
    const onMove = (e: PointerEvent) => { mouse = { x: e.clientX, y: e.clientY }; };
    resize();
    draw();
    addEventListener('resize', onResize);
    if (!still) addEventListener('pointermove', onMove);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onMove);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 size-full" />;
}
