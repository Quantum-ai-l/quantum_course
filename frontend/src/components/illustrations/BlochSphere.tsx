"use client";

import { useEffect, useId, useState } from "react";

/**
 * Сфера Блоха как стеклянный шар (прозрачность ≈ 85 %) со спутниками на наклонных орбитах: оси, экватор и меридианы, вектор
 * состояния синим, |ψ⟩ и θ фиолетовым. Точки поворачиваются вокруг оси |0⟩–|1⟩ и проецируются
 * на экран (ортографически, камера чуть сверху). То, что за шаром, рисуется под полупрозрачной
 * заливкой — просвечивает тусклее и пунктиром. На главной шар поворачивается при прокрутке,
 * спутники бегут по орбитам постоянно; при «уменьшить движение» в системе всё стоит на месте. Градиент здесь — исключение из правил стиля:
 * без него нет объёма.
 */

type V3 = [number, number, number];
type P2 = { x: number; y: number; covered: boolean };

const CX = 200;
const CY = 200;
const R = 140;
const ELEV = (17.5 * Math.PI) / 180; // наклон камеры: экватор — эллипс с полуосью ≈ 42
const START = (-35 * Math.PI) / 180; // начальный поворот: ось x смотрит влево-вперёд
const DEG_PER_PX = 0.2; // градусов поворота на пиксель прокрутки
const THETA = (50 * Math.PI) / 180; // состояние |ψ⟩
const PHI = (75 * Math.PI) / 180;
const ORBIT = 1.05; // радиус орбит спутников (в радиусах сферы)

/** Точка на экране; covered — за шаром и внутри его контура (видна сквозь стекло). */
function project([x, y, z]: V3, a: number): P2 {
  const x1 = x * Math.cos(a) - y * Math.sin(a);
  const y1 = x * Math.sin(a) + y * Math.cos(a);
  const sx = CX + R * y1;
  const sy = CY - R * (z * Math.cos(ELEV) - x1 * Math.sin(ELEV));
  const behind = x1 * Math.cos(ELEV) + z * Math.sin(ELEV) < 0;
  return { x: sx, y: sy, covered: behind && Math.hypot(sx - CX, sy - CY) < R - 0.5 };
}

const pt = (p: { x: number; y: number }) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;

/** Кривая по точкам t∈[0,1] → пути «сквозь стекло» (back) и «спереди» (front). */
function curve(f: (t: number) => V3, a: number, n = 64) {
  const front: string[] = [];
  const back: string[] = [];
  let cur: string[] = [];
  let state: boolean | null = null;
  const flush = () => {
    if (cur.length > 1) (state ? back : front).push(`M${cur.join(" L")}`);
  };
  for (let i = 0; i <= n; i++) {
    const p = project(f(i / n), a);
    if (state !== null && p.covered !== state) {
      cur.push(pt(p));
      flush();
      cur = [];
    }
    state = p.covered;
    cur.push(pt(p));
  }
  flush();
  return { front: front.join(" "), back: back.join(" ") };
}

const segment = (from: V3, to: V3) => (t: number): V3 => [
  from[0] + (to[0] - from[0]) * t,
  from[1] + (to[1] - from[1]) * t,
  from[2] + (to[2] - from[2]) * t,
];

/** Спутники: орбита — большой круг чуть над поверхностью; наклон, долгота узла, скорость (рад/с), фаза. */
const SATELLITES = [
  { incl: 55, node: 20, speed: 0.55, phase: 0 },
  { incl: -35, node: 115, speed: 0.4, phase: 2.1 },
  { incl: 78, node: 205, speed: 0.7, phase: 4.2 },
].map((o) => {
  const i = (o.incl * Math.PI) / 180;
  const w = (o.node * Math.PI) / 180;
  const u: V3 = [Math.cos(w), Math.sin(w), 0];
  const v: V3 = [-Math.sin(w) * Math.cos(i), Math.cos(w) * Math.cos(i), Math.sin(i)];
  const at = (t: number): V3 => [
    ORBIT * (Math.cos(t) * u[0] + Math.sin(t) * v[0]),
    ORBIT * (Math.cos(t) * u[1] + Math.sin(t) * v[1]),
    ORBIT * (Math.cos(t) * u[2] + Math.sin(t) * v[2]),
  ];
  return { ...o, at };
});

/** Секунды с монтирования (для спутников); при «уменьшить движение» — 0. */
function useClock() {
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      setTime((now - t0) / 1000);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return time;
}

function useScrollAngle() {
  const [angle, setAngle] = useState(START);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      setAngle(START + (window.scrollY * DEG_PER_PX * Math.PI) / 180);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return angle;
}

export function BlochSphere({ title, className = "" }: { title?: string; className?: string }) {
  const a = useScrollAngle();
  const time = useClock();
  const sats = SATELLITES.map((s) => ({
    orbit: curve((t) => s.at(t * 2 * Math.PI), a, 120),
    pos: project(s.at(s.phase + s.speed * time), a),
  }));
  const uid = useId().replace(/:/g, "");
  const psi: V3 = [Math.sin(THETA) * Math.cos(PHI), Math.sin(THETA) * Math.sin(PHI), Math.cos(THETA)];
  const foot: V3 = [psi[0], psi[1], 0];
  const P = project(psi, a);
  const ring = (g: (c: number, s: number) => V3) => curve((t) => g(Math.cos(t * 2 * Math.PI), Math.sin(t * 2 * Math.PI)), a, 120);

  const lines = {
    equator: ring((c, s) => [c, s, 0]),
    meridianXZ: ring((c, s) => [c, 0, s]),
    meridianYZ: ring((c, s) => [0, c, s]),
    z: curve(segment([0, 0, -1.14], [0, 0, 1.15]), a),
    x: curve(segment([0, 0, 0], [1.12, 0, 0]), a),
    y: curve(segment([0, 0, 0], [0, 1.16, 0]), a),
    proj1: curve(segment(psi, foot), a, 24),
    proj2: curve(segment([0, 0, 0], foot), a, 24),
  };
  const vec = curve(segment([0, 0, 0], psi), a, 24);
  const arc = curve((t) => {
    const th = t * THETA;
    return [0.32 * Math.sin(th) * Math.cos(PHI), 0.32 * Math.sin(th) * Math.sin(PHI), 0.32 * Math.cos(th)];
  }, a, 16);

  // наконечники осей: короткий отрезок у конца с маркером
  const tip = (to: V3) => {
    const end = project(to, a);
    const pre = project([to[0] * 0.95, to[1] * 0.95, to[2] * 0.97], a);
    return { pre, end };
  };
  const zTip = tip([0, 0, 1.17]);
  const yTip = tip([0, 1.18, 0]);
  const away = (p: { x: number; y: number }, d: number) => {
    const dx = p.x - CX;
    const dy = p.y - CY;
    const n = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / n) * d, y: p.y + (dy / n) * d };
  };
  const xl = away(project([1.12, 0, 0], a), 14);
  const yl = away(yTip.end, 14);
  const thetaAt = project(
    [0.44 * Math.sin(THETA / 2) * Math.cos(PHI), 0.44 * Math.sin(THETA / 2) * Math.sin(PHI), 0.44 * Math.cos(THETA / 2)],
    a,
  );
  const marker = `url(#${uid}-arrow)`;

  return (
    <svg viewBox="0 0 400 400" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <defs>
        <marker id={`${uid}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
          <path d="M1 1 L9 5 L1 9" fill="none" strokeWidth="1.5" className="stroke-ink" />
        </marker>
        {/* стекло: светлее у блика, к краю плотнее; в среднем прозрачность ≈ 85 %, оттенок слабый */}
        <radialGradient id={`${uid}-glass`} cx="0.36" cy="0.3" r="0.78">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="0.45" stopColor="#5B6B8C" stopOpacity="0.04" />
          <stop offset="0.85" stopColor="#4A5A7E" stopOpacity="0.1" />
          <stop offset="1" stopColor="#0B1B3F" stopOpacity="0.24" />
        </radialGradient>
        <radialGradient id={`${uid}-sat`} cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.5" stopColor="#8A94A6" />
          <stop offset="1" stopColor="#0B1B3F" />
        </radialGradient>
        <radialGradient id={`${uid}-shine`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.85" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-shadow`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#0B1B3F" stopOpacity="0.14" />
          <stop offset="1" stopColor="#0B1B3F" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* тень под шаром */}
      <ellipse cx={CX} cy={CY + R + 34} rx={R * 0.8} ry={14} fill={`url(#${uid}-shadow)`} />

      {/* за шаром: просвечивает сквозь стекло */}
      <g fill="none" strokeWidth="1.25" strokeDasharray="3 4" className="stroke-muted">
        <path d={lines.equator.back} />
        <path d={lines.meridianXZ.back} strokeOpacity="0.6" />
        <path d={lines.meridianYZ.back} strokeOpacity="0.6" />
        <path d={lines.z.back} />
        <path d={lines.x.back} />
        <path d={lines.y.back} />
        <path d={lines.proj1.back} />
        <path d={lines.proj2.back} />
      </g>
      <path d={vec.back} fill="none" strokeWidth="2" strokeOpacity="0.45" className="stroke-primary" />
      <path d={arc.back} fill="none" strokeWidth="1.5" strokeOpacity="0.45" className="stroke-quantum" />
      {yTip.end.covered && <line x1={yTip.pre.x} y1={yTip.pre.y} x2={yTip.end.x} y2={yTip.end.y} strokeWidth="1.25" className="stroke-muted" markerEnd={marker} opacity="0.6" />}
      {P.covered && <circle cx={P.x} cy={P.y} r="4" className="fill-primary" opacity="0.45" />}
      {sats.map((s, i) => (
        <g key={`b${i}`}>
          <path d={s.orbit.back} fill="none" strokeWidth="1" strokeDasharray="1 4" strokeOpacity="0.35" className="stroke-muted" />
          {s.pos.covered && <circle cx={s.pos.x} cy={s.pos.y} r="4" fill={`url(#${uid}-sat)`} opacity="0.5" />}
        </g>
      ))}

      {/* стекло */}
      <circle cx={CX} cy={CY} r={R} fill={`url(#${uid}-glass)`} />
      <ellipse cx={CX - R * 0.38} cy={CY - R * 0.48} rx={R * 0.26} ry={R * 0.15} transform={`rotate(-32 ${CX - R * 0.38} ${CY - R * 0.48})`} fill={`url(#${uid}-shine)`} />
      <circle cx={CX} cy={CY} r={R} fill="none" strokeWidth="1.5" className="stroke-ink" />

      {/* спереди */}
      <g fill="none" strokeWidth="1.5" className="stroke-ink">
        <path d={lines.equator.front} />
        <path d={lines.meridianXZ.front} strokeOpacity="0.35" strokeWidth="1" />
        <path d={lines.meridianYZ.front} strokeOpacity="0.35" strokeWidth="1" />
        <path d={lines.z.front} />
        <path d={lines.x.front} />
        <path d={lines.y.front} />
        <line x1={zTip.pre.x} y1={zTip.pre.y} x2={zTip.end.x} y2={zTip.end.y} markerEnd={marker} />
        {!yTip.end.covered && <line x1={yTip.pre.x} y1={yTip.pre.y} x2={yTip.end.x} y2={yTip.end.y} markerEnd={marker} />}
      </g>
      <g fill="none" strokeWidth="1.25" strokeDasharray="2 4" className="stroke-muted">
        <path d={lines.proj1.front} />
        <path d={lines.proj2.front} />
      </g>
      <path d={arc.front} fill="none" strokeWidth="1.5" className="stroke-quantum" />
      <path d={vec.front} fill="none" strokeWidth="2" className="stroke-primary" />
      {!P.covered && <circle cx={P.x} cy={P.y} r="4" className="fill-primary" />}
      {sats.map((s, i) => (
        <g key={`f${i}`}>
          <path d={s.orbit.front} fill="none" strokeWidth="1" strokeOpacity="0.3" className="stroke-ink" />
          {!s.pos.covered && <circle cx={s.pos.x} cy={s.pos.y} r="5.5" fill={`url(#${uid}-sat)`} strokeWidth="0.75" className="stroke-ink" />}
        </g>
      ))}

      <g className="fill-ink font-mono" fontSize="14">
        <text x={CX + 10} y={CY - R - 12}>|0⟩</text>
        <text x={CX + 10} y={CY + R + 18}>|1⟩</text>
        <text x={xl.x} y={xl.y} textAnchor="middle" dominantBaseline="middle">x</text>
        <text x={yl.x} y={yl.y} textAnchor="middle" dominantBaseline="middle">y</text>
      </g>
      <g className="fill-quantum font-mono" fontSize="14" opacity={P.covered ? 0.55 : 1}>
        <text x={P.x + 10} y={P.y - 6}>|ψ⟩</text>
        <text x={thetaAt.x + 6} y={thetaAt.y} dominantBaseline="middle">θ</text>
      </g>
    </svg>
  );
}
