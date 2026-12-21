import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  resilientGenerateContent,
  resilientGenerateContentStream,
} from './geminiResilientService.ts';

export interface BuiltProjectFile {
  path: string;
  language: string;
  content: string;
  isEntry?: boolean;
  role?: string;
}

export interface BlueprintPlannedFile {
  path: string;
  language: string;
  purpose: string;
}

export interface BlueprintBatch {
  stageLabel: string;
  files: BlueprintPlannedFile[];
}

export interface ProjectBlueprint {
  title: string;
  summary: string;
  language: string;
  isWebProject: boolean;
  is3DWorld: boolean;
  sharedContracts: string;
  batches: BlueprintBatch[];
  totalPlannedFiles: number;
}

export interface MultiStageBuildInput {
  ai: GoogleGenAI;
  title: string;
  projectType: string;
  languageHint?: string;
  requirements: string;
  promptText: string;
  deepReasoning?: boolean;
  existingFiles?: BuiltProjectFile[];
  isAborted?: () => boolean;
  onStatus?: (text: string) => void;
  onWorkflowStep?: (
    id: string,
    label: string,
    status: 'in_progress' | 'done' | 'error',
    detail?: string
  ) => void;
  onBlueprint?: (blueprint: ProjectBlueprint) => void;
  onBatchStart?: (info: {
    batchIndex: number;
    totalBatches: number;
    stageLabel: string;
    plannedPaths: string[];
  }) => void;
  onFileWriting?: (path: string) => void;
  onFileProgress?: (file: BuiltProjectFile, index: number, totalPlanned: number) => void;
}

export interface MultiStageBuildResult {
  title: string;
  summary: string;
  language: string;
  projectType: string;
  files: BuiltProjectFile[];
  totalLines: number;
  testCount: number;
  blueprint?: ProjectBlueprint;
}

export function normalizeBuiltFileContent(rawContent: string): string {
  let text = String(rawContent ?? '');
  if (text.length > 80 && text.split('\n').length <= 2 && text.includes('\\n')) {
    text = text.replace(/\\n/g, '\n').replace(/\\t/g, '  ');
  }
  return text;
}

function cleanFilePath(raw: string, fallback: string): string {
  const cleaned = String(raw || fallback)
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\.\//g, '');
  return cleaned || fallback;
}

function parseJsonFlexible(raw: string): any {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {}
    }
  }
  return {};
}

function extractCompletedFilesIncremental(
  buffer: string,
  state: {
    filesArrayStarted: boolean;
    scanPos: number;
    emittedCount: number;
    inString: boolean;
    escaped: boolean;
    braceDepth: number;
    objStart: number;
    lastWritingPath: string;
  },
  defaultLang: string
) {
  const completed: Array<{ path: string; language: string; content: string }> = [];
  if (!state.filesArrayStarted) {
    const m = /"(?:files|updatedFiles)"\s*:\s*\[/.exec(buffer);
    if (!m) return { completed, currentlyWritingPath: null as string | null };
    state.filesArrayStarted = true;
    state.scanPos = m.index + m[0].length;
  }

  for (let i = state.scanPos; i < buffer.length; i++) {
    const ch = buffer[i];
    if (state.inString) {
      if (state.escaped) {
        state.escaped = false;
      } else if (ch === '\\') {
        state.escaped = true;
      } else if (ch === '"') {
        state.inString = false;
      }
      continue;
    }
    if (ch === '"') {
      state.inString = true;
      continue;
    }
    if (ch === '{') {
      if (state.braceDepth === 0) state.objStart = i;
      state.braceDepth += 1;
    } else if (ch === '}') {
      if (state.braceDepth > 0) {
        state.braceDepth -= 1;
        if (state.braceDepth === 0 && state.objStart >= 0) {
          const objSlice = buffer.slice(state.objStart, i + 1);
          state.objStart = -1;
          try {
            const parsedObj = JSON.parse(objSlice);
            if (parsedObj && (parsedObj.path || parsedObj.content !== undefined)) {
              completed.push({
                path: cleanFilePath(
                  parsedObj.path,
                  `src/module_${state.emittedCount + 1}.txt`
                ),
                language: String(parsedObj.language || defaultLang || 'text'),
                content: normalizeBuiltFileContent(String(parsedObj.content || '')),
              });
              state.emittedCount += 1;
              state.lastWritingPath = '';
            }
          } catch {}
        }
      }
    } else if (ch === ']' && state.braceDepth === 0) {
      state.scanPos = i + 1;
      break;
    }
  }
  if (state.scanPos < buffer.length) state.scanPos = buffer.length;

  let currentlyWritingPath: string | null = null;
  if (state.braceDepth > 0 && state.objStart >= 0) {
    const partialObj = buffer.slice(state.objStart);
    const pathMatch = /"path"\s*:\s*"([^"]+)"/.exec(partialObj);
    if (pathMatch && pathMatch[1] !== state.lastWritingPath) {
      state.lastWritingPath = pathMatch[1];
      currentlyWritingPath = pathMatch[1];
    }
  }
  return { completed, currentlyWritingPath };
}

function summarizeExistingExports(files: BuiltProjectFile[]): string {
  return files
    .slice(-40)
    .map((f) => {
      const exportsFound: string[] = [];
      if (f.path.toLowerCase().endsWith('.html')) {
        const idMatches = f.content.matchAll(/\bid=["']([A-Za-z_][\w-]*)["']/g);
        for (const m of idMatches) exportsFound.push(`#${m[1]}`);
      } else {
        const esMatches = f.content.matchAll(
          /export\s+(?:default\s+)?(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g
        );
        for (const m of esMatches) exportsFound.push(m[1]);
        const pyMatches = f.content.matchAll(/^(?:async\s+def|def|class)\s+([A-Za-z_]\w*)/gm);
        for (const m of pyMatches) exportsFound.push(m[1]);
        const goMatches = f.content.matchAll(/^func\s+(?:\([^)]+\)\s+)?([A-Za-z_]\w*)/gm);
        for (const m of goMatches) exportsFound.push(m[1]);
        const rsMatches = f.content.matchAll(/^(?:pub\s+)?(?:async\s+)?(?:fn|struct|enum|trait)\s+([A-Za-z_]\w*)/gm);
        for (const m of rsMatches) exportsFound.push(m[1]);
        const jvmMatches = f.content.matchAll(/(?:public|internal|class|interface|object|fun)\s+([A-Za-z_]\w*)/g);
        for (const m of jvmMatches) {
          if (!['class', 'interface', 'public', 'internal'].includes(m[1])) {
            exportsFound.push(m[1]);
          }
        }
      }
      const uniqueExports = Array.from(new Set(exportsFound)).slice(0, 14);
      return `- ${f.path} (${f.language})${
        uniqueExports.length ? ` -> ${uniqueExports.join(', ')}` : ''
      }`;
    })
    .join('\n');
}

function normalizeRequestedLang(raw: string): string {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'py') return 'python';
  if (s === 'c++') return 'cpp';
  if (s === 'c#') return 'csharp';
  if (s === 'golang') return 'go';
  if (s === 'ts') return 'typescript';
  if (s === 'js') return 'javascript';
  return s;
}

function isCanonicalEntryPath(filePath: string, isNonWeb: boolean): boolean {
  const p = filePath.toLowerCase();
  if (!isNonWeb) {
    return p === 'index.html';
  }
  return (
    /^(src\/|cmd\/[^/]+\/|bin\/|app\/)?(main|app|index|program|server|cli)\.(py|cpp|cc|c|java|kt|cs|go|rs|php|ts|js|rb|swift|dart)$/i.test(
      p
    ) || p === 'schema.sql'
  );
}

function getNonWebFallbackBatches(lang: string): { stage1: BlueprintPlannedFile[]; stage2: BlueprintPlannedFile[] } {
  const l = normalizeRequestedLang(lang);
  if (l === 'cpp' || l === 'c') {
    const ext = l === 'c' ? 'c' : 'cpp';
    const hExt = l === 'c' ? 'h' : 'hpp';
    return {
      stage1: [
        { path: 'CMakeLists.txt', language: 'cmake', purpose: 'CMake yig‘ish konfiguratsiyasi' },
        { path: `include/config.${hExt}`, language: l, purpose: 'Tizim konstantalar va sozlamalar' },
        { path: `include/engine.${hExt}`, language: l, purpose: 'Asosiy arxitektura sarlavhasi' },
        { path: `src/utils.${ext}`, language: l, purpose: 'Yordamchi funksiyalar' },
        { path: 'README.md', language: 'markdown', purpose: 'Loyiha hujjati' },
      ],
      stage2: [
        { path: `src/engine.${ext}`, language: l, purpose: 'Asosiy dvigatel implementatsiyasi' },
        { path: `src/main.${ext}`, language: l, purpose: 'Asosiy kirish nuqtasi' },
        { path: `tests/test_engine.${ext}`, language: l, purpose: 'Birlik testlari' },
      ],
    };
  }
  if (l === 'java') {
    return {
      stage1: [
        { path: 'pom.xml', language: 'xml', purpose: 'Maven konfiguratsiyasi' },
        { path: 'src/main/java/com/kitest/app/config/AppConfig.java', language: 'java', purpose: 'Konfiguratsiya' },
        { path: 'src/main/java/com/kitest/app/model/Entity.java', language: 'java', purpose: 'Model klassi' },
        { path: 'README.md', language: 'markdown', purpose: 'Loyiha hujjati' },
      ],
      stage2: [
        { path: 'src/main/java/com/kitest/app/service/CoreService.java', language: 'java', purpose: 'Biznes mantiq' },
        { path: 'src/main/java/com/kitest/app/Main.java', language: 'java', purpose: 'Kirish nuqtasi' },
        { path: 'src/test/java/com/kitest/app/CoreServiceTest.java', language: 'java', purpose: 'JUnit testlari' },
      ],
    };
  }
  if (l === 'kotlin') {
    return {
      stage1: [
        { path: 'build.gradle.kts', language: 'kotlin', purpose: 'Gradle konfiguratsiyasi' },
        { path: 'src/main/kotlin/config/AppConfig.kt', language: 'kotlin', purpose: 'Sozlamalar' },
        { path: 'src/main/kotlin/model/Models.kt', language: 'kotlin', purpose: 'Data klasslar' },
        { path: 'README.md', language: 'markdown', purpose: 'Loyiha hujjati' },
      ],
      stage2: [
        { path: 'src/main/kotlin/service/CoreService.kt', language: 'kotlin', purpose: 'Asosiy mantiq' },
        { path: 'src/main/kotlin/Main.kt', language: 'kotlin', purpose: 'Kirish nuqtasi' },
        { path: 'src/test/kotlin/CoreServiceTest.kt', language: 'kotlin', purpose: 'Birlik testlari' },
      ],
    };
  }
  if (l === 'rust') {
    return {
      stage1: [
        { path: 'Cargo.toml', language: 'toml', purpose: 'Cargo manifest' },
        { path: 'src/config.rs', language: 'rust', purpose: 'Konfiguratsiya' },
        { path: 'src/models.rs', language: 'rust', purpose: 'Struktura va tiplar' },
        { path: 'README.md', language: 'markdown', purpose: 'Loyiha hujjati' },
      ],
      stage2: [
        { path: 'src/engine.rs', language: 'rust', purpose: 'Asosiy dvigatel' },
        { path: 'src/main.rs', language: 'rust', purpose: 'Kirish nuqtasi' },
        { path: 'tests/integration_test.rs', language: 'rust', purpose: 'Cargo testlari' },
      ],
    };
  }
  if (l === 'go') {
    return {
      stage1: [
        { path: 'go.mod', language: 'go', purpose: 'Go modul manifesti' },
        { path: 'internal/config/config.go', language: 'go', purpose: 'Konfiguratsiya' },
        { path: 'internal/models/models.go', language: 'go', purpose: 'Modellar' },
        { path: 'README.md', language: 'markdown', purpose: 'Loyiha hujjati' },
      ],
      stage2: [
        { path: 'internal/service/core.go', language: 'go', purpose: 'Asosiy xizmat' },
        { path: 'cmd/app/main.go', language: 'go', purpose: 'Kirish nuqtasi' },
        { path: 'internal/service/core_test.go', language: 'go', purpose: 'Go testlari' },
      ],
    };
  }
  if (l === 'csharp') {
    return {
      stage1: [
        { path: 'KitestApp.csproj', language: 'xml', purpose: '.NET loyiha fayli' },
        { path: 'src/Config/AppSettings.cs', language: 'csharp', purpose: 'Sozlamalar' },
        { path: 'src/Models/DomainModels.cs', language: 'csharp', purpose: 'Modellar' },
        { path: 'README.md', language: 'markdown', purpose: 'Loyiha hujjati' },
      ],
      stage2: [
        { path: 'src/Services/CoreService.cs', language: 'csharp', purpose: 'Asosiy xizmat' },
        { path: 'src/Program.cs', language: 'csharp', purpose: 'Kirish nuqtasi' },
        { path: 'tests/CoreServiceTests.cs', language: 'csharp', purpose: 'xUnit testlari' },
      ],
    };
  }
  if (l === 'php') {
    return {
      stage1: [
        { path: 'composer.json', language: 'json', purpose: 'Composer manifest' },
        { path: 'src/Config/Config.php', language: 'php', purpose: 'Konfiguratsiya' },
        { path: 'src/Models/Entity.php', language: 'php', purpose: 'Modellar' },
        { path: 'README.md', language: 'markdown', purpose: 'Hujjat' },
      ],
      stage2: [
        { path: 'src/Services/CoreService.php', language: 'php', purpose: 'Asosiy servis' },
        { path: 'public/index.php', language: 'php', purpose: 'Kirish nuqtasi' },
        { path: 'tests/CoreServiceTest.php', language: 'php', purpose: 'PHPUnit testlari' },
      ],
    };
  }
  if (l === 'sql') {
    return {
      stage1: [
        { path: 'README.md', language: 'markdown', purpose: 'Ma’lumotlar bazasi hujjati' },
        { path: 'schema.sql', language: 'sql', purpose: 'Asosiy jadvallar va indekslar' },
        { path: 'migrations/001_init.sql', language: 'sql', purpose: 'Boshlang‘ich migratsiya' },
      ],
      stage2: [
        { path: 'seeds/seed_data.sql', language: 'sql', purpose: 'Namuna ma’lumotlar' },
        { path: 'queries/main.sql', language: 'sql', purpose: 'Analitik so‘rovlar' },
        { path: 'tests/verify.sql', language: 'sql', purpose: 'Ma’lumotlar yaxlitligi testlari' },
      ],
    };
  }
  if (l === 'typescript' || l === 'nodejs' || l === 'express') {
    return {
      stage1: [
        { path: 'package.json', language: 'json', purpose: 'NPM manifest' },
        { path: 'tsconfig.json', language: 'json', purpose: 'TypeScript konfiguratsiya' },
        { path: 'src/config/env.ts', language: 'typescript', purpose: 'Sozlamalar' },
        { path: 'src/types/models.ts', language: 'typescript', purpose: 'Tiplar va modellar' },
        { path: 'README.md', language: 'markdown', purpose: 'Hujjat' },
      ],
      stage2: [
        { path: 'src/services/coreService.ts', language: 'typescript', purpose: 'Asosiy xizmat' },
        { path: 'src/main.ts', language: 'typescript', purpose: 'Kirish nuqtasi' },
        { path: 'tests/core.test.ts', language: 'typescript', purpose: 'Birlik testlari' },
      ],
    };
  }
  return {
    stage1: [
      { path: 'README.md', language: 'markdown', purpose: 'Loyiha hujjati' },
      { path: 'requirements.txt', language: 'text', purpose: 'Kutubxonalar ro‘yxati' },
      { path: 'src/config/settings.py', language: 'python', purpose: 'Sozlamalar' },
      { path: 'src/models/entities.py', language: 'python', purpose: 'Maʼlumot modellari' },
      { path: 'src/utils/helpers.py', language: 'python', purpose: 'Yordamchilar' },
    ],
    stage2: [
      { path: 'src/services/core_service.py', language: 'python', purpose: 'Asosiy biznes mantiq' },
      { path: 'src/main.py', language: 'python', purpose: 'Kirish nuqtasi' },
      { path: 'tests/test_core.py', language: 'python', purpose: 'Birlik testlari' },
    ],
  };
}

function determineTargetFileRange(
  promptText: string,
  requirements: string,
  deepReasoning: boolean
): { minFiles: number; targetFiles: number; maxBatches: number } {
  const combined = `${promptText} ${requirements}`.toLowerCase();
  const explicitNumMatch = /\b(\d{2,3})\s*(?:ta\s*)?(?:fayl|file|modul)/i.exec(combined);
  if (explicitNumMatch) {
    const requested = Math.min(100, Math.max(16, Number(explicitNumMatch[1]) || 30));
    return {
      minFiles: Math.max(14, requested - 6),
      targetFiles: requested,
      maxBatches: Math.min(10, Math.max(2, Math.ceil(requested / 10))),
    };
  }
  const megaSignal =
    /\b(100|80|70|60|50|lovable|mukammal|katta\s*platforma|enterprise|to'liq\s*tizim|ekotizim|jonli\s*olam|3d\s*olam|3d\s*o'yin|rpg|simulyator)\b/i.test(
      combined
    );
  if (megaSignal || deepReasoning) {
    return { minFiles: 28, targetFiles: 46, maxBatches: 6 };
  }
  return { minFiles: 16, targetFiles: 24, maxBatches: 3 };
}

export async function runMultiStageProjectBuild(
  input: MultiStageBuildInput
): Promise<MultiStageBuildResult> {
  const {
    ai,
    title: initialTitle,
    projectType,
    languageHint = '',
    requirements,
    promptText,
    deepReasoning = true,
    existingFiles = [],
    isAborted,
    onStatus,
    onWorkflowStep,
    onBlueprint,
    onBatchStart,
    onFileWriting,
    onFileProgress,
  } = input;

  const combinedText = `${initialTitle} ${languageHint} ${requirements} ${promptText}`;
  const nonWebLangMatch =
    /\b(python|py|c\+\+|cpp|java|kotlin|csharp|c#|golang|go|rust|php|sql|bash|shell|swift|ruby|dart|fastapi|django|flask|pandas|numpy|cmake)\b/i.exec(
      `${languageHint} ${requirements} ${promptText}`
    );
  const rawLang = languageHint || (nonWebLangMatch ? nonWebLangMatch[1] : '');
  const resolvedLang = normalizeRequestedLang(rawLang);

  const nonWebSet = new Set([
    'python', 'cpp', 'c', 'java', 'kotlin', 'csharp', 'go', 'rust', 'php', 'sql',
    'bash', 'shell', 'swift', 'ruby', 'dart', 'fastapi', 'django', 'flask', 'pandas',
    'numpy', 'cmake', 'cli', 'backend', 'data',
  ]);
  const explicitWebFrontendSignal =
    /\b(html|veb[\s-]*sayt|sayt|brauzer|three\.?js|webgl|canvas|tailwind|css|react|next\.?js|frontend)\b/i.test(
      `${languageHint} ${requirements} ${promptText}`
    );
  const isRequestedNonWebLang = Boolean(resolvedLang && nonWebSet.has(resolvedLang));
  const isNonWebCodeProject =
    isRequestedNonWebLang && !explicitWebFrontendSignal
      ? true
      : ['code', 'backend', 'cli', 'data'].includes(projectType) && !explicitWebFrontendSignal;

  const is3DWorld =
    !isNonWebCodeProject &&
    /\b(3d|three\.?js|webgl|3-o'lcham|3 o'lcham|kosmos|labirint|poyga|jonli|olam|ekotizim|simulyator|world|o'yin|oyin|game|rpg|sandbox|kvest|shaharcha|planeta)\b/i.test(
      combinedText
    );

  // PATCH MODE when modifying existing project workspace
  if (existingFiles.length > 0) {
    onStatus?.('Mavjud loyiha arxitekturasi tahlil qilinmoqda...');
    onWorkflowStep?.(
      'project_gen',
      `Mavjud ${existingFiles.length} ta fayl yangilanmoqda`,
      'in_progress'
    );
    const patchPrompt = `MAVJUD LOYIHA (${initialTitle}) uchun qisman yangilash / kengaytirish rejimi.
SO'ROV: ${requirements}
QOIDALAR:
1. Mavjud fayl va papka tuzilmasini saqla.
2. So'ralgan o'zgarishga tegishli fayllarni va kerak bo'lsa yangi modullar/testlarni TO'LIQ yozib qaytar (100 faylgacha ruxsat).
3. Kodni qisqartirma ("// ... qolgan kod" taqiqlanadi).

MAVJUD FAYLLAR:
${existingFiles
  .slice(0, 60)
  .map((f) => `--- ${f.path} (${f.language}) ---\n${f.content.slice(0, 2600)}`)
  .join('\n\n')}`;

    let rawPatch = '';
    const scanState = {
      filesArrayStarted: false,
      scanPos: 0,
      emittedCount: 0,
      inString: false,
      escaped: false,
      braceDepth: 0,
      objStart: -1,
      lastWritingPath: '',
    };
    const mergedMap = new Map<string, BuiltProjectFile>();
    for (const ef of existingFiles.slice(0, 100)) {
      mergedMap.set(cleanFilePath(ef.path, 'file.txt'), ef);
    }

    try {
      const streamOut = await resilientGenerateContentStream(ai, {
        preferredModel: 'gemini-4-hydrogen',
        timeoutMs: 120_000,
        contents: [{ role: 'user', parts: [{ text: patchPrompt }] }],
        config: {
          maxOutputTokens: 65536,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              files: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: { type: Type.STRING },
                    language: { type: Type.STRING },
                    content: { type: Type.STRING },
                  },
                  required: ['path', 'language', 'content'],
                },
              },
            },
            required: ['title', 'summary', 'files'],
          },
        },
      });
      for await (const chunk of streamOut.stream) {
        if (isAborted?.()) break;
        const piece = chunk?.text || '';
        if (!piece) continue;
        rawPatch += piece;
        const { completed, currentlyWritingPath } = extractCompletedFilesIncremental(
          rawPatch,
          scanState,
          resolvedLang || 'javascript'
        );
        if (currentlyWritingPath) onFileWriting?.(currentlyWritingPath);
        for (const item of completed) {
          const built: BuiltProjectFile = {
            path: item.path,
            language: item.language,
            content: item.content,
            isEntry: item.path.toLowerCase() === 'index.html',
          };
          mergedMap.set(built.path, built);
          onFileProgress?.(built, mergedMap.size - 1, mergedMap.size);
        }
      }
    } catch {
      const fallback = await resilientGenerateContent(ai, {
        preferredModel: 'gemini-4-hydrogen',
        timeoutMs: 140_000,
        contents: [{ role: 'user', parts: [{ text: patchPrompt }] }],
        config: {
          maxOutputTokens: 65536,
          responseMimeType: 'application/json',
        },
      });
      rawPatch = String(fallback.response?.text || '{}');
      const parsedFallback = parseJsonFlexible(rawPatch);
      const list = Array.isArray(parsedFallback.files) ? parsedFallback.files : [];
      for (const item of list) {
        const p = cleanFilePath(item.path, 'src/updated.js');
        const built: BuiltProjectFile = {
          path: p,
          language: String(item.language || resolvedLang || 'javascript'),
          content: normalizeBuiltFileContent(String(item.content || '')),
          isEntry: p.toLowerCase() === 'index.html',
        };
        mergedMap.set(p, built);
        onFileProgress?.(built, mergedMap.size - 1, mergedMap.size);
      }
    }

    const parsedPatch = parseJsonFlexible(rawPatch);
    const finalFiles = Array.from(mergedMap.values()).slice(0, 100);
    const totalLines = finalFiles.reduce((s, f) => s + f.content.split('\n').length, 0);
    const testCount = finalFiles.filter((f) => /(^|\/)(tests?|__tests__)\/|test_|\.(test|spec)\./i.test(f.path)).length;
    onWorkflowStep?.('project_gen', `${finalFiles.length} ta fayl yangilandi (${totalLines} qator)`, 'done');
    return {
      title: String(parsedPatch.title || initialTitle),
      summary: String(parsedPatch.summary || 'Loyiha yangilandi.'),
      language: resolvedLang || projectType,
      projectType: isNonWebCodeProject ? resolvedLang || projectType : projectType,
      files: finalFiles,
      totalLines,
      testCount,
    };
  }

  // ==============================================================
  // FRESH CREATION: STAGE 1 (ARCHITECT BLUEPRINT UP TO 100 FILES)
  // ==============================================================
  const { minFiles, targetFiles, maxBatches } = determineTargetFileRange(
    promptText,
    requirements,
    deepReasoning
  );

  onStatus?.(`1-bosqich: Arxitektura xaritasi (${targetFiles} faylgacha) loyihalanmoqda...`);
  onWorkflowStep?.(
    'blueprint',
    `Loyiha arxitekturasi rejalashtirilmoqda (${targetFiles} ta fayl maqsad)`,
    'in_progress'
  );

  const threejsStandards = is3DWorld
    ? `3D JONLI OLAM (LOVABLE DARAJASI — HECH QACHON QOP-QORA BO'LMASIN!) TALABLARI:
- index.html va JS modullar zamonaviy ES Module (<script type="module">, import * as THREE from 'three'; import { OrbitControls } from 'three/addons/controls/OrbitControls.js'; import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';) ishlatsin! Bundler importmapni avtomatik ta'minlaydi.
- QOP-QORA EKRANNI OLDINI OLISH (MAJBURIY):
  1. Sahna foni hech qachon bo'sh/qora qolmasin: scene.background = new THREE.Color(0x87ceeb) (yoki kunduz/kecha gradient CanvasTexture osmon gumbazi + agar kosmos bo'lsa yulduzli osmon + yorqin tumanlik) va scene.fog = new THREE.FogExp2(...) o'rnat!
  2. Uch qatlamli yorug'lik ALBATTA bo'lsin: HemisphereLight(0xdbeafe, 0x3f6212, 1.15) + DirectionalLight(0xfffbeb, 2.2) + AmbientLight(0xffffff, 0.45) + PMREMGenerator RoomEnvironment (scene.environmentIntensity = 0.8).
  3. Canvas o'lchami: renderer.setSize(Math.max(window.innerWidth, 320), Math.max(window.innerHeight, 320)) va ResizeObserver / window.addEventListener('resize', ...) bilan ishlasin; HTML/CSS da canvas width:100vw; height:100vh; display:block bo'lsin.
  4. Darhol ishga tushish: if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start(); — chunki ES modullar deferred bo'ladi!
  5. Kamera doim yer sathi (groundHeightAt(x,z) + heightOffset) tepasida, asosiy sahnaga qaragan holda boshlansin va har kadrda renderer.render(scene, camera) chaqirilsin.
- QAT'IYAN TAQIQLANADI: tashqi .mp3, .wav, .hdr, .glb, .png URL lari (hamma tekstura procedural CanvasTexture/DataTexture va hamma audio src/audio/soundEngine.js da WebAudio API sintezida yozilsin).
- Kompozit 3D Obyektlar: Har bir qahramon, transport, daraxt va bino 3-12 qismli THREE.Group (ExtrudeGeometry/LatheGeometry/TubeGeometry) bo'lsin, bitta kubik yasama!
- Tirik Ekotizim: groundHeightAt(x,z) relyef funksiyasi, InstancedMesh daraxt/tosh/o't variatsiyasi, suv to'lqinlari, WASD/strelka bilan boshqariladigan qahramon, mustaqil AI NPC/jonzotlar va zarrachalar tizimi!
- HUD: Shaffof qora oyna (rgba(2,6,23,0.55) + backdrop-filter:blur(8px)), Oxanium/Plus Jakarta Sans shriftlar, tabulyar sonlar, ovoz tugmasi, pill-badge qutichalarsiz toza ko'rinish.`
    : '';

  const nonWebLanguageRule = isNonWebCodeProject
    ? `MAJBURIY TIL STANDARTI: Foydalanuvchi "${resolvedLang || projectType}" dasturlash tilini so'radi! BARCHA kod fayllari FAQAT ${(resolvedLang || projectType).toUpperCase()} tilida va uning haqiqiy ekotizimida yozilsin (masalan, .py / .cpp / .java / .kt / .rs / .go / .cs / .php / .sql). Web HTML/CSS yaratma!`
    : '';

  const verbatimUserRequest = String(promptText || requirements || initialTitle).trim();

  const architectPrompt = `Sen Senior Software Architect va 3D Graphics Lead muhandisisisan.
Quyidagi loyiha uşun TO'LIQ BOSQIÇMA-BOSQIÇ ARXITEKTURA XARITASINI (BLUEPRINT) tuz.

LOYIHA NOMI: ${initialTitle}
TURI / TIL: ${isNonWebCodeProject ? resolvedLang || projectType : is3DWorld ? 'web_3d (Three.js + WebAudio)' : projectType}
${nonWebLanguageRule}
FOYDALANUVÇINING ASLI SO'ROVI (HAR BIR DETALI BAJARILISHI ŞART!):
${verbatimUserRequest}

QO'ŞIMÇA TALABLAR:
${requirements}

MIQDOR VA PARTIYA QOIDASI:
- Kamida ${minFiles} ta, maqsad ${targetFiles} ta (maksimum 100 ta) ALOHIDA modulli fayl rejalashtir!
- Fayllarni 2 tadan ${maxBatches} tagaça mantiqiy PARTIYALARGA (batches) böl. Har bir partiyada 8–12 ta özaro boğliq fayl bölsin.
- Har bir loyihada ALBATTA:
  ${isNonWebCodeProject
    ? `* Konfiguratsiya fayllari (${resolvedLang} uşun haqiqiy manifest: requirements.txt / CMakeLists.txt / pom.xml / build.gradle.kts / Cargo.toml / go.mod / *.csproj / package.json)
  * Modulli papkalar (config/, models/, services/, engine/, utils/, cli/ yoki api/)
  * Asosiy kirish nuqtasi (main.*)
  * tests/ papkasida kamida 3–6 ta birlik/integratsiya test fayli
  * README.md (örnatish, işga tuşiriş va test buyruqlari bilan)`
    : `* index.html (barcha HUD elementlarining aniq id="..." atributlari bilan) va styles/ (tokens.css, layout.css, components.css, animations.css)
  * src/config/ (constants, presets, i18n) va src/utils/ (math, helpers, storage)
  * src/audio/soundEngine.js (WebAudio procedural SFX & ambient)
  ${is3DWorld ? '* src/world/ (terrain, lighting, atmosphere, sky, water, props)\n  * src/entities/ (player, npcs, wildlife, vehicles, particles, collectibles)\n  * src/engine/ (physics, loop, cameraRig, collision)' : '* src/services/ va src/state/ (store, actions, api)'}
  * src/components/ & src/ui/ (hud, controls, modals, panels)
  * src/main.js
  * tests/ papkasida kamida 2–4 ta modul testi (tests/core.test.js, tests/world.test.js va h.k.)
  * README.md`}
- "sharedContracts" maydonida barcha partiyalar qat'iy rioya qilişi kerak bölgan eksport nomlari, funksiya imzolari, index.html DOM id lari va holat kalitlarini aniq yozib ber!
- HEÇ QANDAY funksiya yoki sahna elementini "oddiy demo" qilib qisqartirma — foydalanuvçi söragan hamma narsani real amalga oşir!
${threejsStandards}`;

  let blueprintRaw: any = {};
  try {
    const archOut = await resilientGenerateContent(ai, {
      preferredModel: 'gemini-4-hydrogen',
      timeoutMs: 90_000,
      contents: [{ role: 'user', parts: [{ text: architectPrompt }] }],
      config: {
        maxOutputTokens: 24576,
        thinkingConfig: { thinkingLevel: deepReasoning ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            language: { type: Type.STRING },
            sharedContracts: { type: Type.STRING },
            batches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  stageLabel: { type: Type.STRING },
                  files: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        path: { type: Type.STRING },
                        language: { type: Type.STRING },
                        purpose: { type: Type.STRING },
                      },
                      required: ['path', 'language', 'purpose'],
                    },
                  },
                },
                required: ['stageLabel', 'files'],
              },
            },
          },
          required: ['title', 'summary', 'language', 'sharedContracts', 'batches'],
        },
      },
    });
    blueprintRaw = parseJsonFlexible(archOut.response?.text || '{}');
  } catch (err: any) {
    console.warn('[ProjectBuilderEngine] Architect fallback:', err?.message);
  }

  // Normalize & dedupe blueprint batches up to 100 files
  const seenPaths = new Set<string>();
  const normalizedBatches: BlueprintBatch[] = [];
  if (Array.isArray(blueprintRaw.batches)) {
    for (const b of blueprintRaw.batches) {
      const batchFiles: BlueprintPlannedFile[] = [];
      for (const f of Array.isArray(b.files) ? b.files : []) {
        if (seenPaths.size >= 100) break;
        const p = cleanFilePath(f.path, `src/mod_${seenPaths.size + 1}.js`);
        if (seenPaths.has(p)) continue;
        seenPaths.add(p);
        batchFiles.push({
          path: p,
          language: String(f.language || resolvedLang || 'javascript'),
          purpose: String(f.purpose || 'Module'),
        });
      }
      if (batchFiles.length > 0) {
        normalizedBatches.push({
          stageLabel: String(b.stageLabel || `Bosqich ${normalizedBatches.length + 1}`),
          files: batchFiles,
        });
      }
      if (seenPaths.size >= 100) break;
    }
  }

  // Fallback blueprint if architect returned empty
  if (normalizedBatches.length === 0) {
    const fallbackNonWeb = isNonWebCodeProject
      ? getNonWebFallbackBatches(resolvedLang || 'python')
      : null;
    normalizedBatches.push(
      {
        stageLabel: 'Asosiy konfiguratsiya, dizayn va yordamchi modullar',
        files: fallbackNonWeb
          ? fallbackNonWeb.stage1
          : [
              { path: 'index.html', language: 'html', purpose: 'Asosiy sahifa' },
              { path: 'styles/tokens.css', language: 'css', purpose: 'Rang va shrift tokenlari' },
              { path: 'styles/layout.css', language: 'css', purpose: 'Joylashtirish' },
              { path: 'styles/components.css', language: 'css', purpose: 'Komponentlar' },
              { path: 'src/config/constants.js', language: 'javascript', purpose: 'Konfiguratsiya' },
              { path: 'src/utils/math.js', language: 'javascript', purpose: 'Matematika' },
              { path: 'src/audio/soundEngine.js', language: 'javascript', purpose: 'WebAudio' },
            ],
      },
      {
        stageLabel: 'Asosiy dvigatel, komponentlar va testlar',
        files: fallbackNonWeb
          ? fallbackNonWeb.stage2
          : [
              { path: 'src/world/lighting.js', language: 'javascript', purpose: 'Yorug‘lik va sahna' },
              { path: 'src/entities/actors.js', language: 'javascript', purpose: 'Obyektlar va harakat' },
              { path: 'src/state/store.js', language: 'javascript', purpose: 'Holat boshqaruvi' },
              { path: 'src/ui/hud.js', language: 'javascript', purpose: 'Boshqaruv paneli' },
              { path: 'src/main.js', language: 'javascript', purpose: 'Ishga tushirish' },
              { path: 'tests/core.test.js', language: 'javascript', purpose: 'Birlik testlari' },
              { path: 'README.md', language: 'markdown', purpose: 'Qo‘llanma' },
            ],
      }
    );
  }

  const totalPlanned = normalizedBatches.reduce((sum, b) => sum + b.files.length, 0);
  const blueprint: ProjectBlueprint = {
    title: String(blueprintRaw.title || initialTitle).slice(0, 110),
    summary: String(blueprintRaw.summary || requirements).slice(0, 400),
    language: String(blueprintRaw.language || resolvedLang || (isNonWebCodeProject ? 'python' : 'web')),
    isWebProject: !isNonWebCodeProject,
    is3DWorld,
    sharedContracts: String(blueprintRaw.sharedContracts || ''),
    batches: normalizedBatches,
    totalPlannedFiles: totalPlanned,
  };

  onWorkflowStep?.(
    'blueprint',
    `Arxitektura tasdiqlandi: ${totalPlanned} ta fayl (${normalizedBatches.length} bosqich)`,
    'done'
  );
  onBlueprint?.(blueprint);

  // ==============================================================
  // STAGE 2: STREAMING BATCH-BY-BATCH CODE GENERATION (UP TO 100)
  // ==============================================================
  const allBuiltFiles: BuiltProjectFile[] = [];
  const builtMap = new Map<string, BuiltProjectFile>();

  for (let bIdx = 0; bIdx < normalizedBatches.length; bIdx++) {
    if (isAborted?.()) break;
    const batch = normalizedBatches[bIdx];
    const batchLabel = `${bIdx + 1}/${normalizedBatches.length}: ${batch.stageLabel}`;
    onBatchStart?.({
      batchIndex: bIdx,
      totalBatches: normalizedBatches.length,
      stageLabel: batch.stageLabel,
      plannedPaths: batch.files.map((f) => f.path),
    });
    onStatus?.(`${batchLabel} (${batch.files.length} fayl yozilmoqda)...`);
    onWorkflowStep?.('project_gen', batchLabel, 'in_progress');

    const priorManifest = summarizeExistingExports(allBuiltFiles);
    const batchPrompt = `LOYIHA: "${blueprint.title}" (${blueprint.language})
ASLI FOYDALANUVÇI TALABI:
${verbatimUserRequest}

BOSQICH: ${bIdx + 1} / ${normalizedBatches.length} — "${batch.stageLabel}"
UMUMIY SHARTNOMA (CONTRACTS):
${blueprint.sharedContracts}

AVVAL YOZILGAN FAYLLAR VA EKSPORTLAR:
${priorManifest || 'Hali yöq (bu birinçi partiya).'}

SHU BOSQIÇDA TÖLIQ YOZILIŞI KERAK BÖLGAN FAYLLAR (${batch.files.length} ta):
${batch.files.map((f, i) => `${i + 1}. ${f.path} (${f.language}) — ${f.purpose}`).join('\n')}

QAT'IY MUHANDISLIK QOIDALARI:
1. Yuqoridagi röyxatdagi HAR BIR FAYLNI özining aniq "path" nomi bilan TÖLIQ yoz!
2. Import va eksport nomlari AVVAL YOZILGAN FAYLLAR va UMUMIY SHARTNOMA bilan 100% mos bölsin.
3. KODNI HEÇ QACHON QISQARTIRMA ("// ... qolgan kod", "# TODO", "pass" QAT'IYAN TAQIQLANADI). Har bir fayl real, xatosiz va işlaydigan kod bölsin! Foydalanuvçi söragan hamma narsani huddi özidek mukammal bajar!
4. ${is3DWorld ? threejsStandards : isNonWebCodeProject ? `Haqiqiy ${blueprint.language} standartlari va toza testlar bilan yoz.` : 'Zamonaviy ES modullar, toza Google Fonts, 60-30-10 ranglar, pill-badgelarsiz va karta-ichida-kartasiz senior dizayn.'}`;

    const scanState = {
      filesArrayStarted: false,
      scanPos: 0,
      emittedCount: 0,
      inString: false,
      escaped: false,
      braceDepth: 0,
      objStart: -1,
      lastWritingPath: '',
    };
    let batchRaw = '';
    const batchCompleted: BuiltProjectFile[] = [];

    try {
      const streamOut = await resilientGenerateContentStream(ai, {
        preferredModel: 'gemini-4-hydrogen',
        timeoutMs: 135_000,
        contents: [{ role: 'user', parts: [{ text: batchPrompt }] }],
        config: {
          systemInstruction:
            "Sen senior arxitektor va 3D/full-stack muhandisisan. Berilgan partiyadagi har bir faylni to'liq, sintaksisi toza va boshqa modullar bilan 100% mos holda JSON formatida chiqarasan. Kodni hech qachon qisqartirma.",
          maxOutputTokens: 65536,
          thinkingConfig: {
            thinkingLevel: deepReasoning ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              files: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: { type: Type.STRING },
                    language: { type: Type.STRING },
                    content: { type: Type.STRING },
                  },
                  required: ['path', 'language', 'content'],
                },
              },
            },
            required: ['files'],
          },
        },
      });

      for await (const chunk of streamOut.stream) {
        if (isAborted?.()) break;
        const piece = chunk?.text || '';
        if (!piece) continue;
        batchRaw += piece;

        const { completed, currentlyWritingPath } = extractCompletedFilesIncremental(
          batchRaw,
          scanState,
          blueprint.language
        );

        if (currentlyWritingPath) {
          onFileWriting?.(currentlyWritingPath);
          onStatus?.(`Yozilmoqda: ${currentlyWritingPath}`);
        }

        for (const item of completed) {
          if (builtMap.size >= 100) break;
          const fileObj: BuiltProjectFile = {
            path: item.path,
            language: item.language,
            content: item.content,
            isEntry: isCanonicalEntryPath(item.path, isNonWebCodeProject),
          };
          builtMap.set(fileObj.path, fileObj);
          batchCompleted.push(fileObj);
          const allNow = Array.from(builtMap.values());
          allBuiltFiles.length = 0;
          allBuiltFiles.push(...allNow);
          onFileProgress?.(fileObj, allBuiltFiles.length - 1, totalPlanned);
        }
      }
    } catch (streamErr: any) {
      console.warn(`[ProjectBuilderEngine] Batch ${bIdx + 1} stream fallback:`, streamErr?.message);
    }

    // Non-stream safety fallback if batch produced 0 files via stream
    if (batchCompleted.length === 0 && !isAborted?.()) {
      try {
        const resOut = await resilientGenerateContent(ai, {
          preferredModel: 'gemini-4-hydrogen',
          timeoutMs: 140_000,
          contents: [{ role: 'user', parts: [{ text: batchPrompt }] }],
          config: {
            maxOutputTokens: 65536,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                files: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      path: { type: Type.STRING },
                      language: { type: Type.STRING },
                      content: { type: Type.STRING },
                    },
                    required: ['path', 'language', 'content'],
                  },
                },
              },
              required: ['files'],
            },
          },
        });
        const parsed = parseJsonFlexible(resOut.response?.text || '{}');
        const list = Array.isArray(parsed.files) ? parsed.files : [];
        for (const item of list) {
          if (builtMap.size >= 100) break;
          const p = cleanFilePath(item.path, `src/batch_${bIdx + 1}_${builtMap.size + 1}.txt`);
          const fileObj: BuiltProjectFile = {
            path: p,
            language: String(item.language || blueprint.language),
            content: normalizeBuiltFileContent(String(item.content || '')),
            isEntry: isCanonicalEntryPath(p, isNonWebCodeProject),
          };
          builtMap.set(p, fileObj);
          batchCompleted.push(fileObj);
          const allNow = Array.from(builtMap.values());
          allBuiltFiles.length = 0;
          allBuiltFiles.push(...allNow);
          onFileProgress?.(fileObj, allBuiltFiles.length - 1, totalPlanned);
        }
      } catch (fbErr: any) {
        console.warn(`[ProjectBuilderEngine] Batch ${bIdx + 1} non-stream failed:`, fbErr?.message);
      }
    }
  }

  // Final normalization and guarantee entry/test visibility
  const finalFiles = Array.from(builtMap.values()).slice(0, 100);
  if (finalFiles.length > 0 && !finalFiles.some((f) => f.isEntry)) {
    const entryIdx = finalFiles.findIndex((f) =>
      isNonWebCodeProject
        ? /(main|app|index|program|server)\./i.test(f.path)
        : f.path.toLowerCase() === 'index.html'
    );
    finalFiles[entryIdx >= 0 ? entryIdx : 0].isEntry = true;
  }

  const totalLines = finalFiles.reduce(
    (sum, f) => sum + String(f.content || '').split('\n').length,
    0
  );
  const testCount = finalFiles.filter((f) =>
    /(^|\/)(tests?|__tests__|spec)\/|test_|\.(test|spec)\./i.test(f.path)
  ).length;

  onWorkflowStep?.(
    'project_gen',
    `${finalFiles.length} ta fayl yozildi · ${totalLines} qator kod · ${testCount} test fayli`,
    finalFiles.length > 0 ? 'done' : 'error',
    finalFiles.slice(0, 20).map((f) => f.path).join(', ')
  );

  return {
    title: blueprint.title,
    summary: blueprint.summary,
    language: blueprint.language,
    projectType: isNonWebCodeProject
      ? blueprint.language
      : is3DWorld
      ? 'web_3d'
      : projectType,
    files: finalFiles,
    totalLines,
    testCount,
    blueprint,
  };
}
