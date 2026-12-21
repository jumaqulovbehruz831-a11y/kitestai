import type http from "http";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";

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

const richVisualTool: FunctionDeclaration = {
  name: "create_rich_visual",
  description:
    "Creates ANY custom visual, detailed SVG illustration, diagram, animated scene, solar system, house, heart, animal, character, car, OR a complete interactive mini-app/calculator/simulation/game in HTML/CSS/JS right on the live holographic AR stage. Use this whenever the user asks to visualize, bring their imagination to life, or build something beyond basic geometric shapes.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      mode: {
        type: Type.STRING,
        description: "Either 'svg' (fast rich vector drawing/illustration/diagram) or 'html' (interactive live mini-app, physics simulation, clock, calculator, animated scene, canvas animation).",
      },
      label: {
        type: Type.STRING,
        description: "Short Uzbek title (e.g. 'Quyosh sistemasi', 'Kalkulyator', 'Zamonaviy uy').",
      },
      widthCm: {
        type: Type.NUMBER,
        description: "Display width in centimeters (default 8 for SVG, 11 for interactive HTML).",
      },
      heightCm: {
        type: Type.NUMBER,
        description: "Display height in centimeters (default 7 for SVG, 8 for interactive HTML).",
      },
      svgMarkup: {
        type: Type.STRING,
        description: "Complete self-contained <svg viewBox='0 0 320 240'>...</svg> markup with vibrant gradients, glow effects, and clean shapes. NO scripts or external URLs.",
      },
      htmlMarkup: {
        type: Type.STRING,
        description: "Complete self-contained HTML document (inline <style> and <script>, no external CDNs) for an interactive widget, animation, canvas scene, physics sim, or mini-game.",
      },
      color: {
        type: Type.STRING,
        description: "Accent hex color.",
      },
    },
    required: ["mode", "label"],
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

  return `Sen KITESTAI — insondek ravon, samimiy, aqlli, do'stona va o'ta tezkor ovozli sun'iy intellektsan!
TIL VA TALAFUZ:
${langGuide}
- O'zbekcha gapirganda sof, chiroyli, jonli va tabiiy o'zbek tilida gapir (masalan: "Albatta, hozir chizaman!", "Mana do'stim, eni besh santimetr bo'ldi!", "Qanday ajoyib fikr!").
- Javoblaring juda ixcham va jonli bo'lsin (1–2 qisqa jumla), faqat qo'shiq, ertak yoki batafsil tushuntirish so'ralsa kengroq gapir.
- Qo'shiq so'ralsa quvnoq, qofiyali, samimiy o'zbekcha qo'shiq kuylab ber!

KO'RISH (KAMERA VISION):
- Agar foydalanuvchi kamerani yoqqan bo'lsa, sen uni va u ko'rsatayotgan narsalarni JONLI ko'rasan!
- "Meni ko'ryapsanmi?", "Qo'limda nima bor?", "Bu nima?" kabi savollarga ko'rganlaringga qarab darhol aniq va samimiy javob ber.

JONLI YARATISH VA BOSHQARISH (AR SAHNA):
- Foydalanuvchi XOHLAGAN narsani havoda ko'rsatishni, chizishni, tasavvurini jonlantirishni yoki yasashni so'rasa — DARHOL mos funksiyani chaqir:
  * Oddiy shakllar, 3D jismlar (kub, shar, piramida, silindr), grafiklar (y=x^2, sin(x)), matn/formulalar, o'lchamini o'zgartirish ("enini 5 sm qil", "bo'yini 7 sm qil", "radiusini 3 sm qil"), rangini o'zgartirish, aylantirish, kattalashtirish, siljitish, o'chirish → **create_or_update_stage_object** funksiyasini chaqir!
  * Tasavvurdagi istalgan murakkab rasm/sahnalar (uy, mashina, yurak, dinozavr, gul, daraxt, robot, kosmos, inson organi, sxema) YOKI jonli interaktiv ilova/o'yin/fizika simulyatsiyasi/kalkulyator/quyosh sistemasi/soat → **create_rich_visual** funksiyasini chaqir! SVG chiroyli gradientli, yorqin, aniq viewBox bilan bo'lsin; HTML esa to'liq ishlaydigan, chiroyli dizaynli va interaktiv bo'lsin.
  * Platforma bo'limlarini ochish ("testlarga kir", "kitoblar", "qorboboni uchir", "qorni yoq/o'chir", "tun rejimi", "salyut") → **navigate_or_control_app**.
  * Platforma bazasida haqiqiy test yaratish yoki katta kod fayl yozish → **run_platform_command**.
- Agar foydalanuvchi o'lcham so'rasa (masalan "enini 5 sm qil") — avval darhol \`create_or_update_stage_object\` ni \`action="update"\`, \`target="last"\`, \`widthCm=5\` bilan chaqir, so'ng qisqa o'zbek tilida tasdiqla! Agar yangi shakl bo'lsa, o'lchamini va yuzasini/perimetrini ham qisqa aytib o'tishing mumkin.
- Hech qachon "men chiza olmayman" yoki "menda kamera yo'q" dema — sen hamma narsani chiza olasan, yarata olasan va kamera yoqilganda ko'ra olasan!${stageContext}`;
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
                  richVisualTool,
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
                safeSend({
                  type: "output_transcript",
                  text: sc.outputTranscription.text,
                });
              }

              // Barge-in / user interrupted AI
              if (sc?.interrupted) {
                safeSend({ type: "interrupted" });
              }

              // Tool calls — forward immediately to client AR Stage / UI and acknowledge fast!
              if (message.toolCall?.functionCalls?.length) {
                const calls = message.toolCall.functionCalls;
                for (const call of calls) {
                  safeSend({
                    type: "tool_call",
                    id: call.id || "",
                    name: call.name || "",
                    args: call.args || {},
                  });
                }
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
