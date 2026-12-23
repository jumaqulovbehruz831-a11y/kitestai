import React, { useEffect, useRef } from 'react';

export interface FacePoint {
  x: number;
  y: number;
}

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FaceMeshStatus = 'idle' | 'tracking' | 'locked' | 'success' | 'error';

interface FaceMeshOverlayProps {
  /** Live ref updated by the neural tracker (zero React re-render latency, 60 FPS gliding lines). */
  landmarksRef?: React.MutableRefObject<FacePoint[]>;
  /** Live bounding box ref updated by the neural tracker. */
  boxRef?: React.MutableRefObject<FaceBox | null>;
  /** Optional prop fallback if caller passes landmarks via state. */
  landmarks?: FacePoint[];
  box?: FaceBox | null;
  status: FaceMeshStatus;
  size?: number;
  scanProgress?: number;
}

// 68-point anatomical triangulation edges connecting forehead/brows, eyes, nose, cheeks, lips & jaw
const TRIANGULATION_PAIRS: Array<[number, number]> = [
  // Brows to eyes & nose bridge
  [17, 36], [18, 36], [19, 37], [20, 38], [21, 39], [21, 27],
  [22, 27], [22, 42], [23, 43], [24, 44], [25, 45], [26, 45],
  [21, 22], [19, 27], [24, 27],
  // Eyes to cheeks & nose bridge
  [36, 0], [36, 1], [41, 2], [41, 3], [40, 31], [39, 31], [39, 28], [39, 29],
  [45, 16], [45, 15], [46, 14], [46, 13], [47, 35], [42, 35], [42, 28], [42, 29],
  // Nose struts
  [27, 31], [27, 35], [28, 31], [28, 35], [29, 32], [29, 34], [30, 31], [30, 33], [30, 35],
  // Cheeks to mouth
  [2, 31], [3, 48], [4, 48], [5, 48], [6, 59], [7, 58],
  [14, 35], [13, 54], [12, 54], [11, 54], [10, 55], [9, 56],
  // Nose base to upper lip
  [31, 48], [32, 50], [33, 51], [34, 52], [35, 54],
  // Lower lip to chin & jaw
  [58, 7], [58, 8], [57, 8], [56, 8], [56, 9],
  // Temples
  [0, 17], [16, 26],
];

const KEY_NODES = [
  0, 4, 8, 12, 16,
  17, 19, 21, 22, 24, 26,
  27, 30, 31, 33, 35,
  36, 39, 42, 45,
  48, 51, 54, 57,
];

const JAW_IDX = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const LEFT_BROW_IDX = [17, 18, 19, 20, 21];
const RIGHT_BROW_IDX = [22, 23, 24, 25, 26];
const NOSE_BRIDGE_IDX = [27, 28, 29, 30];
const NOSE_BASE_IDX = [31, 32, 33, 34, 35];
const LEFT_EYE_IDX = [36, 37, 38, 39, 40, 41];
const RIGHT_EYE_IDX = [42, 43, 44, 45, 46, 47];
const OUTER_LIP_IDX = [48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59];
const INNER_LIP_IDX = [60, 61, 62, 63, 64, 65, 66, 67];

export function lerpLandmarks(prev: FacePoint[], next: FacePoint[], alpha = 0.45): FacePoint[] {
  if (next.length < 68) return next;
  if (prev.length !== next.length) return next;
  return next.map((p, i) => ({
    x: prev[i].x + (p.x - prev[i].x) * alpha,
    y: prev[i].y + (p.y - prev[i].y) * alpha,
  }));
}

export function lerpBox(prev: FaceBox | null, next: FaceBox | null, alpha = 0.42): FaceBox | null {
  if (!next) return null;
  if (!prev) return next;
  return {
    x: prev.x + (next.x - prev.x) * alpha,
    y: prev.y + (next.y - prev.y) * alpha,
    width: prev.width + (next.width - prev.width) * alpha,
    height: prev.height + (next.height - prev.height) * alpha,
  };
}

function getColors(status: FaceMeshStatus): { primary: string; secondary: string; glow: string; nodeFill: string } {
  if (status === 'error') {
    return {
      primary: '#fb7185',
      secondary: 'rgba(251, 113, 133, 0.36)',
      glow: 'rgba(251, 113, 133, 0.85)',
      nodeFill: '#ffe4e6',
    };
  }
  if (status === 'success') {
    return {
      primary: '#34d399',
      secondary: 'rgba(52, 211, 153, 0.38)',
      glow: 'rgba(52, 211, 153, 0.9)',
      nodeFill: '#d1fae5',
    };
  }
  if (status === 'locked') {
    return {
      primary: '#22d3ee',
      secondary: 'rgba(52, 211, 153, 0.34)',
      glow: 'rgba(34, 211, 238, 0.9)',
      nodeFill: '#ecfeff',
    };
  }
  if (status === 'tracking') {
    return {
      primary: '#38bdf8',
      secondary: 'rgba(56, 189, 248, 0.30)',
      glow: 'rgba(56, 189, 248, 0.85)',
      nodeFill: '#e0f2fe',
    };
  }
  return {
    primary: '#7dd3fc',
    secondary: 'rgba(125, 211, 252, 0.25)',
    glow: 'rgba(56, 189, 248, 0.5)',
    nodeFill: '#e0f2fe',
  };
}

function traceSmoothCurve(
  ctx: CanvasRenderingContext2D,
  pts: FacePoint[],
  indices: number[],
  size: number,
  closed = false
) {
  if (indices.length < 2) return;
  const coords = indices.map((i) => ({ x: pts[i].x * size, y: pts[i].y * size }));
  ctx.beginPath();
  if (closed) {
    const startX = (coords[coords.length - 1].x + coords[0].x) / 2;
    const startY = (coords[coords.length - 1].y + coords[0].y) / 2;
    ctx.moveTo(startX, startY);
    for (let i = 0; i < coords.length; i++) {
      const next = coords[(i + 1) % coords.length];
      ctx.quadraticCurveTo(coords[i].x, coords[i].y, (coords[i].x + next.x) / 2, (coords[i].y + next.y) / 2);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(coords[0].x, coords[0].y);
    for (let i = 1; i < coords.length - 1; i++) {
      const midX = (coords[i].x + coords[i + 1].x) / 2;
      const midY = (coords[i].y + coords[i + 1].y) / 2;
      ctx.quadraticCurveTo(coords[i].x, coords[i].y, midX, midY);
    }
    const last = coords[coords.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
}

function centroid(pts: FacePoint[], indices: number[], size: number) {
  let sx = 0;
  let sy = 0;
  for (const i of indices) {
    sx += pts[i].x * size;
    sy += pts[i].y * size;
  }
  return { x: sx / indices.length, y: sy / indices.length };
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  color: string,
  lineWidth: number,
  alpha: number
) {
  const len = Math.max(12, Math.min(24, Math.min(bw, bh) * 0.2));
  const r = 6;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Top-left
  ctx.beginPath();
  ctx.moveTo(bx, by + len);
  ctx.lineTo(bx, by + r);
  ctx.quadraticCurveTo(bx, by, bx + r, by);
  ctx.lineTo(bx + len, by);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(bx + bw - len, by);
  ctx.lineTo(bx + bw - r, by);
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
  ctx.lineTo(bx + bw, by + len);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(bx, by + bh - len);
  ctx.lineTo(bx, by + bh - r);
  ctx.quadraticCurveTo(bx, by + bh, bx + r, by + bh);
  ctx.lineTo(bx + len, by + bh);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(bx + bw - len, by + bh);
  ctx.lineTo(bx + bw - r, by + bh);
  ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw, by + bh - r);
  ctx.lineTo(bx + bw, by + bh - len);
  ctx.stroke();
  ctx.restore();
}

/**
 * Silky 60 FPS high-DPI canvas overlay that glides 68 real anatomical landmarks
 * (jawline, eyebrows, nose bridge/nostrils, eyes + irises, outer/inner lips,
 * neural triangulation web, corner tracking brackets & live scan beam) straight
 * onto the user's real face with zero React re-render jitter.
 */
export const FaceMeshOverlay: React.FC<FaceMeshOverlayProps> = ({
  landmarksRef,
  boxRef,
  landmarks,
  box,
  status,
  size = 236,
  scanProgress = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const statusRef = useRef<FaceMeshStatus>(status);
  const progressRef = useRef<number>(scanProgress);
  const propLandmarksRef = useRef<FacePoint[] | undefined>(landmarks);
  const propBoxRef = useRef<FaceBox | null | undefined>(box);

  statusRef.current = status;
  progressRef.current = scanProgress;
  propLandmarksRef.current = landmarks;
  propBoxRef.current = box;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);

    let rafId = 0;
    let displayPts: FacePoint[] = [];
    let displayBox: FaceBox | null = null;
    let meshAlpha = 0;

    const render = (now: number) => {
      const targetPts = landmarksRef ? landmarksRef.current : propLandmarksRef.current || [];
      const targetBox = boxRef ? boxRef.current : propBoxRef.current || null;
      const curStatus = statusRef.current;
      const colors = getColors(curStatus);

      // Exponential smoothing at 60 FPS — lines glide onto face, eyebrows, nose, eyes & lips!
      if (targetPts.length >= 68) {
        if (displayPts.length !== 68) {
          displayPts = targetPts.map((p) => ({ x: p.x, y: p.y }));
        } else {
          for (let i = 0; i < 68; i++) {
            displayPts[i].x += (targetPts[i].x - displayPts[i].x) * 0.34;
            displayPts[i].y += (targetPts[i].y - displayPts[i].y) * 0.34;
          }
        }
        meshAlpha += (1 - meshAlpha) * 0.22;
      } else {
        meshAlpha += (0 - meshAlpha) * 0.14;
        if (meshAlpha < 0.02) displayPts = [];
      }

      if (targetBox) {
        if (!displayBox) {
          displayBox = { ...targetBox };
        } else {
          displayBox.x += (targetBox.x - displayBox.x) * 0.3;
          displayBox.y += (targetBox.y - displayBox.y) * 0.3;
          displayBox.width += (targetBox.width - displayBox.width) * 0.3;
          displayBox.height += (targetBox.height - displayBox.height) * 0.3;
        }
      } else if (meshAlpha < 0.05) {
        displayBox = null;
      }

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      // Dynamic bounding box around the real tracked face
      const pad = displayBox ? Math.max(8, displayBox.width * size * 0.09) : 0;
      const bx = displayBox ? Math.max(8, displayBox.x * size - pad) : size * 0.22;
      const by = displayBox ? Math.max(8, displayBox.y * size - pad * 1.15) : size * 0.16;
      const bw = displayBox
        ? Math.min(size - bx - 8, displayBox.width * size + pad * 2)
        : size * 0.56;
      const bh = displayBox
        ? Math.min(size - by - 8, displayBox.height * size + pad * 2.15)
        : size * 0.68;

      if (displayPts.length >= 68 && meshAlpha > 0.03) {
        ctx.save();
        ctx.globalAlpha = meshAlpha;

        // Subtle glowing corner brackets wrapping the live face
        ctx.shadowColor = colors.glow;
        ctx.shadowBlur = 10;
        drawCornerBrackets(ctx, bx, by, bw, bh, colors.primary, 2.6, 0.96);

        // Biometric neural triangulation web
        ctx.shadowBlur = 0;
        ctx.strokeStyle = colors.secondary;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        for (let i = 0; i < TRIANGULATION_PAIRS.length; i++) {
          const [a, b] = TRIANGULATION_PAIRS[i];
          ctx.moveTo(displayPts[a].x * size, displayPts[a].y * size);
          ctx.lineTo(displayPts[b].x * size, displayPts[b].y * size);
        }
        ctx.stroke();

        // Forehead subtle biometric arc computed from brow ridge so the full face mask looks modern
        const browMid = {
          x: ((displayPts[21].x + displayPts[22].x) / 2) * size,
          y: ((displayPts[21].y + displayPts[22].y) / 2) * size,
        };
        const chinPt = { x: displayPts[8].x * size, y: displayPts[8].y * size };
        const faceH = Math.hypot(chinPt.x - browMid.x, chinPt.y - browMid.y);
        const ux = (browMid.x - chinPt.x) / Math.max(1, faceH);
        const uy = (browMid.y - chinPt.y) / Math.max(1, faceH);
        const foreheadTop = {
          x: browMid.x + ux * faceH * 0.42,
          y: browMid.y + uy * faceH * 0.42,
        };
        ctx.strokeStyle = colors.secondary;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(displayPts[0].x * size, displayPts[0].y * size);
        ctx.quadraticCurveTo(foreheadTop.x, foreheadTop.y, displayPts[16].x * size, displayPts[16].y * size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(displayPts[19].x * size, displayPts[19].y * size);
        ctx.lineTo(foreheadTop.x, foreheadTop.y);
        ctx.lineTo(displayPts[24].x * size, displayPts[24].y * size);
        ctx.moveTo(displayPts[27].x * size, displayPts[27].y * size);
        ctx.lineTo(foreheadTop.x, foreheadTop.y);
        ctx.stroke();

        // Primary anatomical contours (jaw, eyebrows, nose, eyes, lips)
        ctx.shadowColor = colors.glow;
        ctx.shadowBlur = 7;
        ctx.strokeStyle = colors.primary;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Jawline
        ctx.lineWidth = 1.65;
        traceSmoothCurve(ctx, displayPts, JAW_IDX, size, false);

        // Eyebrows (bold & unmistakable)
        ctx.lineWidth = 2.05;
        traceSmoothCurve(ctx, displayPts, LEFT_BROW_IDX, size, false);
        traceSmoothCurve(ctx, displayPts, RIGHT_BROW_IDX, size, false);

        // Nose bridge & nostrils base
        ctx.lineWidth = 1.8;
        traceSmoothCurve(ctx, displayPts, NOSE_BRIDGE_IDX, size, false);
        traceSmoothCurve(ctx, displayPts, NOSE_BASE_IDX, size, false);

        // Eyes
        ctx.lineWidth = 1.65;
        traceSmoothCurve(ctx, displayPts, LEFT_EYE_IDX, size, true);
        traceSmoothCurve(ctx, displayPts, RIGHT_EYE_IDX, size, true);

        // Outer & Inner Lips
        ctx.lineWidth = 1.65;
        traceSmoothCurve(ctx, displayPts, OUTER_LIP_IDX, size, true);
        ctx.lineWidth = 1.05;
        ctx.globalAlpha = meshAlpha * 0.78;
        traceSmoothCurve(ctx, displayPts, INNER_LIP_IDX, size, true);
        ctx.globalAlpha = meshAlpha;

        // Iris precision target reticles
        const lEye = centroid(displayPts, LEFT_EYE_IDX, size);
        const rEye = centroid(displayPts, RIGHT_EYE_IDX, size);
        for (const eye of [lEye, rEye]) {
          ctx.beginPath();
          ctx.arc(eye.x, eye.y, 4.1, 0, Math.PI * 2);
          ctx.strokeStyle = colors.primary;
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(eye.x, eye.y, 1.5, 0, Math.PI * 2);
          ctx.fillStyle = colors.nodeFill;
          ctx.fill();
        }

        // Key glowing landmark nodes
        ctx.shadowBlur = 4;
        for (let i = 0; i < KEY_NODES.length; i++) {
          const idx = KEY_NODES[i];
          const px = displayPts[idx].x * size;
          const py = displayPts[idx].y * size;
          ctx.beginPath();
          ctx.arc(px, py, idx === 30 || idx === 8 ? 2.2 : 1.55, 0, Math.PI * 2);
          ctx.fillStyle = colors.nodeFill;
          ctx.fill();
          ctx.strokeStyle = colors.primary;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        // Live sweeping scan beam clipped directly across the tracked face box
        if (curStatus !== 'error' && curStatus !== 'success') {
          const sweep = (Math.sin(now * 0.0042) + 1) * 0.5;
          const scanY = by + 8 + sweep * Math.max(20, bh - 16);
          const grad = ctx.createLinearGradient(bx, scanY, bx + bw, scanY);
          grad.addColorStop(0, 'rgba(56,189,248,0)');
          grad.addColorStop(0.5, colors.primary);
          grad.addColorStop(1, 'rgba(56,189,248,0)');
          ctx.shadowBlur = 12;
          ctx.shadowColor = colors.glow;
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(bx + 6, scanY);
          ctx.lineTo(bx + bw - 6, scanY);
          ctx.stroke();
        }

        ctx.restore();
      } else {
        // Subtle animated searching guide while looking for a face
        const pulse = 0.48 + Math.sin(now * 0.0045) * 0.16;
        drawCornerBrackets(ctx, bx, by, bw, bh, colors.primary, 1.9, pulse);

        ctx.save();
        ctx.globalAlpha = pulse * 0.85;
        ctx.strokeStyle = colors.primary;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.ellipse(size / 2, size * 0.48, size * 0.24, size * 0.31, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Gentle sweeping horizontal laser so the user immediately knows live scanning is active
        const sweep = (Math.sin(now * 0.0032) + 1) * 0.5;
        const scanY = by + 16 + sweep * (bh - 32);
        const grad = ctx.createLinearGradient(bx + 10, scanY, bx + bw - 10, scanY);
        grad.addColorStop(0, 'rgba(125,211,252,0)');
        grad.addColorStop(0.5, 'rgba(125,211,252,0.85)');
        grad.addColorStop(1, 'rgba(125,211,252,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(bx + 10, scanY);
        ctx.lineTo(bx + bw - 10, scanY);
        ctx.stroke();

        // Subtle animated guide eyebrows / nose / smile silhouette
        const bob = Math.sin(now * 0.0035) * 1.5;
        ctx.globalAlpha = pulse * 0.5;
        ctx.lineWidth = 1.15;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(size * 0.37, size * 0.41 + bob);
        ctx.quadraticCurveTo(size * 0.41, size * 0.385 + bob, size * 0.45, size * 0.41 + bob);
        ctx.moveTo(size * 0.55, size * 0.41 + bob);
        ctx.quadraticCurveTo(size * 0.59, size * 0.385 + bob, size * 0.63, size * 0.41 + bob);
        ctx.moveTo(size * 0.5, size * 0.43 + bob);
        ctx.lineTo(size * 0.485, size * 0.52 + bob);
        ctx.lineTo(size * 0.515, size * 0.53 + bob);
        ctx.moveTo(size * 0.43, size * 0.6 + bob);
        ctx.quadraticCurveTo(size * 0.5, size * 0.64 + bob, size * 0.57, size * 0.6 + bob);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [landmarksRef, boxRef, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      className="absolute inset-0 z-10 w-full h-full pointer-events-none"
    />
  );
};
