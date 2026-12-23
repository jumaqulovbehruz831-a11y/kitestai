/**
 * Zero-latency (0 ms) studio-quality SVG and interactive HTML visual templates
 * for KITESTAI Voice & AR Holographic Stage.
 * No code is ever shown to the user — visuals pop into place instantaneously.
 */

export interface InstantVisualTemplate {
  id: string;
  mode: "svg" | "html";
  label: string;
  widthCm: number;
  heightCm: number;
  color: string;
  keywords: RegExp;
  svgMarkup?: string;
  htmlMarkup?: string;
}

const TEMPLATES: InstantVisualTemplate[] = [
  {
    id: "solar_system",
    mode: "svg",
    label: "Quyosh sistemasi",
    widthCm: 10,
    heightCm: 8,
    color: "#f59e0b",
    keywords: /(quyosh\s*sistemas|solar\s*system|sayyoralar|koinot|kosmos|солнечн|планет)/i,
    svgMarkup: `<svg viewBox="0 0 360 260" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="ss-bg" cx="50%" cy="50%" r="70%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#020617"/>
    </radialGradient>
    <radialGradient id="ss-sun" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#fef08a"/>
      <stop offset="55%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#ea580c" stop-opacity="0.9"/>
    </radialGradient>
    <filter id="ss-glow"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="360" height="260" rx="18" fill="url(#ss-bg)"/>
  <g fill="#fff" opacity="0.7">
    <circle cx="32" cy="30" r="1.2"/><circle cx="78" cy="18" r="1"/><circle cx="145" cy="24" r="1.4"/>
    <circle cx="290" cy="28" r="1.3"/><circle cx="332" cy="52" r="1"/><circle cx="26" cy="215" r="1.2"/>
    <circle cx="325" cy="222" r="1.4"/><circle cx="242" cy="238" r="1"/><circle cx="96" cy="240" r="1.3"/>
  </g>
  <g fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1">
    <ellipse cx="180" cy="130" rx="44" ry="26"/>
    <ellipse cx="180" cy="130" rx="68" ry="40"/>
    <ellipse cx="180" cy="130" rx="96" ry="56"/>
    <ellipse cx="180" cy="130" rx="126" ry="74"/>
    <ellipse cx="180" cy="130" rx="154" ry="90"/>
  </g>
  <circle cx="180" cy="130" r="24" fill="url(#ss-sun)" filter="url(#ss-glow)">
    <animate attributeName="r" values="23;25.5;23" dur="3.2s" repeatCount="indefinite"/>
  </circle>
  <g><circle r="4.5" fill="#94a3b8"><animateMotion dur="4s" repeatCount="indefinite" path="M224,130 A44,26 0 1,1 136,130 A44,26 0 1,1 224,130"/></circle></g>
  <g><circle r="6" fill="#fbbf24"><animateMotion dur="7s" repeatCount="indefinite" path="M248,130 A68,40 0 1,1 112,130 A68,40 0 1,1 248,130"/></circle></g>
  <g>
    <circle r="7.5" fill="#38bdf8" filter="url(#ss-glow)">
      <animateMotion dur="10s" repeatCount="indefinite" path="M276,130 A96,56 0 1,1 84,130 A96,56 0 1,1 276,130"/>
    </circle>
  </g>
  <g><circle r="5.5" fill="#ef4444"><animateMotion dur="13s" repeatCount="indefinite" path="M306,130 A126,74 0 1,1 54,130 A126,74 0 1,1 306,130"/></circle></g>
  <g>
    <g>
      <ellipse rx="17" ry="6" fill="none" stroke="#fde68a" stroke-width="2" opacity="0.85"/>
      <circle r="9.5" fill="#f59e0b"/>
      <animateMotion dur="18s" repeatCount="indefinite" path="M334,130 A154,90 0 1,1 26,130 A154,90 0 1,1 334,130"/>
    </g>
  </g>
  <text x="180" y="246" text-anchor="middle" fill="#cbd5e1" font-family="system-ui,sans-serif" font-size="11" font-weight="600">Quyosh sistemasi</text>
</svg>`,
  },
  {
    id: "heart",
    mode: "svg",
    label: "Yurak",
    widthCm: 7,
    heightCm: 7,
    color: "#ef4444",
    keywords: /(yurak|sevgi|heart|любов|сердц)/i,
    svgMarkup: `<svg viewBox="0 0 260 230" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="ht-g" cx="38%" cy="32%" r="70%">
      <stop offset="0%" stop-color="#fda4af"/>
      <stop offset="45%" stop-color="#f43f5e"/>
      <stop offset="100%" stop-color="#9f1239"/>
    </radialGradient>
    <filter id="ht-glow"><feGaussianBlur stdDeviation="8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <circle cx="130" cy="118" r="68" fill="none" stroke="#fb7185" stroke-width="2" opacity="0.4">
    <animate attributeName="r" values="60;95;60" dur="1.4s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.6;0;0.6" dur="1.4s" repeatCount="indefinite"/>
  </circle>
  <g transform="translate(130 116)">
    <g>
      <animateTransform attributeName="transform" type="scale" values="1;1.12;1;1.06;1" dur="1.4s" repeatCount="indefinite"/>
      <path d="M0 68 C-78 16 -96 -42 -48 -64 C-22 -76 -4 -60 0 -46 C4 -60 22 -76 48 -64 C96 -42 78 16 0 68 Z" fill="url(#ht-g)" filter="url(#ht-glow)"/>
      <path d="M-46 -40 C-54 -28 -52 -12 -44 -2" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity="0.42"/>
    </g>
  </g>
</svg>`,
  },
  {
    id: "house",
    mode: "svg",
    label: "Zamonaviy uy",
    widthCm: 9,
    heightCm: 7,
    color: "#38bdf8",
    keywords: /(\buy\b|uych|hovli|villa|home|house|дом\b)/i,
    svgMarkup: `<svg viewBox="0 0 340 240" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="hs-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0ea5e9"/><stop offset="65%" stop-color="#1e3a8a"/><stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <linearGradient id="hs-wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#cbd5e1"/>
    </linearGradient>
    <linearGradient id="hs-roof" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ef4444"/><stop offset="100%" stop-color="#991b1b"/>
    </linearGradient>
    <linearGradient id="hs-win" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
  </defs>
  <rect width="340" height="240" rx="18" fill="url(#hs-sky)"/>
  <circle cx="282" cy="48" r="20" fill="#fef08a" opacity="0.95"/>
  <rect x="0" y="182" width="340" height="58" rx="0" fill="#166534"/>
  <ellipse cx="170" cy="198" rx="135" ry="18" fill="#15803d" opacity="0.5"/>
  <rect x="86" y="106" width="168" height="86" rx="6" fill="url(#hs-wall)"/>
  <rect x="218" y="64" width="22" height="36" rx="3" fill="#7f1d1d"/>
  <polygon points="70,112 170,48 270,112" fill="url(#hs-roof)"/>
  <rect x="152" y="136" width="36" height="56" rx="4" fill="#92400e"/>
  <circle cx="180" cy="166" r="3" fill="#fbbf24"/>
  <rect x="104" y="128" width="34" height="30" rx="4" fill="url(#hs-win)" stroke="#475569" stroke-width="2.5"/>
  <rect x="202" y="128" width="34" height="30" rx="4" fill="url(#hs-win)" stroke="#475569" stroke-width="2.5"/>
  <line x1="121" y1="128" x2="121" y2="158" stroke="#475569" stroke-width="2"/>
  <line x1="104" y1="143" x2="138" y2="143" stroke="#475569" stroke-width="2"/>
  <line x1="219" y1="128" x2="219" y2="158" stroke="#475569" stroke-width="2"/>
  <line x1="202" y1="143" x2="236" y2="143" stroke="#475569" stroke-width="2"/>
  <rect x="38" y="144" width="10" height="44" fill="#78350f"/>
  <circle cx="43" cy="134" r="24" fill="#22c55e"/>
  <circle cx="298" cy="144" width="10" r="20" fill="#16a34a"/>
  <rect x="293" y="156" width="10" height="32" fill="#78350f"/>
  <circle cx="232" cy="52" r="5" fill="#e2e8f0" opacity="0.65">
    <animate attributeName="cy" values="54;24;12" dur="3.4s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.7;0.3;0" dur="3.4s" repeatCount="indefinite"/>
  </circle>
</svg>`,
  },
  {
    id: "car",
    mode: "svg",
    label: "Sport mashina",
    widthCm: 10,
    heightCm: 6,
    color: "#38bdf8",
    keywords: /(mashina|avto|car\b|sportcar|машин|авто)/i,
    svgMarkup: `<svg viewBox="0 0 360 210" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="cr-body" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/><stop offset="55%" stop-color="#0284c7"/><stop offset="100%" stop-color="#1e3a8a"/>
    </linearGradient>
    <linearGradient id="cr-beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#fef08a" stop-opacity="0.7"/><stop offset="100%" stop-color="#fef08a" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="360" height="210" rx="18" fill="#0f172a"/>
  <rect x="0" y="158" width="360" height="52" fill="#1e293b"/>
  <g stroke="#94a3b8" stroke-width="4" stroke-dasharray="28 24">
    <line x1="-60" y1="184" x2="420" y2="184">
      <animate attributeName="stroke-dashoffset" from="0" to="52" dur="0.45s" repeatCount="indefinite"/>
    </line>
  </g>
  <g>
    <animateTransform attributeName="transform" type="translate" values="0,0;0,-2;0,0" dur="0.9s" repeatCount="indefinite"/>
    <polygon points="296,112 360,96 360,148 296,126" fill="url(#cr-beam)"/>
    <path d="M40 132 L58 96 Q76 80 120 76 L202 74 Q236 74 260 98 L302 108 Q322 114 316 136 L300 144 L54 144 Q36 144 40 132 Z" fill="url(#cr-body)"/>
    <path d="M116 84 L196 82 Q220 82 238 102 L100 102 Z" fill="#0f172a" opacity="0.82"/>
    <line x1="158" y1="82" x2="152" y2="102" stroke="#38bdf8" stroke-width="2" opacity="0.7"/>
    <rect x="294" y="110" width="16" height="8" rx="4" fill="#fef08a"/>
    <rect x="44" y="114" width="12" height="8" rx="3" fill="#ef4444"/>
    <g transform="translate(102 144)">
      <circle r="24" fill="#020617"/><circle r="13" fill="#cbd5e1"/><circle r="5" fill="#0284c7"/>
      <line x1="-11" y1="0" x2="11" y2="0" stroke="#475569" stroke-width="3">
        <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="0.6s" repeatCount="indefinite"/>
      </line>
    </g>
    <g transform="translate(256 144)">
      <circle r="24" fill="#020617"/><circle r="13" fill="#cbd5e1"/><circle r="5" fill="#0284c7"/>
      <line x1="-11" y1="0" x2="11" y2="0" stroke="#475569" stroke-width="3">
        <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="0.6s" repeatCount="indefinite"/>
      </line>
    </g>
  </g>
</svg>`,
  },
  {
    id: "rocket",
    mode: "svg",
    label: "Kosmik raketa",
    widthCm: 7,
    heightCm: 9,
    color: "#f97316",
    keywords: /(raketa|rocket|ракет|fazo|uchish)/i,
    svgMarkup: `<svg viewBox="0 0 240 280" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="rk-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#020617"/><stop offset="100%" stop-color="#1e1b4b"/></linearGradient>
    <linearGradient id="rk-b" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#f8fafc"/><stop offset="100%" stop-color="#cbd5e1"/></linearGradient>
    <linearGradient id="rk-fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="45%" stop-color="#f97316"/><stop offset="100%" stop-color="#ef4444" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="240" height="280" rx="18" fill="url(#rk-bg)"/>
  <g fill="#fff">
    <circle cx="38" cy="40" r="1.4"/><circle cx="195" cy="54" r="1.2"/><circle cx="62" cy="180" r="1.5"/>
    <circle cx="204" cy="166" r="1.3"/><circle cx="145" cy="24" r="1"/>
  </g>
  <g>
    <animateTransform attributeName="transform" type="translate" values="0,4;0,-8;0,4" dur="1.6s" repeatCount="indefinite"/>
    <polygon points="104,196 120,256 136,196" fill="url(#rk-fl)">
      <animate attributeName="points" values="104,196 120,256 136,196;106,196 120,238 134,196;104,196 120,256 136,196" dur="0.22s" repeatCount="indefinite"/>
    </polygon>
    <polygon points="86,184 86,138 104,158 104,192" fill="#ef4444"/>
    <polygon points="154,184 154,138 136,158 136,192" fill="#ef4444"/>
    <path d="M120 34 Q152 80 148 188 L92 188 Q88 80 120 34 Z" fill="url(#rk-b)"/>
    <path d="M120 34 Q138 60 142 84 L98 84 Q102 60 120 34 Z" fill="#ef4444"/>
    <circle cx="120" cy="126" r="18" fill="#0ea5e9" stroke="#e2e8f0" stroke-width="5"/>
    <circle cx="114" cy="120" r="5" fill="#bae6fd" opacity="0.8"/>
    <rect x="102" y="186" width="36" height="10" rx="3" fill="#475569"/>
  </g>
</svg>`,
  },
  {
    id: "robot",
    mode: "svg",
    label: "Aqlli robot",
    widthCm: 7,
    heightCm: 8,
    color: "#38bdf8",
    keywords: /(robot|android|робот)/i,
    svgMarkup: `<svg viewBox="0 0 260 270" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="rb-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="100%" stop-color="#94a3b8"/></linearGradient>
    <filter id="rb-g"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="260" height="270" rx="18" fill="#0f172a"/>
  <g>
    <animateTransform attributeName="transform" type="translate" values="0,0;0,-7;0,0" dur="2.6s" repeatCount="indefinite"/>
    <line x1="130" y1="42" x2="130" y2="68" stroke="#94a3b8" stroke-width="5"/>
    <circle cx="130" cy="36" r="10" fill="#38bdf8" filter="url(#rb-g)"/>
    <rect x="64" y="68" width="132" height="86" rx="26" fill="url(#rb-b)"/>
    <rect x="80" y="84" width="100" height="54" rx="16" fill="#020617"/>
    <circle cx="108" cy="111" r="10" fill="#38bdf8" filter="url(#rb-g)">
      <animate attributeName="ry" values="10;10;1;10" dur="4s" repeatCount="indefinite"/>
    </circle>
    <circle cx="152" cy="111" r="10" fill="#38bdf8" filter="url(#rb-g)"/>
    <path d="M112 126 Q130 136 148 126" fill="none" stroke="#38bdf8" stroke-width="3.5" stroke-linecap="round"/>
    <rect x="82" y="162" width="96" height="68" rx="18" fill="url(#rb-b)"/>
    <circle cx="130" cy="196" r="16" fill="#0284c7" filter="url(#rb-g)"/>
    <text x="130" y="202" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif" font-size="18" font-weight="800">K</text>
    <rect x="44" y="168" width="28" height="16" rx="8" fill="#64748b"/>
    <rect x="188" y="148" width="26" height="16" rx="8" fill="#64748b">
      <animateTransform attributeName="transform" type="rotate" values="0 188 156;-24 188 156;0 188 156" dur="1.4s" repeatCount="indefinite"/>
    </rect>
  </g>
</svg>`,
  },
  {
    id: "flower",
    mode: "svg",
    label: "Atirgul / Gul",
    widthCm: 7,
    heightCm: 8,
    color: "#ec4899",
    keywords: /(\bgul\b|lola|atirgul|flower|rose|цветок|роза)/i,
    svgMarkup: `<svg viewBox="0 0 240 260" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="fl-p" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#f9a8d4"/><stop offset="100%" stop-color="#be185d"/></radialGradient>
    <radialGradient id="fl-c" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fef08a"/><stop offset="100%" stop-color="#f59e0b"/></radialGradient>
  </defs>
  <rect width="240" height="260" rx="18" fill="#0f172a"/>
  <path d="M120 120 Q116 182 120 242" fill="none" stroke="#22c55e" stroke-width="8" stroke-linecap="round"/>
  <path d="M120 198 Q78 172 64 198 Q84 218 120 202 Z" fill="#16a34a"/>
  <path d="M120 182 Q162 158 176 184 Q156 204 120 188 Z" fill="#22c55e"/>
  <g transform="translate(120 108)">
    <g>
      <animateTransform attributeName="transform" type="rotate" values="-4;4;-4" dur="4s" repeatCount="indefinite"/>
      <ellipse cx="0" cy="-36" rx="22" ry="34" fill="url(#fl-p)" opacity="0.95"/>
      <ellipse cx="34" cy="-12" rx="22" ry="34" transform="rotate(72 34 -12)" fill="url(#fl-p)" opacity="0.92"/>
      <ellipse cx="22" cy="28" rx="22" ry="34" transform="rotate(144 22 28)" fill="url(#fl-p)" opacity="0.9"/>
      <ellipse cx="-22" cy="28" rx="22" ry="34" transform="rotate(216 -22 28)" fill="url(#fl-p)" opacity="0.92"/>
      <ellipse cx="-34" cy="-12" rx="22" ry="34" transform="rotate(288 -34 -12)" fill="url(#fl-p)" opacity="0.95"/>
      <circle r="22" fill="url(#fl-c)"/>
    </g>
  </g>
</svg>`,
  },
  {
    id: "atom",
    mode: "svg",
    label: "Atom modeli",
    widthCm: 8,
    heightCm: 8,
    color: "#38bdf8",
    keywords: /(\batom\b|elektron|fizika\s*model|атом)/i,
    svgMarkup: `<svg viewBox="0 0 260 260" xmlns="http://www.w3.org/2000/svg">
  <defs><filter id="at-g"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
  <rect width="260" height="260" rx="18" fill="#020617"/>
  <g transform="translate(130 130)" fill="none" stroke="#38bdf8" stroke-width="2.5" opacity="0.75">
    <ellipse rx="96" ry="34"/>
    <ellipse rx="96" ry="34" transform="rotate(60)"/>
    <ellipse rx="96" ry="34" transform="rotate(120)"/>
  </g>
  <circle cx="130" cy="130" r="18" fill="#f59e0b" filter="url(#at-g)"/>
  <circle cx="130" cy="130" r="9" fill="#fef08a"/>
  <g transform="translate(130 130)">
    <circle r="7" fill="#38bdf8" filter="url(#at-g)"><animateMotion dur="2.6s" repeatCount="indefinite" path="M96,0 A96,34 0 1,1 -96,0 A96,34 0 1,1 96,0"/></circle>
    <g transform="rotate(60)"><circle r="7" fill="#a855f7" filter="url(#at-g)"><animateMotion dur="3.2s" repeatCount="indefinite" path="M96,0 A96,34 0 1,1 -96,0 A96,34 0 1,1 96,0"/></circle></g>
    <g transform="rotate(120)"><circle r="7" fill="#22c55e" filter="url(#at-g)"><animateMotion dur="3.8s" repeatCount="indefinite" path="M96,0 A96,34 0 1,1 -96,0 A96,34 0 1,1 96,0"/></circle></g>
  </g>
</svg>`,
  },
  {
    id: "uzbekistan_flag",
    mode: "svg",
    label: "Özbekiston bayroği",
    widthCm: 10,
    heightCm: 6,
    color: "#0ea5e9",
    keywords: /(o['‘’]?zbekiston\s*bayro|bayroq|bayroğ|flag\s+of\s+uzbek|флаг\s+узбекист)/i,
    svgMarkup: `<svg viewBox="0 0 360 216" xmlns="http://www.w3.org/2000/svg">
  <rect width="360" height="68" fill="#0099b5"/>
  <rect y="68" width="360" height="6" fill="#ce1126"/>
  <rect y="74" width="360" height="68" fill="#ffffff"/>
  <rect y="142" width="360" height="6" fill="#ce1126"/>
  <rect y="148" width="360" height="68" fill="#1eb53a"/>
  <circle cx="52" cy="34" r="22" fill="#ffffff"/>
  <circle cx="60" cy="34" r="19" fill="#0099b5"/>
  <g fill="#ffffff" font-size="11" font-family="system-ui,sans-serif">
    <text x="86" y="54">★ ★ ★ ★ ★</text>
    <text x="98" y="38">★ ★ ★ ★</text>
    <text x="110" y="22">★ ★ ★</text>
  </g>
</svg>`,
  },
  {
    id: "globe",
    mode: "svg",
    label: "Yer şari",
    widthCm: 8,
    heightCm: 8,
    color: "#38bdf8",
    keywords: /(yer\s*shari|yer\s*şari|globus|globe|earth|земля|глобус)/i,
    svgMarkup: `<svg viewBox="0 0 260 260" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="gl-o" cx="35%" cy="32%" r="72%"><stop offset="0%" stop-color="#38bdf8"/><stop offset="60%" stop-color="#0284c7"/><stop offset="100%" stop-color="#172554"/></radialGradient>
    <clipPath id="gl-c"><circle cx="130" cy="130" r="88"/></clipPath>
    <filter id="gl-g"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="260" height="260" rx="18" fill="#020617"/>
  <circle cx="130" cy="130" r="90" fill="none" stroke="#38bdf8" stroke-width="3" opacity="0.45" filter="url(#gl-g)"/>
  <circle cx="130" cy="130" r="88" fill="url(#gl-o)"/>
  <g clip-path="url(#gl-c)" fill="#22c55e" opacity="0.9">
    <g>
      <animateTransform attributeName="transform" type="translate" values="-20,0;22,0;-20,0" dur="14s" repeatCount="indefinite"/>
      <path d="M55 88 Q82 70 112 92 Q128 112 108 134 Q80 144 64 118 Z"/>
      <path d="M138 78 Q178 66 208 98 Q224 126 196 144 Q166 156 152 130 Z"/>
      <path d="M108 148 Q138 146 156 176 Q142 204 112 192 Q96 174 108 148 Z"/>
    </g>
  </g>
  <circle cx="130" cy="130" r="88" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
  <ellipse cx="130" cy="130" rx="112" ry="26" transform="rotate(-18 130 130)" fill="none" stroke="#bae6fd" stroke-width="1.6" stroke-dasharray="6 8" opacity="0.6"/>
</svg>`,
  },
  {
    id: "butterfly",
    mode: "svg",
    label: "Kapalak",
    widthCm: 8,
    heightCm: 6,
    color: "#a855f7",
    keywords: /(kapalak|butterfly|бабочк)/i,
    svgMarkup: `<svg viewBox="0 0 280 220" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bf-w" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#38bdf8"/><stop offset="50%" stop-color="#a855f7"/><stop offset="100%" stop-color="#ec4899"/></linearGradient>
  </defs>
  <rect width="280" height="220" rx="18" fill="#0f172a"/>
  <g transform="translate(140 112)">
    <g>
      <animateTransform attributeName="transform" type="scale" values="1,1;0.38,1;1,1" dur="0.7s" repeatCount="indefinite"/>
      <path d="M-4 -6 C-62 -86 -124 -56 -96 4 C-86 24 -36 28 -4 6 Z" fill="url(#bf-w)"/>
      <path d="M-4 8 C-56 14 -88 64 -42 80 C-18 88 -6 44 -4 14 Z" fill="url(#bf-w)" opacity="0.88"/>
      <path d="M4 -6 C62 -86 124 -56 96 4 C86 24 36 28 4 6 Z" fill="url(#bf-w)"/>
      <path d="M4 8 C56 14 88 64 42 80 C18 88 6 44 4 14 Z" fill="url(#bf-w)" opacity="0.88"/>
    </g>
    <rect x="-5" y="-34" width="10" height="72" rx="5" fill="#f8fafc"/>
    <path d="M-3 -34 Q-16 -56 -28 -52 M3 -34 Q16 -56 28 -52" fill="none" stroke="#f8fafc" stroke-width="2.5" stroke-linecap="round"/>
  </g>
</svg>`,
  },
  {
    id: "calculator",
    mode: "html",
    label: "Kalkulyator",
    widthCm: 10,
    heightCm: 9,
    color: "#38bdf8",
    keywords: /(kalkulyator|hisoblagich|calculator|калькулятор)/i,
    htmlMarkup: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,-apple-system,sans-serif}
body{background:#020617;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;padding:10px}
.calc{width:100%;max-width:300px;background:#0f172a;border:1px solid rgba(56,189,248,.35);border-radius:20px;padding:14px;box-shadow:0 20px 50px rgba(0,0,0,.5)}
.disp{background:#020617;border-radius:14px;padding:12px 14px;text-align:right;margin-bottom:12px;min-height:62px;display:flex;flex-direction:column;justify-content:flex-end}
.expr{font-size:12px;color:#94a3b8;min-height:16px}
.val{font-size:28px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
button{height:44px;border:none;border-radius:12px;font-size:17px;font-weight:600;cursor:pointer;background:#1e293b;color:#f8fafc;transition:.12s}
button:active{transform:scale(.94)}
.op{background:#0369a1;color:#fff}.eq{background:linear-gradient(135deg,#0ea5e9,#6366f1);color:#fff;grid-column:span 2}.clr{background:#be123c;color:#fff}
</style></head><body><div class="calc"><div class="disp"><div class="expr" id="e"></div><div class="val" id="v">0</div></div><div class="grid">
<button class="clr" onclick="clr()">C</button><button onclick="bk()">⌫</button><button class="op" onclick="add('%')">%</button><button class="op" onclick="add('/')">÷</button>
<button onclick="add('7')">7</button><button onclick="add('8')">8</button><button onclick="add('9')">9</button><button class="op" onclick="add('*')">×</button>
<button onclick="add('4')">4</button><button onclick="add('5')">5</button><button onclick="add('6')">6</button><button class="op" onclick="add('-')">−</button>
<button onclick="add('1')">1</button><button onclick="add('2')">2</button><button onclick="add('3')">3</button><button class="op" onclick="add('+')">+</button>
<button onclick="add('0')">0</button><button onclick="add('.')">.</button><button class="eq" onclick="eq()">=</button>
</div></div><script>
let s="";const v=document.getElementById("v"),e=document.getElementById("e");
function add(c){if(s.length>24)return;s+=c;v.textContent=s;}
function clr(){s="";v.textContent="0";e.textContent="";}
function bk(){s=s.slice(0,-1);v.textContent=s||"0";}
function eq(){try{if(!/^[0-9+\\-*/%.()\\s]+$/.test(s))throw 0;e.textContent=s+" =";const r=Function('"use strict";return ('+s+')')();s=String(Number.isFinite(r)?+r.toFixed(8):0);v.textContent=s;}catch{v.textContent="Xato";s="";}}
</script></body></html>`,
  },
  {
    id: "clock",
    mode: "html",
    label: "Jonli soat",
    widthCm: 9,
    heightCm: 8,
    color: "#38bdf8",
    keywords: /(\bsoat\b|vaqt|clock|watch|часы)/i,
    htmlMarkup: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,sans-serif}
body{background:radial-gradient(circle at center,#0c4a6e,#020617);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:12px}
.face{width:170px;height:170px;border-radius:50%;border:3px solid rgba(56,189,248,.6);background:rgba(15,23,42,.85);position:relative;box-shadow:0 0 36px rgba(56,189,248,.3)}
.hand{position:absolute;bottom:50%;left:50%;transform-origin:bottom center;border-radius:4px}
#hr{width:5px;height:46px;margin-left:-2.5px;background:#f8fafc}
#mn{width:3.5px;height:62px;margin-left:-1.75px;background:#38bdf8}
#sc{width:2px;height:70px;margin-left:-1px;background:#f43f5e}
.dot{width:10px;height:10px;border-radius:50%;background:#fff;position:absolute;top:50%;left:50%;transform:translate(-50%,-50%)}
.dig{font-size:28px;font-weight:700;letter-spacing:2px;font-variant-numeric:tabular-nums;color:#e0f2fe}
</style></head><body><div class="face"><div class="hand" id="hr"></div><div class="hand" id="mn"></div><div class="hand" id="sc"></div><div class="dot"></div></div><div class="dig" id="d">00:00:00</div><script>
const hr=document.getElementById("hr"),mn=document.getElementById("mn"),sc=document.getElementById("sc"),d=document.getElementById("d");
function tick(){const n=new Date(),h=n.getHours(),m=n.getMinutes(),s=n.getSeconds();
hr.style.transform="rotate("+(h%12*30+m*0.5)+"deg)";mn.style.transform="rotate("+(m*6+s*0.1)+"deg)";sc.style.transform="rotate("+(s*6)+"deg)";
d.textContent=[h,m,s].map(x=>String(x).padStart(2,"0")).join(":");}tick();setInterval(tick,500);
</script></body></html>`,
  },
  {
    id: "dna",
    mode: "html",
    label: "DNK spirali",
    widthCm: 8,
    heightCm: 9,
    color: "#22d3ee",
    keywords: /(dnk|dna|genetika|днк)/i,
    htmlMarkup: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#020617;overflow:hidden;display:flex;align-items:center;justify-content:center;height:100vh}canvas{width:100%;height:100%}
</style></head><body><canvas id="c"></canvas><script>
const c=document.getElementById("c"),x=c.getContext("2d");let t=0;
function draw(){c.width=innerWidth;c.height=innerHeight;x.clearRect(0,0,c.width,c.height);
const cx=c.width/2,n=20,sp=c.height/(n+2);
for(let i=0;i<n;i++){const y=sp*(i+1.5),ph=t+i*0.42,x1=cx+Math.sin(ph)*72,x2=cx-Math.sin(ph)*72,z=Math.cos(ph);
x.strokeStyle="rgba(148,163,184,0.4)";x.lineWidth=3;x.beginPath();x.moveTo(x1,y);x.lineTo(x2,y);x.stroke();
x.fillStyle=z>0?"#38bdf8":"#a855f7";x.beginPath();x.arc(x1,y,7+z*2,0,7);x.fill();
x.fillStyle=z>0?"#22c55e":"#f43f5e";x.beginPath();x.arc(x2,y,7-z*2,0,7);x.fill();}
t+=0.05;requestAnimationFrame(draw);}draw();
</script></body></html>`,
  },
  {
    id: "piano",
    mode: "html",
    label: "Jonli pianino",
    widthCm: 11,
    heightCm: 7,
    color: "#818cf8",
    keywords: /(pianino|piano|musiqa\s*asbob|пианин)/i,
    htmlMarkup: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,sans-serif}
body{background:#020617;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:10px;color:#cbd5e1;font-size:13px}
.keys{display:flex;gap:4px;padding:10px;background:#0f172a;border-radius:16px;border:1px solid rgba(148,163,184,.25)}
button{width:34px;height:132px;border:none;border-radius:0 0 8px 8px;background:linear-gradient(#f8fafc,#cbd5e1);color:#0f172a;font-weight:700;display:flex;align-items:flex-end;justify-content:center;padding-bottom:10px;cursor:pointer;transition:.08s}
button:active,button.on{background:#38bdf8;color:#fff;transform:translateY(3px)}
</style></head><body><div class="keys" id="k"></div><script>
const notes=[["Do",261.6],["Re",293.7],["Mi",329.6],["Fa",349.2],["Sol",392],["Lya",440],["Si",493.9],["Do+",523.3]];
let ctx;function play(f,b){ctx=ctx||new(window.AudioContext||window.webkitAudioContext)();const o=ctx.createOscillator(),g=ctx.createGain();
o.type="triangle";o.frequency.value=f;g.gain.setValueAtTime(.28,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.55);
o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.58);b.classList.add("on");setTimeout(()=>b.classList.remove("on"),140);}
const k=document.getElementById("k");notes.forEach(([n,f])=>{const b=document.createElement("button");b.textContent=n;b.onpointerdown=()=>play(f,b);k.appendChild(b);});
</script></body></html>`,
  },
  {
    id: "game_catch",
    mode: "html",
    label: "Yulduz tutish o'yini",
    widthCm: 10,
    heightCm: 8,
    color: "#f59e0b",
    keywords: /(o['‘’]?yin\s*yasa|mini\s*game|game\b|yulduz\s*o['‘’]?yin|игра)/i,
    htmlMarkup: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#020617;overflow:hidden;font-family:system-ui,sans-serif;color:#fff;user-select:none}
#sc{position:fixed;top:10px;left:12px;font-weight:700;font-size:15px;color:#38bdf8}canvas{display:block;width:100vw;height:100vh}
</style></head><body><div id="sc">Ball: 0</div><canvas id="c"></canvas><script>
const c=document.getElementById("c"),x=c.getContext("2d"),scEl=document.getElementById("sc");
let px=180,score=0,stars=[];function rs(){c.width=innerWidth;c.height=innerHeight;}rs();onresize=rs;
c.onpointermove=e=>px=e.clientX;setInterval(()=>stars.push({x:Math.random()*(c.width-30)+15,y:-15,s:2.4+Math.random()*2.5}),550);
function loop(){x.clearRect(0,0,c.width,c.height);x.fillStyle="#38bdf8";x.fillRect(px-36,c.height-28,72,14);
stars=stars.filter(st=>{st.y+=st.s;x.fillStyle="#fbbf24";x.beginPath();x.arc(st.x,st.y,10,0,7);x.fill();
if(st.y>c.height-36&&Math.abs(st.x-px)<44){score++;scEl.textContent="Ball: "+score;return false;}return st.y<c.height+20;});
requestAnimationFrame(loop);}loop();
</script></body></html>`,
  },
];

export function matchInstantTemplate(input: string): InstantVisualTemplate | null {
  const text = String(input || "").trim();
  if (!text) return null;
  for (const tpl of TEMPLATES) {
    if (tpl.id === text.toLowerCase()) return tpl;
  }
  for (const tpl of TEMPLATES) {
    if (tpl.keywords.test(text)) return tpl;
  }
  return null;
}
