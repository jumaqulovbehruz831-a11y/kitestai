export interface BundleableProjectFile {
  path: string;
  language: string;
  content: string;
  isEntry?: boolean;
}

export interface DetectedLanguageWorkbench {
  languageId: string;
  languageLabel: string;
  installCmd: string;
  runCmd: string;
  testCmd: string;
}

function normalizePath(rawPath: string): string {
  const parts = String(rawPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

function resolveRelativePath(fromFilePath: string, spec: string): string {
  if (!spec.startsWith('.')) return normalizePath(spec);
  const fromDir = fromFilePath.includes('/')
    ? fromFilePath.slice(0, fromFilePath.lastIndexOf('/'))
    : '';
  return normalizePath(fromDir ? `${fromDir}/${spec}` : spec);
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cssSortWeight(path: string): number {
  const p = path.toLowerCase();
  if (/(token|variable|theme|reset|base|root)/.test(p)) return 0;
  if (/(layout|grid|shell|typography)/.test(p)) return 1;
  if (/(component|card|modal|table|nav|button|form|section|hud)/.test(p)) return 2;
  if (/(style|main|app|index)/.test(p)) return 3;
  return 2;
}

function jsSortWeight(path: string): number {
  const p = path.toLowerCase();
  if (/(config|constant|data|seed|mock|type|schema|preset|i18n)/.test(p)) return 0;
  if (/(util|helper|format|math|valid|storage|dom|noise)/.test(p)) return 1;
  if (/(audio|sound|service|api|engine|physics|render|shader|lighting|atmosphere|terrain)/.test(p))
    return 2;
  if (/(entit|player|npc|ecosystem|particle|world|state|store|context|model|router)/.test(p))
    return 3;
  if (/(component|widget|modal|drawer|view|page|panel|chart|hud|nav|ui)/.test(p)) return 4;
  if (/(main\.(js|mjs|ts)|app\.(js|mjs|ts)|index\.(js|mjs|ts)|bootstrap\.(js|mjs|ts))$/.test(p))
    return 6;
  return 5;
}

function isScriptFile(f: BundleableProjectFile): boolean {
  const p = f.path.toLowerCase();
  const l = String(f.language || '').toLowerCase();
  if (/(^|\/)(tests?|__tests__|spec)\//i.test(p) || /\.(test|spec)\.[a-z]+$/i.test(p)) {
    return false;
  }
  return (
    p.endsWith('.js') ||
    p.endsWith('.mjs') ||
    p.endsWith('.ts') ||
    l === 'javascript' ||
    l === 'js' ||
    l === 'typescript' ||
    l === 'ts'
  );
}

function hasEsModuleSyntax(code: string): boolean {
  return /(?:^|\n)\s*(?:import\s+(?:[\s\S]*?from\s+)?['"][^'"]+['"]|export\s+(?:default\s+|function\s+|async\s+function\s+|class\s+|const\s+|let\s+|var\s+|\{|\*))/.test(
    code
  );
}

function stripBasicTypeScriptTypes(code: string, filePath: string): string {
  if (!filePath.toLowerCase().endsWith('.ts') && !filePath.toLowerCase().endsWith('.tsx')) {
    return code;
  }
  return code
    .replace(/(^|\n)\s*import\s+type\s+[^\n;]*from\s+['"][^'"]+['"]\s*;?/g, '$1')
    .replace(/(^|\n)\s*export\s+(?:interface|type)\s+\w+[\s\S]*?(?:\n\}|;)/g, '$1')
    .replace(/(^|\n)\s*(?:interface|type)\s+\w+\s*(?:=\s*[^\n;]*;|\{[\s\S]*?\n\})/g, '$1')
    .replace(/\b(private|public|protected|readonly)\s+/g, '')
    .replace(/:\s*(?:string|number|boolean|any|unknown|void|never|object)\b(?=[,)=;\n])/g, '');
}

function rewriteLocalEsImports(
  code: string,
  filePath: string,
  allModulePaths: Set<string>
): string {
  const resolveLocal = (spec: string): string | null => {
    if (!spec.startsWith('./') && !spec.startsWith('../') && !spec.startsWith('/')) {
      return null;
    }
    const resolved = spec.startsWith('/')
      ? normalizePath(spec)
      : resolveRelativePath(filePath, spec);
    const candidates = [
      resolved,
      `${resolved}.js`,
      `${resolved}.mjs`,
      `${resolved}.ts`,
      `${resolved}.jsx`,
      `${resolved}.tsx`,
      `${resolved}.json`,
      `${resolved}/index.js`,
      `${resolved}/index.mjs`,
      `${resolved}/index.ts`,
    ];
    for (const c of candidates) {
      if (allModulePaths.has(c)) {
        return `@kitest/${c}`;
      }
    }
    return null;
  };

  let out = stripBasicTypeScriptTypes(code, filePath);

  // 1. Rewrite `import ... from '...'` and `export ... from '...'` on the same statement without crossing semicolons
  out = out.replace(
    /((?:import|export)\s+(?:type\s+)?(?:\*\s*(?:as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\}|[A-Za-z_$][\w$]*(?:\s*,\s*(?:\{[^}]*\}|\*\s*as\s+[A-Za-z_$][\w$]*))?)\s+from\s+)(['"])([^'"]+)\2/g,
    (full, prefix, quote, spec) => {
      const mapped = resolveLocal(spec);
      if (mapped) return `${prefix}${quote}${mapped}${quote}`;
      return full;
    }
  );

  // 2. Rewrite side-effect `import './foo.js'` cleanly
  out = out.replace(
    /((?:^|[;\n])\s*import\s+)(['"])([^'"]+)\2/gm,
    (full, prefix, quote, spec) => {
      const mapped = resolveLocal(spec);
      if (mapped) return `${prefix}${quote}${mapped}${quote}`;
      return full;
    }
  );

  // 3. Rewrite dynamic `import('./foo.js')`
  out = out.replace(
    /(import\s*\(\s*)(['"])([^'"]+)\2(\s*\))/g,
    (full, p1, quote, spec, p2) => {
      const mapped = resolveLocal(spec);
      if (mapped) return `${p1}${quote}${mapped}${quote}${p2}`;
      return full;
    }
  );

  return out;
}

export function countDistinctFolders(files: BundleableProjectFile[]): number {
  const folders = new Set<string>();
  for (const f of files) {
    const clean = normalizePath(f.path);
    const parts = clean.split('/');
    for (let i = 1; i < parts.length; i++) {
      folders.add(parts.slice(0, i).join('/'));
    }
  }
  return folders.size;
}

export function extractTestFiles(files: BundleableProjectFile[]): BundleableProjectFile[] {
  return (Array.isArray(files) ? files : []).filter((f) => {
    const p = normalizePath(f.path).toLowerCase();
    return (
      p.startsWith('tests/') ||
      p.startsWith('test/') ||
      p.includes('/__tests__/') ||
      /\/test_[^/]+$/.test(p) ||
      /^test_[^/]+$/.test(p) ||
      /\.(test|spec)\.[a-z0-9]+$/.test(p)
    );
  });
}

export function isWebRunnableProject(files: BundleableProjectFile[]): boolean {
  const list = Array.isArray(files) ? files : [];
  return list.some((f) => {
    const p = normalizePath(f.path).toLowerCase();
    const l = String(f.language || '').toLowerCase();
    return p === 'index.html' || p.endsWith('.html') || l === 'html';
  });
}

export function detectPrimaryLanguageAndCommands(
  files: BundleableProjectFile[],
  projectTypeHint = ''
): DetectedLanguageWorkbench {
  const paths = (files || []).map((f) => normalizePath(f.path).toLowerCase());
  const hint = projectTypeHint.toLowerCase();

  if (paths.some((p) => p.endsWith('.py')) || hint.includes('python')) {
    const entry = paths.find((p) => /(main|app|run|cli)\.py$/.test(p)) || 'src/main.py';
    return {
      languageId: 'python',
      languageLabel: 'Python 3',
      installCmd: paths.includes('requirements.txt')
        ? 'pip install -r requirements.txt'
        : 'python -m venv .venv && source .venv/bin/activate',
      runCmd: `python ${entry}`,
      testCmd: 'pytest -v',
    };
  }
  if (paths.some((p) => p.endsWith('.cpp') || p.endsWith('.hpp') || p === 'cmakelists.txt') || hint.includes('cpp') || hint.includes('c++')) {
    return {
      languageId: 'cpp',
      languageLabel: 'C++20 / CMake',
      installCmd: 'cmake -B build -DCMAKE_BUILD_TYPE=Release',
      runCmd: 'cmake --build build && ./build/app',
      testCmd: 'ctest --test-dir build --output-on-failure',
    };
  }
  if (paths.some((p) => p.endsWith('.rs') || p === 'cargo.toml') || hint.includes('rust')) {
    return {
      languageId: 'rust',
      languageLabel: 'Rust / Cargo',
      installCmd: 'cargo fetch',
      runCmd: 'cargo run --release',
      testCmd: 'cargo test',
    };
  }
  if (paths.some((p) => p.endsWith('.go') || p === 'go.mod') || /\bgo\b|golang/.test(hint)) {
    return {
      languageId: 'go',
      languageLabel: 'Go',
      installCmd: 'go mod tidy',
      runCmd: 'go run ./cmd/app || go run .',
      testCmd: 'go test -v ./...',
    };
  }
  if (paths.some((p) => p.endsWith('.java') || p === 'pom.xml' || p === 'build.gradle') || hint.includes('java')) {
    return {
      languageId: 'java',
      languageLabel: 'Java',
      installCmd: paths.includes('pom.xml') ? 'mvn dependency:resolve' : './gradlew dependencies',
      runCmd: paths.includes('pom.xml') ? 'mvn exec:java' : './gradlew run',
      testCmd: paths.includes('pom.xml') ? 'mvn test' : './gradlew test',
    };
  }
  if (paths.some((p) => p.endsWith('.kt') || p.endsWith('.kts')) || hint.includes('kotlin')) {
    return {
      languageId: 'kotlin',
      languageLabel: 'Kotlin / Gradle',
      installCmd: './gradlew build',
      runCmd: './gradlew run',
      testCmd: './gradlew test',
    };
  }
  if (paths.some((p) => p.endsWith('.php') || p === 'composer.json') || hint.includes('php')) {
    return {
      languageId: 'php',
      languageLabel: 'PHP 8',
      installCmd: 'composer install',
      runCmd: 'php -S localhost:8000 -t public',
      testCmd: 'vendor/bin/phpunit',
    };
  }
  if (paths.some((p) => p.endsWith('.sql')) && !paths.some((p) => p.endsWith('.ts') || p.endsWith('.js'))) {
    return {
      languageId: 'sql',
      languageLabel: 'SQL / PostgreSQL',
      installCmd: 'psql "$DATABASE_URL" -f schema.sql',
      runCmd: 'psql "$DATABASE_URL" -f queries/main.sql',
      testCmd: 'psql "$DATABASE_URL" -f tests/verify.sql',
    };
  }
  if (paths.some((p) => p.endsWith('.cs') || p.endsWith('.csproj')) || hint.includes('csharp') || hint.includes('c#')) {
    return {
      languageId: 'csharp',
      languageLabel: 'C# / .NET',
      installCmd: 'dotnet restore',
      runCmd: 'dotnet run',
      testCmd: 'dotnet test',
    };
  }
  if (paths.some((p) => p.endsWith('.swift')) || hint.includes('swift')) {
    return {
      languageId: 'swift',
      languageLabel: 'Swift / SPM',
      installCmd: 'swift package resolve',
      runCmd: 'swift run',
      testCmd: 'swift test',
    };
  }
  if (paths.some((p) => p.endsWith('.rb') || p === 'gemfile') || hint.includes('ruby')) {
    return {
      languageId: 'ruby',
      languageLabel: 'Ruby',
      installCmd: 'bundle install',
      runCmd: 'ruby src/main.rb',
      testCmd: 'bundle exec rspec',
    };
  }
  if (paths.some((p) => p.endsWith('.dart') || p === 'pubspec.yaml') || hint.includes('dart') || hint.includes('flutter')) {
    return {
      languageId: 'dart',
      languageLabel: 'Dart / Flutter',
      installCmd: 'dart pub get',
      runCmd: 'dart run bin/main.dart',
      testCmd: 'dart test',
    };
  }
  if (paths.some((p) => p.endsWith('.ts') || p.endsWith('.tsx') || p === 'package.json')) {
    return {
      languageId: 'typescript',
      languageLabel: 'TypeScript / Node.js',
      installCmd: 'npm install',
      runCmd: 'npm run dev || npx tsx src/main.ts',
      testCmd: 'npm test',
    };
  }
  return {
    languageId: 'web',
    languageLabel: 'Web / ES Modules',
    installCmd: 'npx serve .',
    runCmd: 'index.html (Brauzerda Jonli)',
    testCmd: extractTestFiles(files).length > 0 ? 'node --test tests/*' : 'Previewda tekshirilgan',
  };
}

export function bundleProjectFilesToHtml(
  rawFiles: BundleableProjectFile[],
  title: string,
  options?: { includeBridge?: boolean; projectType?: string }
): string {
  const files = (Array.isArray(rawFiles) ? rawFiles : []).map((f) => ({
    ...f,
    path: normalizePath(f.path),
  }));

  const htmlFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html') || f.language.toLowerCase() === 'html');

  const cssFiles = files
    .filter((f) => f.path.toLowerCase().endsWith('.css') || f.language.toLowerCase() === 'css')
    .sort((a, b) => cssSortWeight(a.path) - cssSortWeight(b.path));

  const jsonFiles = files.filter(
    (f) => f.path.toLowerCase().endsWith('.json') || f.language.toLowerCase() === 'json'
  );

  const rawJsFiles = files.filter(isScriptFile);

  const bridgeScript = options?.includeBridge
    ? `<script>
(function(){
  const post = (type, payload) => {
    try { window.parent.postMessage({ source: 'kitest-ai-preview', type, payload }, '*'); } catch {}
  };
  const origLog = console.log;
  const origWarn = console.warn;
  const origErr = console.error;
  console.log = function(){ post('log', Array.from(arguments).map(String).join(' ')); origLog.apply(console, arguments); };
  console.warn = function(){ post('log', '[WARN] ' + Array.from(arguments).map(String).join(' ')); origWarn.apply(console, arguments); };
  console.error = function(){ post('error', Array.from(arguments).map(String).join(' ')); origErr.apply(console, arguments); };
  window.addEventListener('error', function(ev){
    post('runtime_error', (ev.message || 'Runtime Error') + (ev.lineno ? ' (Line ' + ev.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function(ev){
    const msg = ev.reason && (ev.reason.message || String(ev.reason)) || 'Unhandled Promise Rejection';
    post('runtime_error', msg);
  });
})();
</script>`
    : '';

  if (htmlFile) {
    let html = htmlFile.content || '';

    // Respect explicit local <script src="..."> ordering from index.html
    const htmlScriptOrder: string[] = [];
    const scriptSrcRegex = /<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*><\/script>/gi;
    let m: RegExpExecArray | null;
    while ((m = scriptSrcRegex.exec(html)) !== null) {
      const src = m[1].trim();
      if (!/^(https?:)?\/\//i.test(src) && !src.startsWith('data:')) {
        htmlScriptOrder.push(normalizePath(src));
      }
    }

    const orderedJsFiles = [...rawJsFiles].sort((a, b) => {
      const idxA = htmlScriptOrder.indexOf(a.path);
      const idxB = htmlScriptOrder.indexOf(b.path);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return jsSortWeight(a.path) - jsSortWeight(b.path);
    });

    // Preserve existing <script type="importmap"> if AI already included one, then strip to merge
    let mergedImportMap: Record<string, string> = {
      three: 'https://esm.sh/three@0.170.0',
      'three/': 'https://esm.sh/three@0.170.0/',
      'three/addons/': 'https://esm.sh/three@0.170.0/examples/jsm/',
      'three/examples/jsm/': 'https://esm.sh/three@0.170.0/examples/jsm/',
      lucide: 'https://esm.sh/lucide@0.468.0',
      'chart.js': 'https://esm.sh/chart.js@4.4.7/auto',
      'canvas-confetti': 'https://esm.sh/canvas-confetti@1.9.3',
    };

    html = html.replace(
      /<script\b[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/gi,
      (_, jsonBody) => {
        try {
          const parsed = JSON.parse(String(jsonBody || '{}'));
          if (parsed?.imports && typeof parsed.imports === 'object') {
            mergedImportMap = { ...mergedImportMap, ...parsed.imports };
          }
        } catch {}
        return '';
      }
    );

    // Strip local relative CSS/JS tags while keeping external CDN scripts/styles
    html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi, (tag, href) => {
      const h = String(href || '').trim();
      if (/^(https?:)?\/\//i.test(h) || h.startsWith('data:')) return tag;
      if (h.toLowerCase().endsWith('.css')) return '';
      return tag;
    });

    html = html.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*><\/script>/gi, (tag, src) => {
      const s = String(src || '').trim();
      if (/^(https?:)?\/\//i.test(s) || s.startsWith('data:')) return tag;
      return '';
    });

    const cssCode = cssFiles
      .map((f) => `/* === ${f.path} === */\n${f.content}`)
      .join('\n\n');

    const virtualFilesBootstrap =
      jsonFiles.length > 0
        ? `window.__KITEST_FILES__ = ${JSON.stringify(
            Object.fromEntries(
              jsonFiles.map((jf) => {
                try {
                  return [jf.path, JSON.parse(jf.content)];
                } catch {
                  return [jf.path, jf.content];
                }
              })
            )
          ).replace(/<\//g, '<\\/')};`
        : '';

    const usesEsModules =
      orderedJsFiles.some((f) => hasEsModuleSyntax(f.content)) ||
      /<script\b[^>]*type=["']module["'][^>]*>/i.test(html);

    let importMapBlock = '';
    let jsBlock = '';

    if (orderedJsFiles.length > 0) {
      if (usesEsModules) {
        const allModulePaths = new Set<string>([
          ...orderedJsFiles.map((f) => f.path),
          ...jsonFiles.map((f) => f.path),
        ]);

        // Map every local JS/TS/JSON module as a data:text/javascript module under @kitest/<path>
        for (const jf of jsonFiles) {
          let serializedJson = '{}';
          try {
            serializedJson = JSON.stringify(JSON.parse(jf.content));
          } catch {
            serializedJson = JSON.stringify(jf.content);
          }
          const modCode = `export default ${serializedJson};`;
          mergedImportMap[`@kitest/${jf.path}`] = `data:text/javascript;charset=utf-8,${encodeURIComponent(modCode)}`;
        }

        for (const jsf of orderedJsFiles) {
          const rewritten = rewriteLocalEsImports(jsf.content, jsf.path, allModulePaths);
          mergedImportMap[`@kitest/${jsf.path}`] = `data:text/javascript;charset=utf-8,${encodeURIComponent(rewritten)}`;
        }

        // Rewrite any local ES imports inside inline <script type="module"> blocks in index.html
        let htmlAlreadyImportsEntry = false;
        html = html.replace(
          /<script\b([^>]*)type=["']module["']([^>]*)>([\s\S]*?)<\/script>/gi,
          (full, a1, a2, body) => {
            if (!body || !String(body).trim()) return full;
            const rewrittenInline = rewriteLocalEsImports(String(body), 'index.html', allModulePaths);
            if (rewrittenInline.includes('@kitest/')) {
              htmlAlreadyImportsEntry = true;
            }
            return `<script${a1}type="module"${a2}>${rewrittenInline}</script>`;
          }
        );

        const lastHtmlScriptPath =
          htmlScriptOrder.length > 0 ? htmlScriptOrder[htmlScriptOrder.length - 1] : '';
        const entryFile =
          (lastHtmlScriptPath && orderedJsFiles.find((f) => f.path === lastHtmlScriptPath)) ||
          orderedJsFiles.find((f) =>
            /(^|\/)(main|app|index|bootstrap|game|world|engine)\.(js|mjs|ts)$/i.test(f.path)
          ) ||
          orderedJsFiles.find(
            (f) => f.isEntry && !/(config|constant|token|util|math|helper|type|preset)/i.test(f.path)
          ) ||
          orderedJsFiles[orderedJsFiles.length - 1];

        importMapBlock = `<script type="importmap">\n${JSON.stringify({ imports: mergedImportMap }, null, 2).replace(/<\//g, '<\\/')}\n</script>`;

        const entryRunner = htmlAlreadyImportsEntry
          ? ''
          : `<script type="module">
import(${JSON.stringify(`@kitest/${entryFile.path}`)})
  .then((mod) => {
    window.__KITEST_ENTRY__ = mod;
    try { window.dispatchEvent(new Event('resize')); } catch {}
  })
  .catch((err) => {
    console.error('[KITEST Bundle Entry Error]', err);
    try { window.parent.postMessage({ source: 'kitest-ai-preview', type: 'runtime_error', payload: String(err?.message || err) }, '*'); } catch {}
    var banner = document.getElementById('__kitest_bundle_err__');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = '__kitest_bundle_err__';
      banner.style.cssText = 'position:fixed;bottom:14px;left:14px;right:14px;z-index:99999;background:rgba(127,29,29,0.94);color:#fef2f2;padding:12px 14px;border-radius:10px;font:12px/1.4 monospace;border:1px solid rgba(248,113,113,0.45);';
      document.body.appendChild(banner);
    }
    banner.textContent = 'Preview Runtime Error (' + ${JSON.stringify(entryFile.path)} + '): ' + (err && err.message ? err.message : String(err));
  });
</script>`;

        jsBlock = `${virtualFilesBootstrap ? `<script>\n${virtualFilesBootstrap}\n</script>\n` : ''}${entryRunner}`;
      } else {
        const combinedJs = orderedJsFiles
          .map((f) => `/* === ${f.path} === */\n${stripBasicTypeScriptTypes(f.content, f.path)}`)
          .join('\n\n');
        jsBlock = `<script>\n${virtualFilesBootstrap}\n${combinedJs}\n</script>`;
      }
    } else if (virtualFilesBootstrap || Object.keys(mergedImportMap).length > 0) {
      importMapBlock = `<script type="importmap">\n${JSON.stringify({ imports: mergedImportMap }, null, 2).replace(/<\//g, '<\\/')}\n</script>`;
      if (virtualFilesBootstrap) {
        jsBlock = `<script>\n${virtualFilesBootstrap}\n</script>`;
      }
    }

    // Ensure non-zero full-viewport baseline so <canvas> scenes never render 0x0 or pitch-black unstyled container
    const canvasViewportReset =
      /<canvas/i.test(html) || /three/i.test(html)
        ? `<style data-kitest-viewport-reset>html, body { width: 100%; height: 100%; margin: 0; padding: 0; background: #0f172a; overflow: hidden; } canvas { display: block; width: 100%; height: 100%; }</style>`
        : '';

    // Inject bridge + importmap at top of <head> BEFORE any module scripts run
    const headPrefix = [bridgeScript, importMapBlock, canvasViewportReset].filter(Boolean).join('\n');
    if (headPrefix) {
      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (match) => `${match}\n${headPrefix}`);
      } else {
        html = `${headPrefix}\n${html}`;
      }
    }

    if (cssCode) {
      const styleBlock = `<style>\n${cssCode}\n</style>`;
      html = /<\/head>/i.test(html)
        ? html.replace(/<\/head>/i, `${styleBlock}\n</head>`)
        : `${styleBlock}\n${html}`;
    }

    if (jsBlock) {
      html = /<\/body>/i.test(html)
        ? html.replace(/<\/body>/i, `${jsBlock}\n</body>`)
        : `${html}\n${jsBlock}`;
    }

    return html;
  }

  // Non-web multi-language Engineering Workbench Preview (Architecture + Tests + Run Commands)
  const meta = detectPrimaryLanguageAndCommands(files, options?.projectType);
  const testFiles = extractTestFiles(files);
  const folderCount = countDistinctFolders(files);
  const readmeFile = files.find((f) => f.path.toLowerCase() === 'readme.md');
  const totalLines = files.reduce((s, f) => s + String(f.content || '').split('\n').length, 0);

  const testCards =
    testFiles.length > 0
      ? testFiles
          .slice(0, 12)
          .map(
            (tf) => `<div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:12px;">
              <div style="font-family:monospace;font-size:12px;color:#34d399;font-weight:700;margin-bottom:6px;">✓ ${escapeHtml(tf.path)} · ${tf.content.split('\n').length} qator</div>
              <pre style="margin:0;max-height:140px;overflow:auto;font-size:11px;color:#cbd5e1;white-space:pre;">${escapeHtml(tf.content.slice(0, 1200))}</pre>
            </div>`
          )
          .join('')
      : `<div style="color:#94a3b8;font-size:12px;">Test fayllari Kod / Testlar bo'limida ko'rsatiladi.</div>`;

  const fileRows = files
    .slice(0, 18)
    .map(
      (f) => `<div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:12px;margin-bottom:10px;">
        <div style="font-family:monospace;font-size:12px;color:#38bdf8;margin-bottom:6px;">${escapeHtml(f.path)} · ${escapeHtml(f.language)} · ${f.content.split('\n').length} qator</div>
        <pre style="margin:0;max-height:180px;overflow:auto;font-size:11.5px;color:#e2e8f0;white-space:pre;">${escapeHtml(f.content.slice(0, 2000))}</pre>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html><html lang="uz"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />${bridgeScript}<title>${escapeHtml(title)}</title></head>
  <body style="margin:0;padding:24px;font-family:'Plus Jakarta Sans',system-ui,sans-serif;background:#020617;color:#f8fafc;line-height:1.5;">
    <div style="max-width:960px;margin:0 auto;">
      <div style="border-bottom:1px solid #1e293b;padding-bottom:16px;margin-bottom:20px;">
        <div style="font-size:12px;color:#38bdf8;font-family:monospace;margin-bottom:6px;">${escapeHtml(meta.languageLabel)} · ${files.length} fayl · ${folderCount} papka · ${testFiles.length} test · ${totalLines} qator kod</div>
        <h1 style="margin:0;font-size:22px;font-weight:800;">${escapeHtml(title)}</h1>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:20px;">
        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:12px;">
          <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">1. O'rnatish</div>
          <code style="font-family:monospace;font-size:12px;color:#38bdf8;">${escapeHtml(meta.installCmd)}</code>
        </div>
        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:12px;">
          <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">2. Ishga tushirish</div>
          <code style="font-family:monospace;font-size:12px;color:#f8fafc;">${escapeHtml(meta.runCmd)}</code>
        </div>
        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:12px;">
          <div style="font-size:11px;color:#94a3b8;margin-bottom:4px;">3. Testlarni tekshirish</div>
          <code style="font-family:monospace;font-size:12px;color:#34d399;">${escapeHtml(meta.testCmd)}</code>
        </div>
      </div>

      ${readmeFile ? `<div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:14px;margin-bottom:20px;"><div style="font-size:12px;font-weight:700;color:#e2e8f0;margin-bottom:6px;">README.md</div><pre style="margin:0;white-space:pre-wrap;font-family:inherit;font-size:12.5px;color:#cbd5e1;">${escapeHtml(readmeFile.content.slice(0, 1800))}</pre></div>` : ''}

      <h2 style="font-size:14px;font-weight:700;color:#34d399;margin:0 0 10px;">Avtomatik Testlar (${testFiles.length})</h2>
      <div style="display:grid;grid-template-columns:1fr;gap:10px;margin-bottom:22px;">${testCards}</div>

      <h2 style="font-size:14px;font-weight:700;color:#cbd5e1;margin:0 0 10px;">Asosiy Modullar (${Math.min(files.length, 18)} / ${files.length})</h2>
      ${fileRows}
    </div>
  </body></html>`;
}
