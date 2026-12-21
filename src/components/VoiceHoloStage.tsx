import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Maximize2,
  Move,
  Palette,
  RotateCw,
  Ruler,
  Trash2,
  X,
} from 'lucide-react';

export type StageObjectKind =
  | 'triangle'
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'ellipse'
  | 'star'
  | 'polygon'
  | 'line'
  | 'arrow'
  | 'cube3d'
  | 'sphere3d'
  | 'pyramid3d'
  | 'cylinder3d'
  | 'graph'
  | 'text'
  | 'svg'
  | 'html';

export interface StageObject {
  id: string;
  kind: StageObjectKind;
  label: string;
  widthCm: number;
  heightCm: number;
  radiusCm?: number;
  depthCm?: number;
  sides?: number;
  color: string;
  rotation: number;
  scale: number;
  x: number;
  y: number;
  formula?: string;
  text?: string;
  svgMarkup?: string;
  htmlMarkup?: string;
  animate?: boolean;
  highlighted?: boolean;
  createdAt: number;
}

export interface StageActionPayload {
  action: 'add' | 'update' | 'remove' | 'clear' | 'highlight';
  target?: string;
  kind?: string;
  label?: string;
  widthCm?: number;
  heightCm?: number;
  radiusCm?: number;
  depthCm?: number;
  sides?: number;
  color?: string;
  rotation?: number;
  scale?: number;
  x?: number;
  y?: number;
  formula?: string;
  text?: string;
  svgMarkup?: string;
  htmlMarkup?: string;
  animate?: boolean;
  mode?: 'svg' | 'html';
}

// Calibrated visual centimeter scale for crisp holographic measurement display
export const PX_PER_CM = 34;

const COLOR_MAP: Record<string, string> = {
  red: '#ef4444',
  qizil: '#ef4444',
  blue: '#38bdf8',
  kok: '#38bdf8',
  "ko'k": '#38bdf8',
  kök: '#38bdf8',
  moviy: '#38bdf8',
  green: '#22c55e',
  yashil: '#22c55e',
  yaşil: '#22c55e',
  yellow: '#eab308',
  sariq: '#eab308',
  gold: '#f59e0b',
  oltin: '#f59e0b',
  orange: '#f97316',
  zargaldoq: '#f97316',
  purple: '#a855f7',
  binafsha: '#a855f7',
  binafşa: '#a855f7',
  pink: '#ec4899',
  pushti: '#ec4899',
  puşti: '#ec4899',
  cyan: '#06b6d4',
  white: '#f8fafc',
  oq: '#f8fafc',
  black: '#334155',
  qora: '#334155',
};

const QUICK_COLORS = ['#38bdf8', '#22c55e', '#ef4444', '#f59e0b', '#a855f7', '#ec4899', '#f8fafc'];

export function resolveStageColor(raw?: string): string {
  if (!raw) return '#38bdf8';
  const clean = raw.trim().toLowerCase();
  if (COLOR_MAP[clean]) return COLOR_MAP[clean];
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(clean)) return clean;
  if (/^rgba?\(/i.test(clean) || /^hsl\(/i.test(clean)) return clean;
  return '#38bdf8';
}

function clamp(num: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, num));
}

function sanitizeSvgMarkup(raw?: string): string {
  if (!raw) return '';
  let s = String(raw);
  // Strip dangerous tags, inline event handlers, javascript: URLs, and external refs
  s = s.replace(/<\s*(script|foreignObject|iframe|object|embed|link|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  s = s.replace(/<\s*(script|foreignObject|iframe|object|embed|link)\b[^>]*\/?>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript|https?|data):[^"]*"|'\s*(?:javascript|https?|data):[^']*')/gi, '');
  if (!/<svg[\s>]/i.test(s)) return '';
  return s;
}

function sanitizeHtmlForSandbox(raw?: string): string {
  if (!raw) return '';
  const body = String(raw);
  if (/<html[\s>]/i.test(body)) return body;
  return `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 8px;
    width: 100%; height: 100%;
    background: transparent;
    color: #f8fafc;
    font-family: system-ui, -apple-system, sans-serif;
    display: flex; align-items: center; justify-content: center;
    overflow: hidden;
  }
</style>
</head>
<body>${body}</body>
</html>`;
}

function normalizeKind(raw?: string): StageObjectKind {
  const k = String(raw || 'triangle').trim().toLowerCase();
  const map: Record<string, StageObjectKind> = {
    triangle: 'triangle',
    uchburchak: 'triangle',
    uçburçak: 'triangle',
    rectangle: 'rectangle',
    rect: 'rectangle',
    "to'rtburchak": 'rectangle',
    tortburchak: 'rectangle',
    törtburçak: 'rectangle',
    square: 'square',
    kvadrat: 'square',
    circle: 'circle',
    aylana: 'circle',
    doira: 'circle',
    ellipse: 'ellipse',
    oval: 'ellipse',
    star: 'star',
    yulduz: 'star',
    polygon: 'polygon',
    kopburchak: 'polygon',
    line: 'line',
    chiziq: 'line',
    çiziq: 'line',
    arrow: 'arrow',
    strelka: 'arrow',
    cube3d: 'cube3d',
    cube: 'cube3d',
    kub: 'cube3d',
    sphere3d: 'sphere3d',
    sphere: 'sphere3d',
    shar: 'sphere3d',
    şar: 'sphere3d',
    pyramid3d: 'pyramid3d',
    pyramid: 'pyramid3d',
    piramida: 'pyramid3d',
    cylinder3d: 'cylinder3d',
    cylinder: 'cylinder3d',
    silindr: 'cylinder3d',
    graph: 'graph',
    grafik: 'graph',
    text: 'text',
    matn: 'text',
    formula: 'text',
    svg: 'svg',
    html: 'html',
  };
  return map[k] || 'triangle';
}

function defaultLabelForKind(kind: StageObjectKind): string {
  const labels: Record<StageObjectKind, string> = {
    triangle: 'Uçburçak',
    rectangle: 'Törtburçak',
    square: 'Kvadrat',
    circle: 'Aylana',
    ellipse: 'Ellips',
    star: 'Yulduz',
    polygon: 'Köpburçak',
    line: 'Kesma',
    arrow: 'Yönaliş',
    cube3d: '3D Kub',
    sphere3d: '3D Şar',
    pyramid3d: '3D Piramida',
    cylinder3d: '3D Silindr',
    graph: 'Grafik',
    text: 'Formula / Matn',
    svg: 'Çizma',
    html: 'Interaktiv',
  };
  return labels[kind] || 'Şakl';
}

export function computeObjectMetrics(obj: StageObject): { summary: string; details: string } {
  const w = Number(obj.widthCm) || 0;
  const h = Number(obj.heightCm) || 0;
  const r = Number(obj.radiusCm) || w / 2;
  const d = Number(obj.depthCm) || w;
  const round = (n: number) => Math.round(n * 100) / 100;

  switch (obj.kind) {
    case 'triangle': {
      const area = round((w * h) / 2);
      const side = Math.sqrt((w / 2) ** 2 + h ** 2);
      const perim = round(w + side * 2);
      return {
        summary: `${round(w)} × ${round(h)} sm`,
        details: `S = ${area} sm² · P = ${perim} sm`,
      };
    }
    case 'rectangle':
      return {
        summary: `${round(w)} × ${round(h)} sm`,
        details: `S = ${round(w * h)} sm² · P = ${round(2 * (w + h))} sm`,
      };
    case 'square':
      return {
        summary: `${round(w)} × ${round(w)} sm`,
        details: `S = ${round(w * w)} sm² · P = ${round(4 * w)} sm`,
      };
    case 'circle':
      return {
        summary: `r = ${round(r)} sm · d = ${round(r * 2)} sm`,
        details: `S = ${round(Math.PI * r * r)} sm² · C = ${round(2 * Math.PI * r)} sm`,
      };
    case 'ellipse':
      return {
        summary: `${round(w)} × ${round(h)} sm`,
        details: `S = ${round(Math.PI * (w / 2) * (h / 2))} sm²`,
      };
    case 'cube3d':
      return {
        summary: `a = ${round(w)} sm`,
        details: `V = ${round(w ** 3)} sm³ · S = ${round(6 * w * w)} sm²`,
      };
    case 'sphere3d':
      return {
        summary: `r = ${round(r)} sm`,
        details: `V = ${round((4 / 3) * Math.PI * r ** 3)} sm³`,
      };
    case 'pyramid3d':
      return {
        summary: `${round(w)} × ${round(h)} sm`,
        details: `V = ${round((w * d * h) / 3)} sm³`,
      };
    case 'cylinder3d':
      return {
        summary: `r = ${round(r)} sm · h = ${round(h)} sm`,
        details: `V = ${round(Math.PI * r * r * h)} sm³`,
      };
    case 'line':
    case 'arrow':
      return {
        summary: `L = ${round(w)} sm`,
        details: `${round(obj.rotation)}°`,
      };
    case 'graph':
      return {
        summary: obj.formula || 'y = x²',
        details: `${round(w)} × ${round(h)} sm`,
      };
    case 'text':
      return {
        summary: '',
        details: '',
      };
    default:
      return {
        summary: `${round(w)} × ${round(h)} sm`,
        details: '',
      };
  }
}

export function summarizeStageForAi(objects: StageObject[]): string {
  if (objects.length === 0) return '';
  return objects
    .slice(-8)
    .map((o, i) => {
      const m = computeObjectMetrics(o);
      return `${i + 1}. id="${o.id}" kind="${o.kind}" label="${o.label}" color="${o.color}" widthCm=${o.widthCm} heightCm=${o.heightCm}${o.radiusCm ? ` radiusCm=${o.radiusCm}` : ''} rotation=${o.rotation} ${m.details ? `(${m.details})` : ''}`;
    })
    .join('\n');
}

function findTargetIndex(objects: StageObject[], target?: string): number {
  if (objects.length === 0) return -1;
  const t = String(target || 'last').trim().toLowerCase();
  if (!t || t === 'last' || t === 'oxirgi' || t === 'buni') return objects.length - 1;
  const byId = objects.findIndex((o) => o.id.toLowerCase() === t);
  if (byId >= 0) return byId;
  const normalizedKind = normalizeKind(t);
  for (let i = objects.length - 1; i >= 0; i--) {
    if (objects[i].label.toLowerCase().includes(t) || objects[i].kind === normalizedKind) {
      return i;
    }
  }
  return objects.length - 1;
}

export function applyStageAction(prev: StageObject[], payload: StageActionPayload): StageObject[] {
  const action = String(payload.action || 'add').toLowerCase();

  if (action === 'clear') {
    return [];
  }

  if (action === 'remove') {
    if (String(payload.target || '').toLowerCase() === 'all') return [];
    const idx = findTargetIndex(prev, payload.target);
    if (idx < 0) return prev;
    return prev.filter((_, i) => i !== idx);
  }

  if (action === 'highlight') {
    const idx = findTargetIndex(prev, payload.target);
    if (idx < 0) return prev;
    return prev.map((o, i) => ({ ...o, highlighted: i === idx }));
  }

  if (action === 'update') {
    if (prev.length === 0) {
      // If user asks to resize/color before creating, create a sensible default shape!
      return applyStageAction(prev, { ...payload, action: 'add' });
    }
    const isAll = String(payload.target || '').toLowerCase() === 'all';
    const targetIdx = isAll ? -1 : findTargetIndex(prev, payload.target);

    return prev.map((obj, idx) => {
      if (!isAll && idx !== targetIdx) return obj;
      const next: StageObject = { ...obj, highlighted: true };
      if (payload.kind) next.kind = normalizeKind(payload.kind);
      if (payload.label) next.label = String(payload.label).slice(0, 40);
      if (typeof payload.widthCm === 'number' && !isNaN(payload.widthCm)) {
        next.widthCm = clamp(payload.widthCm, 1, 16);
        if (next.kind === 'square' || next.kind === 'cube3d') {
          next.heightCm = next.widthCm;
          next.depthCm = next.widthCm;
        }
        if (next.kind === 'circle' || next.kind === 'sphere3d') {
          next.radiusCm = next.widthCm / 2;
          next.heightCm = next.widthCm;
        }
      }
      if (typeof payload.heightCm === 'number' && !isNaN(payload.heightCm)) {
        next.heightCm = clamp(payload.heightCm, 1, 16);
        if (next.kind === 'square') next.widthCm = next.heightCm;
      }
      if (typeof payload.radiusCm === 'number' && !isNaN(payload.radiusCm)) {
        next.radiusCm = clamp(payload.radiusCm, 0.5, 8);
        next.widthCm = clamp(next.radiusCm * 2, 1, 16);
        if (next.kind === 'circle' || next.kind === 'sphere3d') {
          next.heightCm = next.widthCm;
        }
      }
      if (typeof payload.depthCm === 'number' && !isNaN(payload.depthCm)) {
        next.depthCm = clamp(payload.depthCm, 1, 14);
      }
      if (typeof payload.sides === 'number' && !isNaN(payload.sides)) {
        next.sides = Math.round(clamp(payload.sides, 3, 12));
      }
      if (payload.color) next.color = resolveStageColor(payload.color);
      if (typeof payload.rotation === 'number' && !isNaN(payload.rotation)) {
        next.rotation = payload.rotation % 360;
      }
      if (typeof payload.scale === 'number' && !isNaN(payload.scale)) {
        const mult = clamp(payload.scale, 0.4, 2.5);
        next.widthCm = clamp(Math.round(next.widthCm * mult * 10) / 10, 1, 16);
        next.heightCm = clamp(Math.round(next.heightCm * mult * 10) / 10, 1, 16);
        if (next.radiusCm) next.radiusCm = clamp(Math.round(next.radiusCm * mult * 10) / 10, 0.5, 8);
      }
      if (typeof payload.x === 'number' && !isNaN(payload.x)) next.x = clamp(payload.x, -260, 260);
      if (typeof payload.y === 'number' && !isNaN(payload.y)) next.y = clamp(payload.y, -190, 190);
      if (payload.formula !== undefined) next.formula = String(payload.formula);
      if (payload.text !== undefined) next.text = String(payload.text);
      if (payload.svgMarkup) next.svgMarkup = sanitizeSvgMarkup(payload.svgMarkup);
      if (payload.htmlMarkup) next.htmlMarkup = payload.htmlMarkup;
      if (typeof payload.animate === 'boolean') next.animate = payload.animate;
      return next;
    });
  }

  // action === 'add'
  const kind: StageObjectKind =
    payload.mode === 'svg' || payload.svgMarkup
      ? 'svg'
      : payload.mode === 'html' || payload.htmlMarkup
      ? 'html'
      : normalizeKind(payload.kind);

  const defaultW =
    kind === 'html' ? 10.5 : kind === 'svg' ? 8.5 : kind === 'graph' ? 8.5 : kind === 'line' || kind === 'arrow' ? 6 : 5;
  const widthCm = clamp(
    typeof payload.widthCm === 'number' && !isNaN(payload.widthCm)
      ? payload.widthCm
      : typeof payload.radiusCm === 'number'
      ? payload.radiusCm * 2
      : defaultW,
    1,
    16
  );
  const heightCm = clamp(
    typeof payload.heightCm === 'number' && !isNaN(payload.heightCm)
      ? payload.heightCm
      : kind === 'triangle'
      ? Math.round(widthCm * 0.866 * 10) / 10
      : kind === 'square' || kind === 'circle' || kind === 'cube3d' || kind === 'sphere3d' || kind === 'star' || kind === 'polygon'
      ? widthCm
      : kind === 'rectangle'
      ? Math.round(widthCm * 0.65 * 10) / 10
      : kind === 'html'
      ? 7.8
      : kind === 'svg'
      ? 7
      : kind === 'graph'
      ? 6.2
      : widthCm * 0.8,
    1,
    16
  );

  // Subtle stagger offset when multiple objects are placed without explicit coords
  const stagger = prev.length > 0 ? ((prev.length % 4) - 1.5) * 28 : 0;

  const newObj: StageObject = {
    id: `stage_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    label: payload.label ? String(payload.label).slice(0, 40) : defaultLabelForKind(kind),
    widthCm,
    heightCm,
    radiusCm:
      kind === 'circle' || kind === 'sphere3d' || kind === 'cylinder3d'
        ? clamp(typeof payload.radiusCm === 'number' ? payload.radiusCm : widthCm / 2, 0.5, 8)
        : undefined,
    depthCm:
      kind === 'cube3d' || kind === 'pyramid3d'
        ? clamp(typeof payload.depthCm === 'number' ? payload.depthCm : widthCm, 1, 14)
        : undefined,
    sides: typeof payload.sides === 'number' ? Math.round(clamp(payload.sides, 3, 12)) : kind === 'star' ? 5 : 6,
    color: resolveStageColor(payload.color),
    rotation: typeof payload.rotation === 'number' ? payload.rotation % 360 : 0,
    scale: 1,
    x: typeof payload.x === 'number' ? clamp(payload.x, -260, 260) : stagger,
    y: typeof payload.y === 'number' ? clamp(payload.y, -190, 190) : 0,
    formula: payload.formula ? String(payload.formula) : kind === 'graph' ? 'y = x^2' : undefined,
    text: payload.text ? String(payload.text) : undefined,
    svgMarkup: payload.svgMarkup ? sanitizeSvgMarkup(payload.svgMarkup) : undefined,
    htmlMarkup: payload.htmlMarkup ? String(payload.htmlMarkup) : undefined,
    animate: payload.animate ?? (kind === 'cube3d' || kind === 'pyramid3d' || kind === 'sphere3d' || kind === 'cylinder3d'),
    highlighted: true,
    createdAt: Date.now(),
  };

  return [...prev.map((o) => ({ ...o, highlighted: false })).slice(-7), newObj];
}

/**
 * 0ms instant local Uzbek stage parser for ultra-snappy shape edits while AI speaks!
 * Handles e.g. "enini 5 sm qil", "bo'yini 7 sm qil", "rangini qizil qil", "aylantir", "kattalashtir", "tozala".
 */
export function tryInstantStageEdit(
  rawText: string,
  hasObjects: boolean
): StageActionPayload | null {
  const t = rawText.toLowerCase().trim();
  if (!t || !hasObjects) return null;

  if (/(hammasini\s+o['‘’`]?chir|sahnani\s+tozala|tozalab\s+yubor|clear\s+stage|delete\s+all)/i.test(t)) {
    return { action: 'clear' };
  }

  const numMatch = t.match(/(\d+(?:[.,]\d+)?)\s*(?:sm|santimetr|cm)/i);
  if (numMatch) {
    const val = parseFloat(numMatch[1].replace(',', '.'));
    if (!isNaN(val) && val > 0 && val <= 20) {
      if (/(eni|kenglig|asos|width|base)/i.test(t)) {
        return { action: 'update', target: 'last', widthCm: val };
      }
      if (/(bo['‘’`]?y|böy|balandlig|uzunlig|height)/i.test(t)) {
        return { action: 'update', target: 'last', heightCm: val };
      }
      if (/(radius)/i.test(t)) {
        return { action: 'update', target: 'last', radiusCm: val };
      }
    }
  }

  for (const [word, hex] of Object.entries(COLOR_MAP)) {
    if (
      new RegExp(`(rangi|rangini|color).{0,16}\\b${word}\\b|\\b${word}\\b.{0,12}(qil|bo['‘’\`]?ya|qilib)`, 'i').test(t)
    ) {
      return { action: 'update', target: 'last', color: hex };
    }
  }

  if (/(kattalaşt|kattalasht|yirikla|make\s+bigger|bigger)/i.test(t)) {
    return { action: 'update', target: 'last', scale: 1.32 };
  }
  if (/(kiçrayt|kichrayt|make\s+smaller|smaller)/i.test(t)) {
    return { action: 'update', target: 'last', scale: 0.76 };
  }
  const degMatch = t.match(/(\d{1,3})\s*(?:gradus|daraja|deg)/i);
  if (degMatch) {
    return { action: 'update', target: 'last', rotation: parseInt(degMatch[1], 10) };
  }
  if (/(aylantir|burib|rotate)/i.test(t)) {
    return { action: 'update', target: 'last', rotation: 45 };
  }
  return null;
}

/** Safe math expression evaluator for live Cartesian graph plotting (NO eval / NO Function). */
function evalSimpleFormula(formula: string, x: number): number {
  const cleaned = formula
    .toLowerCase()
    .replace(/^y\s*=\s*/, '')
    .replace(/^f\(x\)\s*=\s*/, '')
    .replace(/\s+/g, '')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3');

  if (cleaned.includes('sin(')) {
    const k = parseFloat(cleaned.split('sin(')[0]) || 1;
    return k * Math.sin(x);
  }
  if (cleaned.includes('cos(')) {
    const k = parseFloat(cleaned.split('cos(')[0]) || 1;
    return k * Math.cos(x);
  }
  if (cleaned.includes('tan(')) {
    const k = parseFloat(cleaned.split('tan(')[0]) || 1;
    return Math.max(-5, Math.min(5, k * Math.tan(x)));
  }
  if (cleaned.includes('abs(')) {
    return Math.abs(x);
  }
  if (cleaned.includes('sqrt(')) {
    return x >= 0 ? Math.sqrt(x) : NaN;
  }
  if (cleaned.includes('x^3')) {
    return (x * x * x) / 6;
  }
  if (cleaned.includes('x^2')) {
    const coeffMatch = cleaned.match(/^(-?\d*\.?\d*)\*?x\^2/);
    const a = coeffMatch && coeffMatch[1] !== '' && coeffMatch[1] !== '-' ? parseFloat(coeffMatch[1]) : coeffMatch?.[1] === '-' ? -1 : 1;
    const cMatch = cleaned.match(/([+-]\d+\.?\d*)$/);
    const c = cMatch ? parseFloat(cMatch[1]) : 0;
    return (a * x * x) / 3 + c * 0.4;
  }
  if (cleaned.includes('1/x')) {
    return Math.abs(x) < 0.25 ? NaN : 1.5 / x;
  }
  // Linear: a*x + b
  const linMatch = cleaned.match(/^(-?\d*\.?\d*)\*?x([+-]\d+\.?\d*)?$/);
  if (linMatch) {
    const a = linMatch[1] === '' ? 1 : linMatch[1] === '-' ? -1 : parseFloat(linMatch[1]);
    const b = linMatch[2] ? parseFloat(linMatch[2]) : 0;
    return a * x + b * 0.5;
  }
  return x * x * 0.3;
}

const ShapeVisual: React.FC<{ obj: StageObject; arMode: boolean }> = ({ obj, arMode }) => {
  const wPx = Math.round(obj.widthCm * PX_PER_CM);
  const hPx = Math.round(obj.heightCm * PX_PER_CM);
  const color = obj.color || '#38bdf8';

  const safeSvg = useMemo(
    () => (obj.kind === 'svg' ? sanitizeSvgMarkup(obj.svgMarkup) : ''),
    [obj.kind, obj.svgMarkup]
  );

  const graphPath = useMemo(() => {
    if (obj.kind !== 'graph') return '';
    const f = obj.formula || 'y = x^2';
    const gw = Math.max(160, wPx);
    const gh = Math.max(130, hPx);
    let d = '';
    let started = false;
    const steps = 90;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = -4 + t * 8;
      const y = evalSimpleFormula(f, x);
      if (isNaN(y) || !isFinite(y) || Math.abs(y) > 8) {
        started = false;
        continue;
      }
      const px = t * gw;
      const py = gh / 2 - (y / 4.2) * (gh / 2);
      d += started ? ` L ${px.toFixed(1)} ${py.toFixed(1)}` : `M ${px.toFixed(1)} ${py.toFixed(1)}`;
      started = true;
    }
    return d;
  }, [obj.kind, obj.formula, wPx, hPx]);

  if (obj.kind === 'html' && obj.htmlMarkup) {
    return (
      <div
        style={{ width: Math.min(540, Math.max(240, wPx)), height: Math.min(390, Math.max(190, hPx)) }}
        className="rounded-2xl overflow-hidden border border-white/25 bg-slate-950/75 backdrop-blur-md shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
      >
        <iframe
          title={obj.label}
          sandbox="allow-scripts"
          srcDoc={sanitizeHtmlForSandbox(obj.htmlMarkup)}
          className="w-full h-full border-0 bg-transparent"
        />
      </div>
    );
  }

  if (obj.kind === 'svg' && safeSvg) {
    return (
      <div
        style={{ width: Math.min(440, Math.max(150, wPx)), height: Math.min(360, Math.max(130, hPx)) }}
        className="flex items-center justify-center drop-shadow-[0_12px_32px_rgba(56,189,248,0.35)] [&>svg]:w-full [&>svg]:h-full [&>svg]:max-w-full [&>svg]:max-h-full"
        dangerouslySetInnerHTML={{ __html: safeSvg }}
      />
    );
  }

  if (obj.kind === 'text') {
    return (
      <div
        style={{ borderColor: `${color}88` }}
        className="max-w-[320px] px-5 py-3.5 rounded-2xl border bg-slate-950/70 backdrop-blur-xl text-white shadow-[0_12px_40px_rgba(0,0,0,0.35)] text-center"
      >
        <div className="text-lg sm:text-xl font-bold tracking-tight" style={{ color }}>
          {obj.text || obj.formula || obj.label}
        </div>
      </div>
    );
  }

  if (obj.kind === 'cube3d') {
    const s = Math.max(76, Math.min(200, wPx));
    const half = s / 2;
    const faceStyle: React.CSSProperties = {
      position: 'absolute',
      width: s,
      height: s,
      border: `2px solid ${color}`,
      background: `linear-gradient(135deg, ${color}3d, ${color}14)`,
      boxShadow: `inset 0 0 24px ${color}35, 0 0 18px ${color}25`,
      backdropFilter: 'blur(3px)',
    };
    return (
      <div className="flex items-center justify-center" style={{ width: s * 1.45, height: s * 1.45, perspective: 620 }}>
        <motion.div
          animate={{ rotateX: [18, 32, 18], rotateY: [0, 360] }}
          transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
          style={{ width: s, height: s, position: 'relative', transformStyle: 'preserve-3d' }}
        >
          <div style={{ ...faceStyle, transform: `translateZ(${half}px)` }} />
          <div style={{ ...faceStyle, transform: `rotateY(180deg) translateZ(${half}px)` }} />
          <div style={{ ...faceStyle, transform: `rotateY(90deg) translateZ(${half}px)` }} />
          <div style={{ ...faceStyle, transform: `rotateY(-90deg) translateZ(${half}px)` }} />
          <div style={{ ...faceStyle, transform: `rotateX(90deg) translateZ(${half}px)` }} />
          <div style={{ ...faceStyle, transform: `rotateX(-90deg) translateZ(${half}px)` }} />
        </motion.div>
      </div>
    );
  }

  if (obj.kind === 'sphere3d') {
    const d = Math.max(82, Math.min(240, (obj.radiusCm || obj.widthCm / 2) * 2 * PX_PER_CM));
    return (
      <motion.div
        animate={{ rotate: [0, 360] }}
        transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
        style={{
          width: d,
          height: d,
          borderRadius: '9999px',
          background: `radial-gradient(circle at 32% 28%, #ffffffdd 0%, ${color} 42%, #0f172a 100%)`,
          boxShadow: `0 0 42px ${color}66, inset -16px -18px 34px rgba(0,0,0,0.45)`,
          border: `1.5px solid ${color}88`,
        }}
        className="relative"
      >
        <div
          style={{ borderColor: `${color}55` }}
          className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[34%] rounded-full border"
        />
        <div
          style={{ borderColor: `${color}40` }}
          className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[38%] rounded-full border"
        />
      </motion.div>
    );
  }

  if (obj.kind === 'pyramid3d') {
    const s = Math.max(110, Math.min(260, wPx));
    const h = Math.max(110, Math.min(240, hPx));
    return (
      <svg width={s + 24} height={h + 24} viewBox={`0 0 ${s + 24} ${h + 24}`} className="drop-shadow-[0_12px_34px_rgba(56,189,248,0.4)] overflow-visible">
        <defs>
          <linearGradient id={`pyrA_${obj.id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.68" />
            <stop offset="100%" stopColor={color} stopOpacity="0.18" />
          </linearGradient>
          <linearGradient id={`pyrB_${obj.id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor={color} stopOpacity="0.28" />
          </linearGradient>
        </defs>
        <polygon points={`${s / 2 + 12},12 16,${h - 4} ${s * 0.62 + 12},${h + 14}`} fill={`url(#pyrB_${obj.id})`} stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
        <polygon points={`${s / 2 + 12},12 ${s * 0.62 + 12},${h + 14} ${s + 8},${h - 14}`} fill={`url(#pyrA_${obj.id})`} stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
        <line x1={16} y1={h - 4} x2={s * 0.44 + 12} y2={h - 24} stroke={color} strokeWidth="1.5" strokeDasharray="5 4" opacity="0.65" />
        <line x1={s * 0.44 + 12} y1={h - 24} x2={s + 8} y2={h - 14} stroke={color} strokeWidth="1.5" strokeDasharray="5 4" opacity="0.65" />
        <line x1={s / 2 + 12} y1={12} x2={s * 0.44 + 12} y2={h - 24} stroke={color} strokeWidth="1.5" strokeDasharray="5 4" opacity="0.65" />
      </svg>
    );
  }

  if (obj.kind === 'cylinder3d') {
    const d = Math.max(88, Math.min(220, (obj.radiusCm || obj.widthCm / 2) * 2 * PX_PER_CM));
    const h = Math.max(100, Math.min(230, hPx));
    const ry = Math.max(14, d * 0.22);
    return (
      <svg width={d + 16} height={h + ry * 2} viewBox={`0 0 ${d + 16} ${h + ry * 2}`} className="drop-shadow-[0_12px_32px_rgba(56,189,248,0.35)]">
        <path
          d={`M 8 ${ry} L 8 ${h + ry} A ${d / 2} ${ry} 0 0 0 ${d + 8} ${h + ry} L ${d + 8} ${ry}`}
          fill={`${color}33`}
          stroke={color}
          strokeWidth="2.4"
        />
        <ellipse cx={d / 2 + 8} cy={ry} rx={d / 2} ry={ry} fill={`${color}55`} stroke={color} strokeWidth="2.4" />
        <ellipse cx={d / 2 + 8} cy={h + ry} rx={d / 2} ry={ry} fill="none" stroke={color} strokeWidth="1.6" strokeDasharray="5 4" opacity="0.7" />
      </svg>
    );
  }

  if (obj.kind === 'graph') {
    const gw = Math.max(180, Math.min(360, wPx));
    const gh = Math.max(140, Math.min(260, hPx));
    return (
      <div className="p-2.5 rounded-2xl bg-slate-950/70 backdrop-blur-md border border-white/20 shadow-[0_14px_40px_rgba(0,0,0,0.4)]">
        <svg width={gw} height={gh} viewBox={`0 0 ${gw} ${gh}`} className="overflow-visible">
          <line x1={0} y1={gh / 2} x2={gw} y2={gh / 2} stroke="rgba(255,255,255,0.38)" strokeWidth="1.4" />
          <line x1={gw / 2} y1={0} x2={gw / 2} y2={gh} stroke="rgba(255,255,255,0.38)" strokeWidth="1.4" />
          <path d={graphPath} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" className="drop-shadow-[0_0_8px_rgba(56,189,248,0.85)]" />
        </svg>
      </div>
    );
  }

  // Standard 2D calibrated vector geometry with glowing edges and dimension guides
  const pad = 26;
  const svgW = Math.max(84, Math.min(460, wPx)) + pad * 2;
  const svgH = Math.max(80, Math.min(360, hPx)) + pad * 2;
  const innerW = svgW - pad * 2;
  const innerH = svgH - pad * 2;
  const stroke = color;
  const fill = `${color}${arMode ? '44' : '30'}`;

  const renderShapeSvg = () => {
    if (obj.kind === 'triangle') {
      const p1 = `${pad + innerW / 2},${pad}`;
      const p2 = `${pad},${pad + innerH}`;
      const p3 = `${pad + innerW},${pad + innerH}`;
      return (
        <>
          <polygon points={`${p1} ${p2} ${p3}`} fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" />
          {/* Altitude guide */}
          <line x1={pad + innerW / 2} y1={pad} x2={pad + innerW / 2} y2={pad + innerH} stroke={stroke} strokeWidth="1.4" strokeDasharray="4 4" opacity="0.7" />
          {/* Glowing vertices */}
          <circle cx={pad + innerW / 2} cy={pad} r="4.2" fill="#fff" stroke={stroke} strokeWidth="2" />
          <circle cx={pad} cy={pad + innerH} r="4.2" fill="#fff" stroke={stroke} strokeWidth="2" />
          <circle cx={pad + innerW} cy={pad + innerH} r="4.2" fill="#fff" stroke={stroke} strokeWidth="2" />
          {/* Base cm bracket */}
          <line x1={pad} y1={pad + innerH + 14} x2={pad + innerW} y2={pad + innerH + 14} stroke="#ffffffcc" strokeWidth="1.3" />
          <text x={pad + innerW / 2} y={pad + innerH + 24} textAnchor="middle" fill="#fff" fontSize="11.5" fontWeight="700">
            {obj.widthCm} sm
          </text>
        </>
      );
    }
    if (obj.kind === 'rectangle' || obj.kind === 'square') {
      return (
        <>
          <rect x={pad} y={pad} width={innerW} height={innerH} rx={4} fill={fill} stroke={stroke} strokeWidth="3.2" />
          <line x1={pad} y1={pad + innerH + 14} x2={pad + innerW} y2={pad + innerH + 14} stroke="#ffffffcc" strokeWidth="1.3" />
          <text x={pad + innerW / 2} y={pad + innerH + 24} textAnchor="middle" fill="#fff" fontSize="11.5" fontWeight="700">
            {obj.widthCm} sm
          </text>
          <text x={pad - 8} y={pad + innerH / 2 + 4} textAnchor="end" fill="#fff" fontSize="11" fontWeight="700">
            {obj.heightCm}
          </text>
        </>
      );
    }
    if (obj.kind === 'circle') {
      const r = Math.min(innerW, innerH) / 2;
      const cx = svgW / 2;
      const cy = svgH / 2;
      return (
        <>
          <circle cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth="3.2" />
          <line x1={cx} y1={cy} x2={cx + r} y2={cy} stroke="#ffffffcc" strokeWidth="1.6" strokeDasharray="4 3" />
          <circle cx={cx} cy={cy} r="3.5" fill="#fff" />
          <text x={cx + r / 2} y={cy - 6} textAnchor="middle" fill="#fff" fontSize="11" fontWeight="700">
            r={obj.radiusCm ?? obj.widthCm / 2} sm
          </text>
        </>
      );
    }
    if (obj.kind === 'ellipse') {
      return (
        <ellipse cx={svgW / 2} cy={svgH / 2} rx={innerW / 2} ry={innerH / 2} fill={fill} stroke={stroke} strokeWidth="3.2" />
      );
    }
    if (obj.kind === 'star') {
      const n = Math.max(4, obj.sides || 5);
      const cx = svgW / 2;
      const cy = svgH / 2;
      const outer = Math.min(innerW, innerH) / 2;
      const inner = outer * 0.44;
      const pts: string[] = [];
      for (let i = 0; i < n * 2; i++) {
        const rad = i % 2 === 0 ? outer : inner;
        const a = (Math.PI / n) * i - Math.PI / 2;
        pts.push(`${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`);
      }
      return <polygon points={pts.join(' ')} fill={fill} stroke={stroke} strokeWidth="2.8" strokeLinejoin="round" />;
    }
    if (obj.kind === 'polygon') {
      const n = Math.max(3, obj.sides || 6);
      const cx = svgW / 2;
      const cy = svgH / 2;
      const r = Math.min(innerW, innerH) / 2;
      const pts: string[] = [];
      for (let i = 0; i < n; i++) {
        const a = ((Math.PI * 2) / n) * i - Math.PI / 2;
        pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
      }
      return <polygon points={pts.join(' ')} fill={fill} stroke={stroke} strokeWidth="3" strokeLinejoin="round" />;
    }
    // line or arrow
    return (
      <>
        <line x1={pad} y1={svgH / 2} x2={pad + innerW} y2={svgH / 2} stroke={stroke} strokeWidth="4" strokeLinecap="round" />
        {obj.kind === 'arrow' && (
          <polygon
            points={`${pad + innerW + 2},${svgH / 2} ${pad + innerW - 14},${svgH / 2 - 9} ${pad + innerW - 14},${svgH / 2 + 9}`}
            fill={stroke}
          />
        )}
        <text x={svgW / 2} y={svgH / 2 - 12} textAnchor="middle" fill="#fff" fontSize="12" fontWeight="700">
          {obj.widthCm} sm
        </text>
      </>
    );
  };

  return (
    <svg
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="overflow-visible"
      style={{ filter: `drop-shadow(0 0 16px ${color}66)` }}
    >
      {renderShapeSvg()}
    </svg>
  );
};

interface VoiceHoloStageProps {
  objects: StageObject[];
  arCameraActive: boolean;
  onUpdateObject: (id: string, patch: Partial<StageObject>) => void;
  onRemoveObject: (id: string) => void;
  onClearAll: () => void;
}

export const VoiceHoloStage: React.FC<VoiceHoloStageProps> = ({
  objects,
  arCameraActive,
  onUpdateObject,
  onRemoveObject,
  onClearAll,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const draggingRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (objects.length > 0 && (!selectedId || !objects.some((o) => o.id === selectedId))) {
      setSelectedId(objects[objects.length - 1].id);
    }
  }, [objects, selectedId]);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = draggingRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      onUpdateObject(d.id, {
        x: clamp(d.origX + dx, -280, 280),
        y: clamp(d.origY + dy, -200, 200),
      });
    },
    [onUpdateObject]
  );

  const handlePointerUp = useCallback(() => {
    draggingRef.current = null;
  }, []);

  const selectedObj = objects.find((o) => o.id === selectedId) || objects[objects.length - 1] || null;

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="relative w-full h-full overflow-hidden flex items-center justify-center touch-none"
    >
      {/* Subtle 1cm Calibrated Hologram Grid */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${
          arCameraActive ? 'opacity-25' : 'opacity-45'
        }`}
        style={{
          backgroundImage: `linear-gradient(to right, rgba(125,211,252,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(125,211,252,0.22) 1px, transparent 1px)`,
          backgroundSize: `${PX_PER_CM}px ${PX_PER_CM}px`,
          backgroundPosition: 'center center',
        }}
      />

      {/* Empty Stage Hint */}
      {objects.length === 0 && (
        <div className="relative z-10 text-center px-6 max-w-sm pointer-events-none">
          <div className="text-sm sm:text-base font-semibold text-white/90 drop-shadow">
            Hayolingizdagi narsani ayting
          </div>
          <p className="mt-1.5 text-xs text-sky-100/75 leading-relaxed">
            “Uçburçak çiz”, “enini 5 sm qil”, “3D kub yarat”, “quyosh sistemasi körsat” yoki “kalkulyator yasab ber”
          </p>
        </div>
      )}

      {/* Floating Stage Objects */}
      <AnimatePresence>
        {objects.map((obj) => {
          const metrics = computeObjectMetrics(obj);
          const isSelected = selectedObj?.id === obj.id;
          return (
            <motion.div
              key={obj.id}
              initial={{ opacity: 0, scale: 0.45, y: obj.y + 18, x: obj.x }}
              animate={{
                opacity: 1,
                scale: obj.scale || 1,
                x: obj.x,
                y: obj.y,
                rotate: obj.rotation || 0,
              }}
              exit={{ opacity: 0, scale: 0.35 }}
              transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              onPointerDown={(e) => {
                setSelectedId(obj.id);
                if (obj.kind === 'html') return;
                draggingRef.current = {
                  id: obj.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: obj.x,
                  origY: obj.y,
                };
              }}
              className={`absolute flex flex-col items-center cursor-grab active:cursor-grabbing ${
                isSelected ? 'z-20' : 'z-10'
              }`}
            >
              {/* Floating label & live math readout */}
              <div className="mb-1.5 px-2.5 py-0.5 rounded-full bg-slate-950/65 backdrop-blur-md border border-white/15 flex items-center gap-1.5 whitespace-nowrap shadow-sm">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: obj.color }} />
                <span className="text-[11px] font-semibold text-white">{obj.label}</span>
                {metrics.summary && (
                  <span className="text-[10px] text-sky-200/90 tabular-nums">{metrics.summary}</span>
                )}
              </div>

              <ShapeVisual obj={obj} arMode={arCameraActive} />

              {metrics.details && (
                <div className="mt-1 px-2 py-0.5 rounded-full bg-slate-950/55 backdrop-blur-sm text-[10px] font-medium text-sky-100/90 tabular-nums">
                  {metrics.details}
                </div>
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>

      {/* Compact Direct Manipulation Toolbar for Active Object */}
      {selectedObj && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-slate-950/70 backdrop-blur-xl border border-white/20 shadow-xl max-w-[94%] overflow-x-auto">
          <Ruler className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span className="text-[11px] font-semibold text-white shrink-0">{selectedObj.widthCm}sm</span>
          <input
            type="range"
            min={2}
            max={13}
            step={0.5}
            value={selectedObj.widthCm}
            onChange={(e) => {
              const val = parseFloat(e.target.value);
              const patch: Partial<StageObject> = { widthCm: val };
              if (selectedObj.kind === 'square' || selectedObj.kind === 'cube3d') {
                patch.heightCm = val;
                patch.depthCm = val;
              } else if (selectedObj.kind === 'circle' || selectedObj.kind === 'sphere3d') {
                patch.radiusCm = Math.round((val / 2) * 10) / 10;
                patch.heightCm = val;
              } else if (selectedObj.kind === 'triangle') {
                patch.heightCm = Math.round(val * 0.866 * 10) / 10;
              }
              onUpdateObject(selectedObj.id, patch);
            }}
            aria-label="Eni (sm)"
            className="w-16 sm:w-20 accent-sky-400 cursor-pointer shrink-0"
          />

          <div className="w-px h-4 bg-white/15 shrink-0" />

          <div className="flex items-center gap-1 shrink-0">
            {QUICK_COLORS.slice(0, 5).map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => onUpdateObject(selectedObj.id, { color: hex })}
                style={{ backgroundColor: hex }}
                aria-label="Rangni özgairiş"
                className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                  selectedObj.color === hex ? 'border-white scale-115' : 'border-white/30'
                }`}
              />
            ))}
          </div>

          <div className="w-px h-4 bg-white/15 shrink-0" />

          <button
            type="button"
            onClick={() => onUpdateObject(selectedObj.id, { rotation: ((selectedObj.rotation || 0) + 45) % 360 })}
            title="Aylantiriş"
            className="p-1 text-white/80 hover:text-sky-300 cursor-pointer shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onUpdateObject(selectedObj.id, { x: 0, y: 0, rotation: 0 })}
            title="Markazga qaytariş"
            className="p-1 text-white/80 hover:text-sky-300 cursor-pointer shrink-0"
          >
            <Move className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onRemoveObject(selectedObj.id)}
            title="Öçiriş"
            className="p-1 text-white/75 hover:text-rose-400 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          {objects.length > 1 && (
            <button
              type="button"
              onClick={onClearAll}
              title="Hammasini tozalaş"
              className="p-1 text-white/75 hover:text-rose-400 cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Subtle calibration note */}
      <div className="pointer-events-none absolute bottom-2 left-3 z-20 flex items-center gap-1.5 text-[10px] text-white/60">
        <Maximize2 className="w-3 h-3" />
        <span>1 sm = {PX_PER_CM} px · Sudrab siljiting</span>
      </div>
      {arCameraActive && (
        <div className="pointer-events-none absolute bottom-2 right-3 z-20 flex items-center gap-1.5 text-[10px] text-emerald-300/90 font-medium">
          <Palette className="w-3 h-3" />
          <span>AR jonli rejim</span>
        </div>
      )}
    </div>
  );
};
