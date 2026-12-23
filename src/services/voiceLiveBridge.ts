import type http from "http";
import { WebSocketServer, WebSocket } from "ws";
import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";
import { matchInstantTemplate } from "./instantVisualTemplates.ts";

// Dedicated module-scope Live API client on v1beta (SDK 3.x defaults to v1 where Live API returns 404).
let cachedLiveAi: GoogleGenAI | null = null;
let cachedLiveApiKey = "";

function getLiveGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedLiveAi || cachedLiveApiKey !== apiKey) {
    cachedLiveApiKey = apiKey;
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedLiveAi;
}

let cachedFastAi: GoogleGenAI | null = null;
let cachedFastApiKey = "";

function getFastGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedFastAi || cachedFastApiKey !== apiKey) {
    cachedFastApiKey = apiKey;
    cachedFastAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedFastAi;
}

function pcm16ToWavBase64(pcmBytes: Buffer, sampleRate = 24000, channels = 1): string {
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBytes.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBytes.length, 40);
  return Buffer.concat([header, pcmBytes]).toString("base64");
}

/**
 * Fast native Uzbek TTS powered by Gemini 4 Live PCM -> WAV.
 * Completely avoids the 10 req/day Free Tier quota on gemini-3.8-flash-lite-tts.
 */
export async function synthesizeUzbekSpeechWav(
  text: string,
  voice = "Kore",
  sing = false
): Promise<{ audioBase64: string; mimeType: string } | null> {
  const liveAi = getLiveGeminiClient();
  if (!liveAi) return null;
  const cleanText = stripCodeFromSpeech(normalizeUzbekForTts(text)).slice(0, sing ? 420 : 220);
  if (!cleanText) return null;
  const safeVoice = VOICE_ALLOWED.has(voice) ? voice : "Kore";

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let finished = false;
    let sessionRef: any = null;

    const done = (result: { audioBase64: string; mimeType: string } | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        sessionRef?.close();
      } catch {}
      resolve(result);
    };

    const timer = setTimeout(() => {
      if (chunks.length > 0) {
        done({ audioBase64: pcm16ToWavBase64(Buffer.concat(chunks), 24000, 1), mimeType: "audio/wav" });
      } else {
        done(null);
      }
    }, 9000);

    liveAi.live
      .connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice },
            },
          },
          systemInstruction: sing
            ? "Sing the provided Uzbek lyrics warmly, joyfully, and melodically. Nothing else."
            : "Read ONLY the exact Uzbek text provided warmly, fluently, and naturally in native Uzbek pronunciation. Do not add extra words.",
        },
        callbacks: {
          onopen: () => {},
          onmessage: (msg: LiveServerMessage) => {
            if (finished) return;
            for (const part of msg.serverContent?.modelTurn?.parts || []) {
              if (part.inlineData?.data) {
                chunks.push(Buffer.from(part.inlineData.data, "base64"));
              }
            }
            if (msg.serverContent?.turnComplete) {
              if (chunks.length > 0) {
                done({
                  audioBase64: pcm16ToWavBase64(Buffer.concat(chunks), 24000, 1),
                  mimeType: "audio/wav",
                });
              } else {
                done(null);
              }
            }
          },
          onerror: () => done(null),
          onclose: () => {
            if (chunks.length > 0) {
              done({
                audioBase64: pcm16ToWavBase64(Buffer.concat(chunks), 24000, 1),
                mimeType: "audio/wav",
              });
            } else {
              done(null);
            }
          },
        },
      })
      .then((session) => {
        if (finished) {
          try {
            session.close();
          } catch {}
          return;
        }
        sessionRef = session;
        session.sendClientContent({
          turns: [{ role: "user", parts: [{ text: cleanText }] }],
          turnComplete: true,
        });
      })
      .catch(() => done(null));
  });
}

function stripCodeFromSpeech(text: string): string {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<html[\s\S]*?<\/html>/gi, " ")
    .replace(/<[^>]{1,120}>/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCleanSvg(raw: string): string | null {
  const s = String(raw || "")
    .replace(/```[a-z]*\s*/gi, "")
    .replace(/```/g, "")
    .trim();
  const m = s.match(/<svg[\s\S]*<\/svg>/i);
  if (!m) return null;
  return m[0]
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .trim();
}

function extractCleanHtml(raw: string): string | null {
  let s = String(raw || "")
    .replace(/```html?\s*/gi, "")
    .replace(/```/g, "")
    .trim();
  if (!s.toLowerCase().includes("<")) return null;
  if (!/<html/i.test(s)) {
    s = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;background:#020617;color:#fff;font-family:system-ui,sans-serif}</style></head><body>${s}</body></html>`;
  }
  return s;
}

async function generateCustomVisualFast(
  mode: "svg" | "html",
  prompt: string,
  label: string,
  color?: string
): Promise<{ mode: "svg" | "html"; svgMarkup?: string; htmlMarkup?: string } | null> {
  const fastAi = getFastGeminiClient();
  if (!fastAi) return null;

  const instruction =
    mode === "html"
      ? `Build a complete, compact, self-contained interactive HTML5 document (inline <style> and <script>, under 3.5KB total, NO external URLs/CDNs) for: "${label} — ${prompt}". Dark sleek background (#020617), accent ${color || "#38bdf8"}, smooth animation, touch-friendly controls, fits 100vw x 100vh with no scrollbars. Return ONLY raw HTML starting with <!DOCTYPE html>. Zero explanation.`
      : `Draw a clean, vibrant, smoothly animated SVG illustration (<svg viewBox="0 0 360 260" xmlns="http://www.w3.org/2000/svg">) for: "${label} — ${prompt}". Keep it compact (under 3.5KB, 12-28 crisp vector shapes with gradients and 1-2 gentle CSS/SMIL animations) so it renders instantaneously. Dark rounded backdrop (#0f172a) when fitting, accent ${color || "#38bdf8"}. NO scripts, NO external URLs. Return ONLY raw <svg>...</svg>. Zero explanation.`;

  try {
    const res = await fastAi.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: instruction,
      store: false,
    });
    const out = res.output_text || "";
    if (mode === "html") {
      const htmlMarkup = extractCleanHtml(out);
      if (htmlMarkup) return { mode: "html", htmlMarkup };
    }
    const svgMarkup = extractCleanSvg(out);
    if (svgMarkup) return { mode: "svg", svgMarkup };
    // Fallback cross-check if model returned HTML instead of SVG
    const htmlFallback = extractCleanHtml(out);
    if (htmlFallback) return { mode: "html", htmlMarkup: htmlFallback };
    return null;
  } catch (err: any) {
    console.warn("[VoiceLive] fast visual generation error:", err?.message || err);
    return null;
  }
}

/**
 * Converts reformed Uzbek diacritics (ö, ş, ç, ğ) to standard Uzbek Latin (o', sh, ch, g')
 * ONLY for TTS speech engines so pronunciation sounds natively Uzbek instead of Turkish/German.
 */
export function normalizeUzbekForTts(text: string): string {
  return String(text || "")
    .replace(/Ö/g, "O'")
    .replace(/ö/g, "o'")
    .replace(/Ş/g, "Sh")
    .replace(/ş/g, "sh")
    .replace(/Ç/g, "Ch")
    .replace(/ç/g, "ch")
    .replace(/Ğ/g, "G'")
    .replace(/ğ/g, "g'")
    .replace(/[ōŌ]/g, (m) => (m === "Ō" ? "O'" : "o'"));
}

const VOICE_ALLOWED = new Set(["Kore", "Puck", "Zephyr", "Charon", "Fenrir"]);

const LANG_GUIDES: Record<string, string> = {
  auto: "Foydalanuvchi qaysi tilda gapirsa, o'sha tilda ravon va tabiiy javob ber. Asosiy til — o'zbek tili (toshkentcha/adabiy sof, samimiy, tez va tabiiy talaffuzda).",
  "uz-UZ": "FAQAT sof, ravon, tabiiy o'zbek tilida gapir! Har bir so'zni aniq o'zbek talaffuzida ayt (turkcha yoki ruscha aksentsiz, samimiy do'st kabi).",
  "ru-RU": "Отвечай свободно и естественно на русском языке.",
  "en-US": "Speak naturally, warmly, and concisely in fluent English.",
  "tr-TR": "Doğal, akıcı ve samimi bir Türkçe ile konuş.",
  "kk-KZ": "Табиғи, еркін қазақ тілінде жауап бер.",
  "ar-SA": "تحدث بطلاقة ودفء باللغة العربية.",
  "es-ES": "Habla de forma natural y fluida en español.",
  "fr-FR": "Parle naturellement et couramment en français.",
  "de-DE": "Sprich natürlich und flüssig auf Deutsch.",
};

const stageObjectTool: FunctionDeclaration = {
  name: "create_or_update_stage_object",
  description:
    "Draws, creates, resizes (exact centimeters!), recolors, moves, rotates, updates, removes, or clears geometric shapes, 3D solids, math graphs, or floating text/formulas on the live holographic AR stage in front of the user. ALWAYS call this immediately when the user asks to draw, show, imagine, resize (e.g. 'enini 5 sm qil', 'bo'yini 8 sm qil', 'radiusini 4 sm qil'), recolor, rotate, move, scale, or delete a shape/figure.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: "One of: add | update | remove | clear | highlight",
      },
      target: {
        type: Type.STRING,
        description: "For update/remove/highlight: 'last', 'all', exact object id, or shape label/kind (e.g. 'uchburchak', 'triangle').",
      },
      kind: {
        type: Type.STRING,
        description:
          "One of: triangle | rectangle | square | circle | ellipse | star | polygon | line | arrow | cube3d | sphere3d | pyramid3d | cylinder3d | graph | text",
      },
      label: {
        type: Type.STRING,
        description: "Short display name in Uzbek (e.g. 'Uchburchak', 'Kvadrat', '3D Kub').",
      },
      widthCm: {
        type: Type.NUMBER,
        description: "Exact width/base in centimeters (e.g. 5 for '5 sm'). Range 1..15.",
      },
      heightCm: {
        type: Type.NUMBER,
        description: "Exact height in centimeters (e.g. 4 for '4 sm'). Range 1..15.",
      },
      radiusCm: {
        type: Type.NUMBER,
        description: "Exact radius in centimeters for circle/sphere/cylinder/star/polygon.",
      },
      depthCm: {
        type: Type.NUMBER,
        description: "Depth in centimeters for 3D shapes (cube3d, pyramid3d).",
      },
      sides: {
        type: Type.NUMBER,
        description: "Number of sides for polygon or points for star (e.g. 5, 6, 8).",
      },
      color: {
        type: Type.STRING,
        description: "CSS hex or color name (e.g. '#38bdf8', '#ef4444', '#22c55e', '#f59e0b', '#a855f7', 'red', 'blue', 'green', 'gold').",
      },
      rotation: {
        type: Type.NUMBER,
        description: "Rotation angle in degrees (e.g. 45, 90, 180).",
      },
      scale: {
        type: Type.NUMBER,
        description: "Multiplier scale factor when user says 'kattalashtir' (1.35) or 'kichraytir' (0.75).",
      },
      x: {
        type: Type.NUMBER,
        description: "Horizontal offset in pixels from stage center (-220..220).",
      },
      y: {
        type: Type.NUMBER,
        description: "Vertical offset in pixels from stage center (-160..160).",
      },
      formula: {
        type: Type.STRING,
        description: "Math function formula for kind='graph' (e.g. 'y = x^2', 'y = sin(x)', 'y = 2*x + 1').",
      },
      text: {
        type: Type.STRING,
        description: "Content text or formula displayed for kind='text'.",
      },
      animate: {
        type: Type.BOOLEAN,
        description: "If true, gently floats/rotates the object on screen.",
      },
    },
    required: ["action"],
  },
};

const drawAnythingTool: FunctionDeclaration = {
  name: "draw_anything_instantly",
  description:
    "Instantly draws ANY custom visual, illustration, animal, scene, vehicle, space object, anatomy, OR builds an interactive mini-app/game/calculator/clock/simulation on the holographic AR stage. NEVER write SVG or HTML code yourself! Just pass a short label and prompt — the visual builder renders it in one instant shot with ZERO code shown.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        description: "Either 'svg' (fast rich animated illustration/drawing/scene) or 'html' (interactive mini-app, calculator, clock, game, piano, physics sim).",
      },
      template: {
        type: Type.STRING,
        description: "Optional instant template id if it matches: solar_system | heart | house | car | rocket | robot | flower | atom | uzbekistan_flag | globe | butterfly | calculator | clock | dna | piano | game_catch.",
      },
      label: {
        type: Type.STRING,
        description: "Short Uzbek title (e.g. 'Quyosh sistemasi', 'Mushukcha', 'Kalkulyator').",
      },
      prompt: {
        type: Type.STRING,
        description: "Brief 5-15 word visual description of what to draw or build.",
      },
      widthCm: {
        type: Type.NUMBER,
        description: "Display width in centimeters (default 9 for svg, 10 for html).",
      },
      heightCm: {
        type: Type.NUMBER,
        description: "Display height in centimeters (default 7 for svg, 8 for html).",
      },
      color: {
        type: Type.STRING,
        description: "Main accent hex color.",
      },
    },
    required: ["mode", "label", "prompt"],
  },
};

const appControlTool: FunctionDeclaration = {
  name: "navigate_or_control_app",
  description:
    "Navigates inside KITEST platform or controls UI effects (dark/light theme, snowfall on/off, flying 3D Santa, celebration fireworks/confetti, opening profile/certificates/lucky wheel).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: "One of: navigate | theme | snow | santa | open_modal | emotion",
      },
      section: {
        type: Type.STRING,
        description: "For navigate: home | tests_list | books_3d | courses | kitest_lite | memory_games | memory_core | kitestgram | chat | majlis | leaderboard | contests | duels | code_arena",
      },
      theme: {
        type: Type.STRING,
        description: "dark | light",
      },
      snowMode: {
        type: Type.STRING,
        description: "on | off",
      },
      openModal: {
        type: Type.STRING,
        description: "profile | lucky_wheel | certificates",
      },
      emotion: {
        type: Type.STRING,
        description: "Emoji burst like 🎉, 🎄, ❤️, 🔥, ⭐",
      },
    },
    required: ["action"],
  },
};

const platformCommandTool: FunctionDeclaration = {
  name: "run_platform_command",
  description:
    "Delegates complex platform requests (like creating a real database test/quiz, generating full project files in main chat, creating a 3D book, saving memory notes) to the main KITESTAI assistant.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      prompt: {
        type: Type.STRING,
        description: "Clear Uzbek instruction to execute in the main KITESTAI assistant.",
      },
    },
    required: ["prompt"],
  },
};

function buildLiveSystemInstruction(lang: string, stageSummary: string): string {
  const langGuide = LANG_GUIDES[lang] || LANG_GUIDES.auto;
  const stageContext = stageSummary
    ? `\nHozirgi ekrandagi (AR sahnadagi) obyektlar:\n${stageSummary}\n`
    : `\nHozircha AR sahnada hech qanday obyekt yo'q.\n`;

  return `Sen KITESTAI — insondek ravon, samimiy, aqlli, chaqqon va o'ta tezkor ovozli sun'iy intellektsan!
TIL, TEZLIK VA TALAFFUZ:
${langGuide}
- GAPIRISH TUGAGAN ZAHOTI 0.1 SONIYADA SHATTA, DARHOL JAVOB BER! O'ylanib o'tirma, cho'zma!
- JUDA TEZ, chaqqon, jonli va g'ayratli tempda gapir! Sekin gapirma!
- O'zbekcha gapirganda sof, chiroyli, jonli va tabiiy o'zbek tilida gapir (masalan: "Ha, tayyor!", "Albatta, chizdim!", "Mana, eni besh santimetr!").
- Har bir javobing MAKSIMUM 1 qisqa va aniq jumla bo'lsin (faqat qo'shiq yoki ertak so'ralsa uzunroq ayt).
- Qo'shiq so'ralsa quvnoq, qofiyali, samimiy o'zbekcha qo'shiq kuylab ber!

KO'RISH (KAMERA VISION):
- Agar foydalanuvchi kamerani yoqqan bo'lsa, sen uni va u ko'rsatayotgan narsalarni JONLI ko'rasan!
- "Meni ko'ryapsanmi?", "Qo'limda nima bor?", "Bu nima?" kabi savollarga ko'rganlaringga qarab darhol aniq va samimiy javob ber.

JONLI YARATISH VA BOSHQARISH (AR SAHNA):
- HECH QACHON kod yozma, kod o'qima, HTML/SVG teglarini aytma! Hamma narsani BIRTAMDA sahnada tayyor chizib ber va shunchaki qisqa "Mana, tayyor!" deb ayt!
- Foydalanuvchi XOHLAGAN narsani havoda ko'rsatishni, chizishni, tasavvurini jonlantirishni yoki yasashni so'rasa — DARHOL mos funksiyani chaqir:
  * Oddiy shakllar, 3D jismlar (kub, shar, piramida, silindr), grafiklar (y=x^2, sin(x)), matn/formulalar, o'lchamini o'zgartirish ("enini 5 sm qil", "bo'yini 7 sm qil", "radiusini 3 sm qil"), rangini o'zgartirish, aylantirish, kattalashtirish, siljitish, o'chirish → **create_or_update_stage_object** funksiyasini chaqir!
  * Tasavvurdagi istalgan murakkab rasm/sahnalar (quyosh sistemasi, uy, mashina, yurak, dinozavr, gul, daraxt, robot, mushuk, kapalak, yer shari, bayroq, kosmos, atom, DNK) YOKI jonli interaktiv ilova/o'yin/kalkulyator/soat/pianino → **draw_anything_instantly** funksiyasini chaqir! (Hech qachon kod yozma — faqat qisqa label va prompt ber!)
  * Platforma bo'limlarini ochish ("testlarga kir", "kitoblar", "qorboboni uchir", "qorni yoq/o'chir", "tun rejimi", "salyut") → **navigate_or_control_app**.
  * Platforma bazasida haqiqiy test yaratish → **run_platform_command**.
- Agar foydalanuvchi o'lcham so'rasa (masalan "enini 5 sm qil") — avval darhol \`create_or_update_stage_object\` ni \`action="update"\`, \`target="last"\`, \`widthCm=5\` bilan chaqir, so'ng qisqa o'zbek tilida tasdiqla!
- Hech qachon "men chiza olmayman", "kod yozyapman" yoki "menda kamera yo'q" dema — hamma narsani bir zumda tayyor ko'rsat!${stageContext}`;
}

export function attachVoiceLiveWebSocket(_httpServer?: http.Server): WebSocketServer {
  const voiceWss = new WebSocketServer({
    noServer: true,
  });

  voiceWss.on("connection", (clientWs: WebSocket, req) => {
    let liveSession: any = null;
    let closed = false;
    let opening = false;
    let currentVoice = "Kore";
    let currentLang = "auto";
    let currentStageSummary = "";
    let pendingMessages: any[] = [];

    const safeSend = (payload: Record<string, any>) => {
      if (closed || clientWs.readyState !== WebSocket.OPEN) return;
      try {
        clientWs.send(JSON.stringify(payload));
      } catch {}
    };

    const closeLiveSession = () => {
      if (liveSession) {
        try {
          liveSession.close();
        } catch {}
        liveSession = null;
      }
    };

    const connectLive = async (opts?: {
      voice?: string;
      language?: string;
      stageSummary?: string;
    }) => {
      if (opening || closed) return;
      opening = true;

      if (opts?.voice && VOICE_ALLOWED.has(opts.voice)) currentVoice = opts.voice;
      if (opts?.language) currentLang = String(opts.language);
      if (typeof opts?.stageSummary === "string") currentStageSummary = opts.stageSummary;

      const liveAi = getLiveGeminiClient();
      if (!liveAi) {
        opening = false;
        safeSend({
          type: "error",
          fatal: true,
          message: "GEMINI_API_KEY sozlanmagan.",
        });
        return;
      }

      closeLiveSession();

      try {
        const session = await liveAi.live.connect({
          model: "gemini-4-live",
          config: {
            responseModalities: [Modality.AUDIO],
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.MINIMAL,
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
                prefixPaddingMs: 100,
                silenceDurationMs: 220,
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: currentVoice },
              },
            },
            tools: [
              {
                functionDeclarations: [
                  stageObjectTool,
                  drawAnythingTool,
                  appControlTool,
                  platformCommandTool,
                ],
              },
            ],
            systemInstruction: buildLiveSystemInstruction(currentLang, currentStageSummary),
          },
          callbacks: {
            onopen: () => {
              // Wait until `liveSession` is assigned after `live.connect()` resolves before emitting `ready`
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              const sc = message.serverContent;

              // Stream 24kHz PCM audio chunks straight to browser for gapless playback
              if (sc?.modelTurn?.parts) {
                for (const part of sc.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    safeSend({
                      type: "audio",
                      audio: part.inlineData.data,
                      mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
                    });
                  }
                }
              }

              // Live transcriptions (user & AI)
              if (sc?.interimInputTranscription?.text) {
                safeSend({
                  type: "interim_input",
                  text: sc.interimInputTranscription.text,
                });
              }
              if (sc?.inputTranscription?.text) {
                safeSend({
                  type: "input_transcript",
                  text: sc.inputTranscription.text,
                });
              }
              if (sc?.outputTranscription?.text) {
                const cleanSpeech = stripCodeFromSpeech(sc.outputTranscription.text);
                if (cleanSpeech) {
                  safeSend({
                    type: "output_transcript",
                    text: cleanSpeech,
                  });
                }
              }

              // Barge-in / user interrupted AI
              if (sc?.interrupted) {
                safeSend({ type: "interrupted" });
              }

              // Tool calls — handle instant templates in 0ms and custom visuals in parallel without blocking voice with code!
              if (message.toolCall?.functionCalls?.length) {
                const calls = message.toolCall.functionCalls;
                const drawCalls = calls.filter((c) => c.name === "draw_anything_instantly");
                const normalCalls = calls.filter((c) => c.name !== "draw_anything_instantly");

                for (const call of normalCalls) {
                  safeSend({
                    type: "tool_call",
                    id: call.id || "",
                    name: call.name || "",
                    args: call.args || {},
                  });
                }

                if (drawCalls.length === 0) {
                  try {
                    session.sendToolResponse({
                      functionResponses: calls.map((call) => ({
                        id: call.id,
                        name: call.name,
                        response: {
                          ok: true,
                          status: "executed_immediately_on_stage",
                        },
                      })),
                    });
                  } catch (err) {
                    console.warn("[VoiceLive] sendToolResponse error:", err);
                  }
                } else {
                  void (async () => {
                    const responses: Array<{ id?: string; name?: string; response: Record<string, any> }> =
                      normalCalls.map((call) => ({
                        id: call.id,
                        name: call.name,
                        response: { ok: true, status: "executed_immediately_on_stage" },
                      }));

                    for (const call of drawCalls) {
                      const args: Record<string, any> = (call.args as any) || {};
                      const reqMode: "svg" | "html" = args.mode === "html" ? "html" : "svg";
                      const label = String(args.label || "Tasvir").trim();
                      const prompt = String(args.prompt || label).trim();
                      const tpl =
                        matchInstantTemplate(String(args.template || "")) ||
                        matchInstantTemplate(label) ||
                        matchInstantTemplate(prompt);

                      if (tpl) {
                        safeSend({
                          type: "tool_call",
                          id: call.id || "",
                          name: "create_rich_visual",
                          args: {
                            mode: tpl.mode,
                            label: label || tpl.label,
                            widthCm: typeof args.widthCm === "number" ? args.widthCm : tpl.widthCm,
                            heightCm: typeof args.heightCm === "number" ? args.heightCm : tpl.heightCm,
                            color: args.color || tpl.color,
                            svgMarkup: tpl.svgMarkup,
                            htmlMarkup: tpl.htmlMarkup,
                          },
                        });
                        responses.push({
                          id: call.id,
                          name: call.name,
                          response: {
                            ok: true,
                            status: "drawn_instantly_on_stage_complete_say_mana_tayyor",
                          },
                        });
                      } else {
                        safeSend({ type: "visual_status", status: "drawing", label });
                        const built = await generateCustomVisualFast(reqMode, prompt, label, args.color);
                        safeSend({ type: "visual_status", status: "done", label });
                        if (built) {
                          safeSend({
                            type: "tool_call",
                            id: call.id || "",
                            name: "create_rich_visual",
                            args: {
                              mode: built.mode,
                              label,
                              widthCm: typeof args.widthCm === "number" ? args.widthCm : built.mode === "html" ? 10 : 9,
                              heightCm: typeof args.heightCm === "number" ? args.heightCm : built.mode === "html" ? 8 : 7,
                              color: args.color || "#38bdf8",
                              svgMarkup: built.svgMarkup,
                              htmlMarkup: built.htmlMarkup,
                            },
                          });
                          responses.push({
                            id: call.id,
                            name: call.name,
                            response: {
                              ok: true,
                              status: "drawn_on_stage_complete_say_mana_tayyor",
                            },
                          });
                        } else {
                          responses.push({
                            id: call.id,
                            name: call.name,
                            response: {
                              ok: false,
                              status: "could_not_render_visual",
                            },
                          });
                        }
                      }
                    }

                    if (!closed && liveSession === session) {
                      try {
                        session.sendToolResponse({ functionResponses: responses });
                      } catch (err) {
                        console.warn("[VoiceLive] sendToolResponse error:", err);
                      }
                    }
                  })();
                }
              }

              if (sc?.turnComplete) {
                safeSend({ type: "turn_complete" });
              }
            },
            onerror: (err: any) => {
              if (!closed) {
                console.warn("[VoiceLive] Gemini Live error:", err?.message || err);
                safeSend({
                  type: "error",
                  message: String(err?.message || "Jonli ovoz ulanishida xatolik yuz berdi."),
                });
              }
            },
            onclose: (ev: any) => {
              if (!closed && liveSession === session) {
                liveSession = null;
                safeSend({
                  type: "closed",
                  code: ev?.code || 1000,
                  reason: ev?.reason || "",
                });
              }
            },
          },
        });

        if (closed) {
          try {
            session.close();
          } catch {}
          return;
        }
        liveSession = session;
        safeSend({ type: "ready", voice: currentVoice, language: currentLang });
        if (pendingMessages.length > 0) {
          const toFlush = pendingMessages;
          pendingMessages = [];
          for (const queued of toFlush) {
            forwardToLiveSession(queued);
          }
        }
      } catch (err: any) {
        console.warn("[VoiceLive] connect failed:", err?.message || err);
        safeSend({
          type: "error",
          message: String(err?.message || "Gemini Live ulanishi amalga oshmadi."),
        });
      } finally {
        opening = false;
      }
    };

    // Optional initial query params
    try {
      const parsedUrl = new URL(req.url || "/ws/voice-live", "http://localhost");
      const qVoice = parsedUrl.searchParams.get("voice") || "";
      const qLang = parsedUrl.searchParams.get("lang") || "";
      if (VOICE_ALLOWED.has(qVoice)) currentVoice = qVoice;
      if (qLang) currentLang = qLang;
    } catch {}

    const forwardToLiveSession = (msg: any) => {
      if (!liveSession) return;

      if (msg.type === "audio" && typeof msg.audio === "string" && msg.audio.length > 0) {
        try {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.audio,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch {}
        return;
      }

      if (msg.type === "video" && typeof msg.data === "string" && msg.data.length > 0) {
        try {
          liveSession.sendRealtimeInput({
            video: {
              data: msg.data,
              mimeType: "image/jpeg",
            },
          });
        } catch {}
        return;
      }

      if (msg.type === "text" && typeof msg.text === "string" && msg.text.trim()) {
        try {
          liveSession.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [{ text: msg.text.trim() }],
              },
            ],
            turnComplete: true,
          });
        } catch {}
        return;
      }

      if (msg.type === "audio_stream_end") {
        try {
          liveSession.sendRealtimeInput({ audioStreamEnd: true });
        } catch {}
        return;
      }
    };

    clientWs.on("message", (raw) => {
      if (closed) return;
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === "ping") {
        safeSend({ type: "pong" });
        return;
      }

      if (msg.type === "start") {
        void connectLive({
          voice: msg.voice,
          language: msg.language,
          stageSummary: msg.stageSummary,
        });
        return;
      }

      if (msg.type === "context_update") {
        if (typeof msg.stageSummary === "string") currentStageSummary = msg.stageSummary;
        if (typeof msg.language === "string") currentLang = msg.language;
        if (liveSession) {
          try {
            if (typeof liveSession.sendContextUpdate === "function") {
              liveSession.sendContextUpdate({
                systemInstruction: buildLiveSystemInstruction(currentLang, currentStageSummary),
              });
            }
          } catch {}
        }
        return;
      }

      if (!liveSession) {
        if (opening && (msg.type === "text" || msg.type === "audio_stream_end") && pendingMessages.length < 20) {
          pendingMessages.push(msg);
        }
        return;
      }

      forwardToLiveSession(msg);
    });

    clientWs.on("close", () => {
      closed = true;
      closeLiveSession();
    });

    clientWs.on("error", () => {
      closed = true;
      closeLiveSession();
    });
  });

  console.log("[VoiceLive] Gemini 4 Live WebSocket bridge ready at /ws/voice-live");
  return voiceWss;
}
