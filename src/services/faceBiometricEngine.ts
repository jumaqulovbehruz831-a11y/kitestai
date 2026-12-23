import * as faceapi from '@vladmandic/face-api';

export interface BiometricFaceFrameResult {
  faceDetected: boolean;
  descriptor: number[];
  descriptorVersion: 2;
  score: number;
  landmarks: Array<{ x: number; y: number }>;
  box: { x: number; y: number; width: number; height: number } | null;
  dataUrl: string;
  lightQuality: number;
  message: string;
}

export interface BiometricTrackingResult {
  faceDetected: boolean;
  score: number;
  landmarks: Array<{ x: number; y: number }>;
  box: { x: number; y: number; width: number; height: number } | null;
  tooFar: boolean;
  lightQuality: number;
  message: string;
}

const MODELS_URL = '/models';
let loadPromise: Promise<boolean> | null = null;
let modelsLoaded = false;
let backendReady = false;

export function areFaceModelsLoaded(): boolean {
  return modelsLoaded;
}

/**
 * Ensures TensorFlow.js has a working execution backend (WebGL preferred, CPU fallback).
 * Prevents silent hangs inside sandboxed preview iframes or devices without WebGL.
 */
async function ensureTfBackend(): Promise<void> {
  if (backendReady) return;
  try {
    const tf = (faceapi as any).tf;
    if (tf) {
      if (typeof tf.setBackend === 'function') {
        try {
          await tf.setBackend('webgl');
        } catch {
          await tf.setBackend('cpu');
        }
      }
      if (typeof tf.ready === 'function') {
        await tf.ready();
      }
    }
    backendReady = true;
  } catch (err) {
    console.warn('[FaceBiometricEngine] TF backend fallback warning:', err);
    backendReady = true;
  }
}

/**
 * Loads real neural-network face detection (TinyFaceDetector),
 * 68-point facial landmark alignment, and 128-D ResNet face recognition models
 * directly from local /models (zero external CDN dependency).
 */
export async function loadFaceBiometricModels(): Promise<boolean> {
  if (modelsLoaded) return true;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      await ensureTfBackend();
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_URL),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODELS_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_URL),
      ]);
      modelsLoaded = true;
      return true;
    } catch (err) {
      console.error('[FaceBiometricEngine] Failed to load neural face models:', err);
      loadPromise = null;
      return false;
    }
  })();

  return loadPromise;
}

function measureLightQuality(canvas: HTMLCanvasElement): { meanLum: number; lightQuality: number } {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { meanLum: 120, lightQuality: 80 };
  const W = canvas.width;
  const H = canvas.height;
  const img = ctx.getImageData(
    Math.floor(W * 0.2),
    Math.floor(H * 0.2),
    Math.max(1, Math.floor(W * 0.6)),
    Math.max(1, Math.floor(H * 0.6))
  ).data;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < img.length; i += 16) {
    sum += 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
    count++;
  }
  const meanLum = count > 0 ? sum / count : 120;
  const dist = Math.abs(meanLum - 128) / 128;
  const lightQuality = Math.round(Math.max(0, Math.min(100, (1 - dist * 0.85) * 100)));
  return { meanLum, lightQuality };
}

/**
 * Draws a mirrored 1:1 center crop of the live camera feed onto the canvas so
 * normalized (0..1) landmarks match `<video className="object-cover scale-x-[-1]">` pixel-for-pixel.
 */
function drawMirroredSquareCrop(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement
): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const W = canvas.width;
  const H = canvas.height;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const cropSize = Math.min(vw, vh);
  const sx = Math.floor((vw - cropSize) / 2);
  const sy = Math.floor((vh - cropSize) / 2);

  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, W, H);
  ctx.restore();
  return ctx;
}

/**
 * Fast real-time face & 68-point landmark tracker (NO ResNet embedding cost).
 * Uses inputSize: 224 and scoreThreshold: 0.30 so tracking locks onto the user's real face,
 * eyebrows, nose, eyes, and lips reliably even in moderate indoor lighting.
 */
export async function trackFaceLandmarksFast(
  video: HTMLVideoElement | null,
  canvas: HTMLCanvasElement
): Promise<BiometricTrackingResult> {
  const empty = (message: string, lightQuality = 0): BiometricTrackingResult => ({
    faceDetected: false,
    score: 0,
    landmarks: [],
    box: null,
    tooFar: false,
    lightQuality,
    message,
  });

  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight || !modelsLoaded) {
    return empty('Kamera tayyorlanmoqda...');
  }

  const ctx = drawMirroredSquareCrop(video, canvas);
  if (!ctx) return empty('Kamera tayyor emas');

  const W = canvas.width;
  const H = canvas.height;
  const { meanLum, lightQuality } = measureLightQuality(canvas);
  if (meanLum < 10) return empty('Yoruqlik juda kam — çiroq yoki ekranni yoqing', lightQuality);
  if (meanLum > 250) return empty('Yoruqlik juda baland — biroz çetga öting', lightQuality);

  try {
    const detection = await faceapi
      .detectSingleFace(
        canvas,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 224,
          scoreThreshold: 0.3,
        })
      )
      .withFaceLandmarks(true);

    if (!detection) {
      return empty('Yuzingizni doira markaziga tuting', lightQuality);
    }

    const score = Number(detection.detection.score || 0);
    const rawBox = detection.detection.box;
    const box = {
      x: rawBox.x / W,
      y: rawBox.y / H,
      width: rawBox.width / W,
      height: rawBox.height / H,
    };
    const landmarks = detection.landmarks.positions.map((p) => ({
      x: p.x / W,
      y: p.y / H,
    }));
    const tooFar = box.width * box.height < 0.032;

    return {
      faceDetected: !tooFar,
      score,
      landmarks,
      box,
      tooFar,
      lightQuality,
      message: tooFar
        ? 'Kameraga biroz yaqinroq keling'
        : `Yuz aniqlandi (${Math.round(score * 100)}%) · Barqaror turing`,
    };
  } catch (err) {
    console.warn('[FaceBiometricEngine] tracking error:', err);
    return empty('Yuz qidirilmoqda...', lightQuality);
  }
}

/**
 * Captures a 1:1 mirrored square crop from the live camera feed, detects a real human face,
 * extracts 68 real facial landmarks, and computes the real 128-D ResNet biometric embedding.
 */
export async function detectAndEmbedFace(
  video: HTMLVideoElement | null,
  canvas: HTMLCanvasElement
): Promise<BiometricFaceFrameResult> {
  const empty = (message: string, lightQuality = 0): BiometricFaceFrameResult => ({
    faceDetected: false,
    descriptor: [],
    descriptorVersion: 2,
    score: 0,
    landmarks: [],
    box: null,
    dataUrl: '',
    lightQuality,
    message,
  });

  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return empty('Kamera tasviri kutilmoqda...');
  }

  const ready = await loadFaceBiometricModels();
  if (!ready) {
    return empty('Biometrik neyrotarmoq yuklanmadi. Sahifani yangilang.');
  }

  const ctx = drawMirroredSquareCrop(video, canvas);
  if (!ctx) return empty('Kamera tayyor emas');

  const W = canvas.width;
  const H = canvas.height;
  const { meanLum, lightQuality } = measureLightQuality(canvas);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);

  if (meanLum < 10) {
    return empty('Yoruqlik juda kam — çiroq yoki ekranni yoqing', lightQuality);
  }
  if (meanLum > 250) {
    return empty('Yoruqlik juda baland — biroz çetga öting', lightQuality);
  }

  try {
    const detection = await faceapi
      .detectSingleFace(
        canvas,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 224,
          scoreThreshold: 0.36,
        })
      )
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!detection) {
      return {
        faceDetected: false,
        descriptor: [],
        descriptorVersion: 2,
        score: 0,
        landmarks: [],
        box: null,
        dataUrl,
        lightQuality,
        message: 'Yuzingizni doira markaziga töğri tuting',
      };
    }

    const score = Number(detection.detection.score || 0);
    const rawBox = detection.detection.box;
    const box = {
      x: rawBox.x / W,
      y: rawBox.y / H,
      width: rawBox.width / W,
      height: rawBox.height / H,
    };

    const landmarks = detection.landmarks.positions.map((p) => ({
      x: p.x / W,
      y: p.y / H,
    }));

    const faceAreaRatio = box.width * box.height;
    if (faceAreaRatio < 0.036) {
      return {
        faceDetected: false,
        descriptor: [],
        descriptorVersion: 2,
        score,
        landmarks,
        box,
        dataUrl,
        lightQuality,
        message: 'Kameraga biroz yaqinroq keling',
      };
    }

    const rawDesc = Array.from(detection.descriptor).map((v) => Number(v.toFixed(6)));

    return {
      faceDetected: true,
      descriptor: rawDesc,
      descriptorVersion: 2,
      score,
      landmarks,
      box,
      dataUrl,
      lightQuality,
      message: `Haqiqiy yuz aniqlandi (${Math.round(score * 100)}%) · Barqaror turing`,
    };
  } catch (err) {
    console.warn('[FaceBiometricEngine] detection error:', err);
    return empty('Yuzni aniqlashda xatolik — qayta urinib köring', lightQuality);
  }
}

/**
 * Averages multiple real 128-D neural face embeddings across frames
 * so the enrolled/verified biometric signature is ultra-stable across angles & light.
 */
export function averageNeuralDescriptors(frames: number[][], fallback: number[]): number[] {
  const valid = frames.filter((f) => Array.isArray(f) && f.length === 128);
  if (valid.length === 0) return fallback;
  const out = new Array(128).fill(0);
  for (const fr of valid) {
    for (let i = 0; i < 128; i++) out[i] += Number(fr[i]) || 0;
  }
  return out.map((v) => Number((v / valid.length).toFixed(6)));
}
