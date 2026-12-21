import React, { useState, useRef, useEffect } from 'react';
import {
  Code2,
  Play,
  RotateCcw,
  Copy,
  Check,
  Download,
  Terminal,
  Zap,
  Globe,
  BookOpen,
  Maximize2,
  Minimize2,
  FileCode,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { User, CodingConfig } from '../types';
import { playKitestSound } from './KitestEmblem';
import { triggerScoreReward } from './FloatingScoreRewardOverlay';
import { getKitestAuthHeaders } from '../utils/authHeaders';

export type CodeLanguage = 'python' | 'cpp' | 'c' | 'typescript' | 'javascript' | 'html';

interface CodeTemplate {
  title: string;
  difficulty: 'Oson' | "Örta" | 'Olimpiada';
  reward: number;
  description: string;
  stdin?: string;
  code: string;
}

const TEMPLATES: Record<CodeLanguage, CodeTemplate[]> = {
  python: [
    {
      title: '1. Kvadrat Tenglama Ildizlari (ÇSB)',
      difficulty: 'Oson',
      reward: 5,
      description: 'Berilgan a, b, c koeffitsiyentlar böyiça diskriminant va haqiqiy ildizlarni hisoblang.',
      stdin: '1 -5 6',
      code: `# KITEST Code Studio - Haqiqiy Python 3
import math
import sys

data = sys.stdin.read().strip().split()
a, b, c = (float(data[0]), float(data[1]), float(data[2])) if len(data) >= 3 else (1.0, -5.0, 6.0)

d = b**2 - 4*a*c
print(f"Tenglama: {a}x^2 + ({b})x + ({c}) = 0")
print(f"Diskriminant D = {d}")

if d > 0:
    x1 = (-b + math.sqrt(d)) / (2*a)
    x2 = (-b - math.sqrt(d)) / (2*a)
    print(f"Ikkita haqiqiy ildiz: x1 = {x1:.2f}, x2 = {x2:.2f}")
elif d == 0:
    x = -b / (2*a)
    print(f"Bitta karrali ildiz: x = {x:.2f}")
else:
    print("Haqiqiy sonlar töplamida ildiz mavjud emas (D < 0)")
`,
    },
    {
      title: '2. Eratosfen Ğalviri (Olimpiada)',
      difficulty: 'Örta',
      reward: 10,
      description: '1 dan N gaça bölgan sonlar orasidagi barça tub sonlarni tezkor topiş.',
      stdin: '100',
      code: `# KITEST Code Studio - Tub sonlar
import sys

raw = sys.stdin.read().strip()
limit = int(raw) if raw.isdigit() else 100

is_prime = [True] * (limit + 1)
if limit >= 0:
    is_prime[0] = False
if limit >= 1:
    is_prime[1] = False

for p in range(2, int(limit**0.5) + 1):
    if is_prime[p]:
        for i in range(p * p, limit + 1, p):
            is_prime[i] = False

primes = [p for p in range(2, limit + 1) if is_prime[p]]
print(f"1 dan {limit} gaça tub sonlar: {len(primes)} ta")
print("Birinçi 12 tasi:", primes[:12])
`,
    },
  ],
  cpp: [
    {
      title: '1. QuickSort & Stdin Saralaş',
      difficulty: 'Olimpiada',
      reward: 15,
      description: 'C++20 g++ kompilyatorida tezkor saralaş algoritmi.',
      stdin: '64 34 25 12 22 11 90 48 5',
      code: `// KITEST Code Studio - Haqiqiy C++20 (g++)
#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    vector<int> nums;
    int val;
    while (cin >> val) nums.push_back(val);
    if (nums.empty()) nums = {64, 34, 25, 12, 22, 11, 90, 48, 5};

    cout << "Boşlanğiç massiv: ";
    for (int x : nums) cout << x << " ";
    cout << endl;

    sort(nums.begin(), nums.end());

    cout << "Saralangan massiv: ";
    for (int x : nums) cout << x << " ";
    cout << endl;
    return 0;
}
`,
    },
  ],
  c: [
    {
      title: '1. Faktorial va Fibonacci (C17)',
      difficulty: 'Oson',
      reward: 10,
      description: 'GCC C17 kompilyatorida dinamik dasturlaş.',
      stdin: '10',
      code: `// KITEST Code Studio - Haqiqiy C17 (gcc)
#include <stdio.h>

int main(void) {
    int n = 10;
    if (scanf("%d", &n) != 1 || n < 1 || n > 40) n = 10;

    long long a = 0, b = 1;
    printf("Fibonacci ketma-ketligi (%d ta had):\\n", n);
    for (int i = 0; i < n; i++) {
        printf("%lld ", a);
        long long next = a + b;
        a = b;
        b = next;
    }
    printf("\\n");
    return 0;
}
`,
    },
  ],
  typescript: [
    {
      title: '1. Tip Xavfsiz Statistika',
      difficulty: 'Oson',
      reward: 10,
      description: 'Node + TSX orqali TypeScript kodini bevosita işga tuşiriş.',
      code: `// KITEST Code Studio - Haqiqiy TypeScript
interface Talaba {
  ism: string;
  ball: number;
}

const röyxat: Talaba[] = [
  { ism: 'Aziza', ball: 96 },
  { ism: 'Javohir', ball: 89 },
  { ism: 'Madina', ball: 100 },
];

const örtaça = röyxat.reduce((s, t) => s + t.ball, 0) / röyxat.length;
const ğolib = [...röyxat].sort((a, b) => b.ball - a.ball)[0];

console.log('Talabalar soni:', röyxat.length);
console.log('Örtaça ball:', örtaça.toFixed(1));
console.log('Peshqadam:', ğolib.ism, '-', ğolib.ball);
`,
    },
  ],
  javascript: [
    {
      title: '1. Massiv va Natijalar Tahlili',
      difficulty: 'Oson',
      reward: 5,
      description: 'Node.js runtime orqali JavaScript bajarilişi.',
      code: `// KITEST Code Studio - Node.js JavaScript
const ballar = [85, 92, 78, 100, 95, 88, 64, 99];
const yiğindi = ballar.reduce((a, b) => a + b, 0);
const örtaça = yiğindi / ballar.length;

console.log('=== KITEST JAVASCRIPT NATIJASI ===');
console.log('Jami ball:', yiğindi);
console.log('Örtaça:', örtaça.toFixed(2));
console.log('Eng yuqori:', Math.max(...ballar));
`,
    },
  ],
  html: [
    {
      title: '1. Interaktiv Yangi Yil & 3D Karta',
      difficulty: 'Oson',
      reward: 10,
      description: 'Brauzerda jonli işlaydigan va internetga çiqarişa tayyor veb sahifa.',
      code: `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="UTF-8">
  <title>KITEST Live Sahifa</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: radial-gradient(circle at 20% 20%, #1e293b, #0f172a 70%);
      font-family: system-ui, -apple-system, sans-serif;
      color: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      max-width: 420px;
      width: 100%;
      background: rgba(15, 23, 42, 0.78);
      border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 24px;
      padding: 28px;
      text-align: center;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }
    .badge {
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      color: #38bdf8;
      margin-bottom: 10px;
    }
    h1 { margin: 0 0 8px; font-size: 24px; }
    p { margin: 0 0 20px; color: #94a3b8; font-size: 14px; line-height: 1.5; }
    button {
      border: 0;
      border-radius: 14px;
      padding: 12px 22px;
      font-weight: 800;
      font-size: 14px;
      color: #0f172a;
      background: linear-gradient(135deg, #38bdf8, #34d399);
      cursor: pointer;
    }
    #counter { margin-top: 14px; font-weight: 700; color: #34d399; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">KITEST LIVE STUDIO</div>
    <h1>Salom, Kelajak Dasturçisi! ❄️</h1>
    <p>Uşbu sahifani bir tugma bilan haqiqiy URL orqali internetga çiqarişingiz mumkin.</p>
    <button onclick="hit()">✨ Tabrik yuboriş</button>
    <div id="counter">Ilhom ballari: 0</div>
  </div>
  <script>
    let count = 0;
    function hit() {
      count += 10;
      document.getElementById('counter').textContent = 'Ilhom ballari: ' + count + ' 🚀';
    }
  </script>
</body>
</html>
`,
    },
  ],
};

interface CodeStudioViewProps {
  currentUser: User | null;
  soundEnabled?: boolean;
  onRequireLogin: () => void;
  onUpdateScore?: (deltaPoints: number, deltaCoins: number) => void;
}

export const CodeStudioView: React.FC<CodeStudioViewProps> = ({
  currentUser,
  soundEnabled = true,
  onUpdateScore,
}) => {
  const [activeLang, setActiveLang] = useState<CodeLanguage>('python');
  const [code, setCode] = useState<string>(TEMPLATES.python[0].code);
  const [stdinInput, setStdinInput] = useState<string>(TEMPLATES.python[0].stdin || '');
  const [outputConsole, setOutputConsole] = useState<string>(
    'Dasturni haqiqiy serverda işga tuşiriş uşun "Kodni Bajarish" tugmasini bosing.'
  );
  const [stderrConsole, setStderrConsole] = useState<string>('');
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [execTimeMs, setExecTimeMs] = useState<number | null>(null);
  const [compileTimeMs, setCompileTimeMs] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [codingConfig, setCodingConfig] = useState<CodingConfig | null>(null);

  // Real Internet Publishing state
  const [publishTitle, setPublishTitle] = useState<string>('Mening KITEST Sahifam');
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [publishedLiveUrl, setPublishedLiveUrl] = useState<string>('');
  const [publishedAppUrl, setPublishedAppUrl] = useState<string>('');
  const [publishError, setPublishError] = useState<string>('');
  const [copiedLiveUrl, setCopiedLiveUrl] = useState<boolean>(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    fetch('/api/coding/config')
      .then((r) => r.json())
      .then((d) => {
        if (d?.config) setCodingConfig(d.config);
      })
      .catch(() => {});
  }, []);

  const handleSelectLanguage = (lang: CodeLanguage) => {
    const firstTpl = TEMPLATES[lang][0];
    setActiveLang(lang);
    setCode(firstTpl?.code || '');
    setStdinInput(firstTpl?.stdin || '');
    setOutputConsole(`Til almaştirildi: ${lang.toUpperCase()}.\nHaqiqiy natijani köriş uşun Run bosing.`);
    setStderrConsole('');
    setExitCode(null);
    setExecTimeMs(null);
    setCompileTimeMs(null);
    playKitestSound('click', soundEnabled);
  };

  const handleSelectTemplate = (template: CodeTemplate) => {
    setCode(template.code);
    setStdinInput(template.stdin || '');
    setOutputConsole(`Namuna yuklandi: "${template.title}".`);
    setStderrConsole('');
    setExitCode(null);
    playKitestSound('click', soundEnabled);
  };

  const handleRunCode = async () => {
    setIsRunning(true);
    setStderrConsole('');
    setExitCode(null);
    playKitestSound('click', soundEnabled);

    if (activeLang === 'html') {
      setExecTimeMs(4);
      setCompileTimeMs(0);
      setExitCode(0);
      setOutputConsole('✅ HTML/CSS/JS sahifasi jonli oynada yangilandi!');
      setIsRunning(false);
      playKitestSound('success', soundEnabled);
      return;
    }

    try {
      const res = await fetch('/api/code/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: activeLang,
          code,
          stdin: stdinInput,
        }),
      });
      const data = await res.json();
      if (!res.ok && !data.stdout && !data.stderr) {
        setStderrConsole(data.error || 'Serverda kod bajarilmadi.');
        setOutputConsole('');
        setExitCode(1);
        return;
      }

      setCompileTimeMs(typeof data.compileTimeMs === 'number' ? data.compileTimeMs : 0);
      setExecTimeMs(typeof data.runTimeMs === 'number' ? data.runTimeMs : 0);
      setExitCode(typeof data.exitCode === 'number' ? data.exitCode : 0);
      setOutputConsole(
        data.stdout
          ? String(data.stdout)
          : data.exitCode === 0
          ? "✅ Dastur muvaffaqiyatli yakunlandi (stdout böş)."
          : ''
      );
      setStderrConsole(data.stderr ? String(data.stderr) : '');

      if (data.success) {
        let rewardPoints = 20;
        if (codingConfig) {
          if (activeLang === 'python') rewardPoints = codingConfig.pythonReward ?? 20;
          else if (activeLang === 'cpp' || activeLang === 'c') rewardPoints = codingConfig.cppReward ?? 25;
          else rewardPoints = codingConfig.jsReward ?? 15;
        }
        const rewardCoins = codingConfig?.awardCoinsBonus ?? 10;

        if (currentUser) {
          triggerScoreReward({
            type: 'points',
            amount: rewardPoints,
            label: `Ball (${activeLang.toUpperCase()})`,
          });
          onUpdateScore?.(rewardPoints, rewardCoins);

          fetch('/api/coding/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              userId: currentUser.id,
              language: activeLang,
              difficulty: 'Oson',
              code,
            }),
          }).catch(() => {});
        }
        playKitestSound('success', soundEnabled);
      }
    } catch {
      setStderrConsole("❌ Server bilan boğlanişda xatolik yuz berdi.");
      setExitCode(1);
    } finally {
      setIsRunning(false);
    }
  };

  const buildPublishableHtml = (): string => {
    if (activeLang === 'html') return code;
    const escapedCode = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const escapedOut = (outputConsole || 'Natija hali olinmagan.')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${publishTitle.replace(/</g, '&lt;')} | KITEST Live</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; padding: 24px; }
    .wrap { max-width: 900px; margin: 0 auto; space-y: 16px; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 20px; margin-bottom: 16px; }
    pre { background: #020617; border-radius: 12px; padding: 16px; overflow: auto; font-size: 13px; line-height: 1.5; color: #38bdf8; }
    .out { color: #34d399; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>${publishTitle.replace(/</g, '&lt;')} (${activeLang.toUpperCase()})</h1>
      <p>KITEST Kod Studiyasi orqali internetga çiqarilgan jonli dastur.</p>
    </div>
    <div class="card">
      <h3>Manba Kodi</h3>
      <pre><code>${escapedCode}</code></pre>
    </div>
    <div class="card">
      <h3>Server Natijasi</h3>
      <pre class="out"><code>${escapedOut}</code></pre>
    </div>
  </div>
</body>
</html>`;
  };

  const handlePublishToInternet = async () => {
    setIsPublishing(true);
    setPublishError('');
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const htmlCode = buildPublishableHtml();
      const res = await fetch('/api/ai-apps', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: publishTitle.trim() || `KITEST ${activeLang.toUpperCase()} Sahifa`,
          description: `KITEST Kod Studiyasi (${activeLang.toUpperCase()}) loyihasi`,
          mode: activeLang === 'html' ? 'app' : 'code',
          htmlCode,
          authorName: currentUser?.name || 'KITEST Muallifi',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.app?.slug) {
        setPublishError(data?.error || 'Internetga çiqarişda xatolik yuz berdi.');
        return;
      }
      const slug = encodeURIComponent(data.app.slug);
      setPublishedLiveUrl(data.liveUrl || `${window.location.origin}/live/${slug}`);
      setPublishedAppUrl(data.publicUrl || `${window.location.origin}/app/${slug}/`);
      playKitestSound('success', soundEnabled);
    } catch {
      setPublishError("Server bilan boğlanişda xatolik yuz berdi.");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadCode = () => {
    const extMap: Record<CodeLanguage, string> = {
      python: 'py',
      cpp: 'cpp',
      c: 'c',
      typescript: 'ts',
      javascript: 'js',
      html: 'html',
    };
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kitest_solution.${extMap[activeLang]}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fileExt =
    activeLang === 'python'
      ? 'py'
      : activeLang === 'cpp'
      ? 'cpp'
      : activeLang === 'c'
      ? 'c'
      : activeLang === 'typescript'
      ? 'ts'
      : activeLang === 'html'
      ? 'html'
      : 'js';

  return (
    <div className={`space-y-4 ${isFullscreen ? 'fixed inset-0 z-50 bg-slate-950 p-6 overflow-y-auto' : ''}`}>
      {/* Header Banner */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-slate-900 via-indigo-950/80 to-slate-900 border border-indigo-500/30 shadow-2xl relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 text-xs font-black tracking-wide uppercase mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            KITEST Real Compiler IDE · Python, C++, C, TS, JS, HTML
          </div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2.5">
            <Code2 className="w-7 h-7 text-sky-400" />
            <span>Haqiqiy Kod Yoziş Maydoni va Internetga Çiqariş</span>
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl mt-1">
            Kodingiz haqiqiy server kompilyatorlarida (Python3, GCC/G++, Node/TSX) bajariladi va istalgan sahifani 1 tugmada haqiqiy URL bilan internetga çiqariş mumkin!
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-4 py-2.5 rounded-2xl bg-slate-800/80 border border-slate-700/60 text-right">
            <div className="text-[10px] font-bold text-slate-400 uppercase">
              ⚡ Mukofot ({activeLang.toUpperCase()})
            </div>
            <div className="text-sm font-black text-amber-400 flex items-center justify-end gap-1 font-mono">
              <Zap className="w-3.5 h-3.5 fill-amber-400" />
              <span>
                +{activeLang === 'python'
                  ? codingConfig?.pythonReward ?? 20
                  : activeLang === 'cpp' || activeLang === 'c'
                  ? codingConfig?.cppReward ?? 25
                  : activeLang === 'html'
                  ? codingConfig?.htmlReward ?? 10
                  : codingConfig?.jsReward ?? 15}{' '}
                Ball / +{codingConfig?.awardCoinsBonus ?? 10} 🪙
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-all cursor-pointer"
            title={isFullscreen ? 'Kiçraytiriş' : "Töliq ekran"}
          >
            {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Language Selector & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {[
            { id: 'python', label: 'Python 3', icon: '🐍', color: 'from-amber-500 to-yellow-600' },
            { id: 'cpp', label: 'C++ 20 (g++)', icon: '⚡', color: 'from-sky-500 to-blue-600' },
            { id: 'c', label: 'C17 (gcc)', icon: '⚙️', color: 'from-cyan-500 to-teal-600' },
            { id: 'typescript', label: 'TypeScript', icon: '🔷', color: 'from-blue-500 to-indigo-600' },
            { id: 'javascript', label: 'JavaScript (Node)', icon: '💻', color: 'from-yellow-500 to-amber-600' },
            { id: 'html', label: 'HTML/CSS/JS Veb', icon: '🌐', color: 'from-orange-500 to-rose-600' },
          ].map((lang) => (
            <button
              key={`cs_lang_${lang.id}`}
              type="button"
              onClick={() => handleSelectLanguage(lang.id as CodeLanguage)}
              className={`px-3.5 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                activeLang === lang.id
                  ? `bg-gradient-to-r ${lang.color} text-white shadow-lg ring-1 ring-white/30`
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <span>{lang.icon}</span>
              <span>{lang.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyCode}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Nusxalandi' : 'Nusxalaş'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCode}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Yuklaş</span>
          </button>

          <button
            type="button"
            onClick={() => setCode(TEMPLATES[activeLang][0]?.code || '')}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 flex items-center gap-1.5 cursor-pointer"
            title="Kodni tiklaş"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
            <span>Tiklaş</span>
          </button>

          <button
            type="button"
            onClick={() => void handleRunCode()}
            disabled={isRunning}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-emerald-500/25 cursor-pointer disabled:opacity-50"
          >
            {isRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{isRunning ? 'Bajarilmoqda...' : 'Kodni Bajariş (Run)'}</span>
          </button>
        </div>
      </div>

      {/* Templates Bar */}
      {TEMPLATES[activeLang]?.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap flex items-center gap-1">
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Tayyor Maşqlar:</span>
          </span>
          {TEMPLATES[activeLang].map((t, idx) => (
            <button
              key={`cs_tpl_${activeLang}_${idx}`}
              type="button"
              onClick={() => handleSelectTemplate(t)}
              className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span>{t.title}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded ${
                  t.difficulty === 'Oson'
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/30'
                    : t.difficulty === 'Örta'
                    ? 'bg-sky-950 text-sky-300 border border-sky-500/30'
                    : 'bg-amber-950 text-amber-300 border border-amber-500/30'
                }`}
              >
                {t.difficulty}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Editor & Output Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-800 bg-[#0F172A] overflow-hidden flex flex-col shadow-xl">
          <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
            <div className="flex items-center gap-2">
              <FileCode className="w-4 h-4 text-sky-400" />
              <span className="text-white font-bold">main.{fileExt}</span>
            </div>
            <span>UTF-8 · {activeLang.toUpperCase()}</span>
          </div>

          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            className="w-full flex-1 min-h-[340px] p-4 bg-[#0F172A] text-slate-100 font-mono text-xs sm:text-sm leading-relaxed focus:outline-none resize-none selection:bg-sky-500/30"
            placeholder="// Kodni şu yerga yozing..."
          />

          {activeLang !== 'html' && (
            <div className="border-t border-slate-800 bg-slate-950/70 p-3 space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wide">
                Kiriş ma&apos;lumotlari (stdin)
              </label>
              <textarea
                value={stdinInput}
                onChange={(e) => setStdinInput(e.target.value)}
                rows={2}
                placeholder="Masalan: 1 -5 6"
                className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-sky-500 resize-y"
              />
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden flex flex-col shadow-xl">
          <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-400" />
              <span className="text-white font-bold">
                {activeLang === 'html' ? 'Jonli Veb Körinişi' : 'Haqiqiy Server Terminali'}
              </span>
            </div>
            {execTimeMs !== null && (
              <span className={exitCode === 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                {compileTimeMs ? `Komp: ${compileTimeMs}ms · ` : ''}Iş: {execTimeMs}ms · Kod: {exitCode ?? 0}
              </span>
            )}
          </div>

          {activeLang === 'html' ? (
            <div className="flex-1 min-h-[420px] bg-white flex flex-col">
              <iframe
                ref={iframeRef}
                srcDoc={code}
                title="HTML Live Preview"
                sandbox="allow-scripts allow-modals"
                className="w-full flex-1 border-0 min-h-[420px]"
              />
            </div>
          ) : (
            <div className="p-4 flex-1 min-h-[420px] font-mono text-xs overflow-y-auto whitespace-pre-wrap leading-relaxed select-text space-y-3">
              {outputConsole && <div className="text-emerald-300">{outputConsole}</div>}
              {stderrConsole && (
                <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-300">
                  {stderrConsole}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Real 1-Click Publish to Internet Bar */}
      <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-xs font-extrabold text-white">
              Sahifangizni Haqiqiy URL bilan Internetga Çiqaring
            </div>
            <input
              type="text"
              value={publishTitle}
              onChange={(e) => setPublishTitle(e.target.value)}
              placeholder="Loyiha nomi..."
              className="w-full max-w-md px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePublishToInternet()}
            disabled={isPublishing}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isPublishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            <span>{isPublishing ? 'Çiqarilmoqda...' : 'Internetga Çiqariş'}</span>
          </button>
        </div>
      </div>

      {publishError && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs font-semibold">
          {publishError}
        </div>
      )}

      {(publishedLiveUrl || publishedAppUrl) && (
        <div className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-black text-emerald-300">
              ✅ Tayyor! Haqiqiy internet havolangiz yaratildi:
            </div>
            <a
              href={publishedLiveUrl || publishedAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-xs font-mono text-sky-300 underline truncate"
            >
              {publishedLiveUrl || publishedAppUrl}
            </a>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(publishedLiveUrl || publishedAppUrl);
                setCopiedLiveUrl(true);
                setTimeout(() => setCopiedLiveUrl(false), 1800);
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedLiveUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLiveUrl ? 'Nusxalandi' : 'Havolani Nusxalaş'}</span>
            </button>
            <a
              href={publishedLiveUrl || publishedAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Oçiş</span>
            </a>
          </div>
        </div>
      )}
    </div>
  );
};
