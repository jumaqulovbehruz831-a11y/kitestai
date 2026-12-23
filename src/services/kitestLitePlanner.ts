import type { Express } from "express";
import { GoogleGenAI } from "@google/genai";

let cachedPlannerAi: GoogleGenAI | null = null;
let cachedPlannerKey = "";

function getPlannerAi(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!cachedPlannerAi || cachedPlannerKey !== apiKey) {
    cachedPlannerKey = apiKey;
    cachedPlannerAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedPlannerAi;
}

export interface KitestLiteTaskPlan {
  action: "word_doc" | "navigate" | "windows_app" | "answer";
  title: string;
  targetSection?: string;
  windowsApp?: "word" | "notepad" | "paint" | "calc" | "chrome" | "explorer" | "excel";
  content: string;
  spokenSummary: string;
}

function fastHeuristicPlan(rawPrompt: string): KitestLiteTaskPlan | null {
  const t = rawPrompt.toLowerCase().trim();
  if (!t) return null;

  // Instant platform navigation
  const navMap: Array<[RegExp, string, string]> = [
    [/(testlarga|testlar\s*bo['‘’]?lim|tests?\b)/i, "tests_list", "Testlar bo'limi"],
    [/(kitoblar|3d\s*kitob|books?\b)/i, "books_3d", "3D Kitoblar"],
    [/(kurslar|video\s*kurs|courses?\b)/i, "courses", "Video Kurslar"],
    [/(kitestgram|kitest\s*gram)/i, "kitestgram", "KitestGram"],
    [/(onlayn\s*chat|\bchat\b)/i, "chat", "Onlayn Chat"],
    [/(majlis|video\s*majlis)/i, "majlis", "Video Majlis"],
    [/(reyting|leaderboard)/i, "leaderboard", "Reyting"],
    [/(duel|bellashuv)/i, "duels", "Duellar"],
    [/(olimpiada|musobaqa|contest)/i, "contests", "Olimpiadalar"],
    [/(kod\s*poligon|code\s*arena)/i, "code_arena", "Kod Poligoni"],
    [/(bosh\s*sahifa|home\b)/i, "home", "Bosh Sahifa"],
  ];

  const isDocOrWrite = /(word|tabrik|ariza|rezyume|xat|insho|maqola|matn\s*yoz|hujjat|document|notepad|bloknot|paint|excel|kalkulyator)/i.test(t);
  if (!isDocOrWrite) {
    for (const [rx, section, label] of navMap) {
      if (rx.test(t)) {
        return {
          action: "navigate",
          title: label,
          targetSection: section,
          content: "",
          spokenSummary: `Hozir ${label}ga o'tyapman!`,
        };
      }
    }
  }

  return null;
}

function safeParsePlanJson(raw: string, fallbackPrompt: string): KitestLiteTaskPlan {
  const cleaned = String(raw || "")
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const obj = JSON.parse(match[0]);
      const allowedActions = ["word_doc", "navigate", "windows_app", "answer"];
      const action = allowedActions.includes(obj.action) ? obj.action : "word_doc";
      const allowedApps = ["word", "notepad", "paint", "calc", "chrome", "explorer", "excel"];
      return {
        action,
        title: String(obj.title || "KitestLite Hujjat").slice(0, 90),
        targetSection: typeof obj.targetSection === "string" ? obj.targetSection : undefined,
        windowsApp: allowedApps.includes(obj.windowsApp) ? obj.windowsApp : undefined,
        content: String(obj.content || "").trim(),
        spokenSummary: String(obj.spokenSummary || "Mana, tayyor!").slice(0, 140),
      };
    } catch {}
  }
  return {
    action: "word_doc",
    title: fallbackPrompt.slice(0, 60) || "Yangi hujjat",
    windowsApp: "word",
    content: cleaned || fallbackPrompt,
    spokenSummary: "Hujjatni yozib tayyorladim!",
  };
}

export const WINDOWS_AGENT_PYTHON = `#!/usr/bin/env python3
"""
KitestLite Windows Desktop Agent (Real Local Bridge)
Listens ONLY on 127.0.0.1:47821 so Kitest Premium can genuinely open
Microsoft Word, Notepad, Paint, Calculator, Explorer, Excel or Chrome
and write your document right in front of your eyes.
Install optional extras once: pip install python-docx pyautogui pyperclip
"""

import json
import os
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

HOST = "127.0.0.1"
PORT = 47821

ALLOWED_APPS = {
    "word": ["winword"],
    "excel": ["excel"],
    "notepad": ["notepad.exe"],
    "paint": ["mspaint.exe"],
    "calc": ["calc.exe"],
    "explorer": ["explorer.exe"],
    "chrome": ["chrome"],
}


def open_word_with_content(title: str, content: str):
    """Creates a real .docx file (if python-docx available) and opens Microsoft Word, or pastes live."""
    try:
        import docx  # type: ignore

        doc = docx.Document()
        if title:
            doc.add_heading(title, level=1)
        for para in content.splitlines():
            doc.add_paragraph(para)
        path = os.path.join(tempfile.gettempdir(), "KitestLite_Hujjat.docx")
        doc.save(path)
        os.startfile(path)
        return True, f"Microsoft Word ochildi: {path}"
    except Exception:
        # Fallback: open Word directly and type/paste text cleanly
        try:
            subprocess.Popen(["cmd", "/c", "start", "", "winword"], shell=False)
            time.sleep(2.4)
            try:
                import pyperclip  # type: ignore
                import pyautogui  # type: ignore

                pyautogui.press("enter")
                time.sleep(0.5)
                pyperclip.copy(f"{title}\\n\\n{content}" if title else content)
                pyautogui.hotkey("ctrl", "v")
            except Exception:
                pass
            return True, "Microsoft Word ochildi!"
        except Exception as exc:
            return False, str(exc)


def open_notepad_with_content(title: str, content: str):
    path = os.path.join(tempfile.gettempdir(), "KitestLite_Matn.txt")
    with open(path, "w", encoding="utf-8") as f:
        if title:
            f.write(title + "\\n\\n")
        f.write(content)
    subprocess.Popen(["notepad.exe", path], shell=False)
    return True, f"Notepad ochildi: {path}"


def open_whitelisted_app(app_key: str, title: str, content: str):
    app_key = (app_key or "").lower().strip()
    if app_key == "word":
        return open_word_with_content(title, content)
    if app_key == "notepad" and content:
        return open_notepad_with_content(title, content)
    if app_key not in ALLOWED_APPS:
        return False, "Ruxsat etilmagan dastur."
    target = ALLOWED_APPS[app_key][0]
    try:
        subprocess.Popen(["cmd", "/c", "start", "", target], shell=False)
        return True, f"{app_key} ochildi!"
    except Exception as exc:
        return False, str(exc)


class AgentHandler(BaseHTTPRequestHandler):
    def _set_cors(self, status=200):
        origin = self.headers.get("Origin", "*")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", origin if origin else "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_OPTIONS(self):
        self._set_cors(204)

    def do_GET(self):
        if self.path == "/ping":
            self._set_cors(200)
            self.wfile.write(json.dumps({"ok": True, "agent": "KitestLite Windows Agent", "os": "windows"}).encode("utf-8"))
            return
        self._set_cors(404)
        self.wfile.write(json.dumps({"ok": False, "error": "Topilmadi"}).encode("utf-8"))

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        raw = self.rfile.read(min(length, 200000))
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            body = {}

        if self.path == "/open-word":
            ok, msg = open_word_with_content(str(body.get("title", "")), str(body.get("content", "")))
            self._set_cors(200 if ok else 500)
            self.wfile.write(json.dumps({"ok": ok, "message": msg}).encode("utf-8"))
            return

        if self.path == "/open-app":
            ok, msg = open_whitelisted_app(
                str(body.get("app", "")),
                str(body.get("title", "")),
                str(body.get("content", "")),
            )
            self._set_cors(200 if ok else 400)
            self.wfile.write(json.dumps({"ok": ok, "message": msg}).encode("utf-8"))
            return

        self._set_cors(404)
        self.wfile.write(json.dumps({"ok": False, "error": "Not found"}).encode("utf-8"))

    def log_message(self, fmt, *args):
        return


if __name__ == "__main__":
    print("==============================================")
    print("  KitestLite Windows Agent ishga tushdi!")
    print(f"  Manzil: http://{HOST}:{PORT}")
    print("  Brauzerda KitestLite oynasini oching.")
    print("==============================================")
    server = HTTPServer((HOST, PORT), AgentHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\\nKitestLite Agent to'xtatildi.")
`;

export const WINDOWS_AGENT_BAT = `@echo off
title KitestLite Windows Agent
echo KitestLite Windows Agent ishga tushirilmoqda...
where python >nul 2>nul
if errorlevel 1 (
  echo Python topilmadi! https://python.org saytidan Python o'rnating.
  pause
  exit /b 1
)
python -c "import docx" >nul 2>nul || pip install --quiet python-docx
python "%~dp0kitestlite_windows_agent.py"
pause
`;

export function registerKitestLiteRoutes(app: Express): void {
  app.post("/api/kitestlite/plan-task", async (req, res) => {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt) {
      return res.status(400).json({ error: "Buyruq bo'sh." });
    }

    const heuristic = fastHeuristicPlan(prompt);
    if (heuristic) {
      return res.json({ success: true, plan: heuristic });
    }

    const ai = getPlannerAi();
    if (!ai) {
      return res.json({
        success: true,
        plan: {
          action: "word_doc",
          title: prompt.slice(0, 60),
          windowsApp: "word",
          content: `${prompt}\n\n(API kalit ulanmaganligi sababli namuna matn yaratildi.)`,
          spokenSummary: "Hujjat oynasini ochdim!",
        } satisfies KitestLiteTaskPlan,
      });
    }

    const systemPrompt = `Sen KitestLite — foydalanuvchi buyrug'ini Windows yoki platforma ichida darhol bajaradigan aqlli yordamchisan.
Faqat toza JSON qaytar (markdownsiz, tushuntirishsiz):
{
  "action": "word_doc" | "navigate" | "windows_app" | "answer",
  "title": "Qisqa sarlavha o'zbek tilida",
  "targetSection": "home|tests_list|books_3d|courses|kitestgram|chat|majlis|leaderboard|duels|contests|code_arena (faqat navigate bo'lsa)",
  "windowsApp": "word|notepad|paint|calc|chrome|explorer|excel (faqat word_doc yoki windows_app bo'lsa)",
  "content": "Agar tabriknoma, ariza, rezyume, insho, xat yoki matn yozish so'ralsa — chiroyli, to'liq, samimiy, sof o'zbek tilida (hech qanday markdown belgilarsiz) tayyor hujjat matnini yoz!",
  "spokenSummary": "1 qisqa quvnoq o'zbekcha gap (masalan: 'Wordni ochib tabriknomani yozib berdim!')"
}
Agar foydalanuvchi "wordda", "tabriknoma", "ariza", "rezyume", "insho", "xat", "yozib ber" desa — action="word_doc" va windowsApp="word" qil!
Agar "bloknot/notepad", "kalkulyator", "paint", "excel", "chrome", "papka/explorer" ni ochishni so'rasa — action="windows_app" va mos windowsApp ber!
Buyruq: "${prompt.replace(/"/g, "'")}"`;

    try {
      const response = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: systemPrompt,
        store: false,
      });
      const plan = safeParsePlanJson(response.output_text || "", prompt);
      return res.json({ success: true, plan });
    } catch (err: any) {
      console.warn("[KitestLite] plan error:", err?.message || err);
      return res.status(502).json({
        error: "Buyruqni rejalashtirishda xatolik yuz berdi.",
      });
    }
  });

  app.get("/api/kitestlite/windows-agent", (_req, res) => {
    res.setHeader("Content-Type", "text/x-python; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="kitestlite_windows_agent.py"');
    res.send(WINDOWS_AGENT_PYTHON);
  });

  app.get("/api/kitestlite/windows-launcher", (_req, res) => {
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", 'attachment; filename="start_kitestlite_agent.bat"');
    res.send(WINDOWS_AGENT_BAT);
  });
}
