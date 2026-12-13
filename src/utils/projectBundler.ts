export interface BundleableProjectFile {
  path: string;
  language: string;
  content: string;
  isEntry?: boolean;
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

function cssSortWeight(path: string): number {
  const p = path.toLowerCase();
  if (/(token|variable|theme|reset|base|root)/.test(p)) return 0;
  if (/(layout|grid|shell|typography)/.test(p)) return 1;
  if (/(component|card|modal|table|nav|button|form|section)/.test(p)) return 2;
  if (/(style|main|app|index)/.test(p)) return 3;
  return 2;
}

function jsSortWeight(path: string): number {
  const p = path.toLowerCase();
  if (/(config|constant|data|seed|mock|type|schema|preset)/.test(p)) return 0;
  if (/(util|helper|format|math|valid|storage|dom)/.test(p)) return 1;
  if (/(service|api|engine|audio|physics|render)/.test(p)) return 2;
  if (/(state|store|context|model|router)/.test(p)) return 3;
  if (/(component|widget|modal|drawer|view|page|panel|chart|hud|nav)/.test(p)) return 4;
  if (/(main\.js|app\.js|index\.js|bootstrap\.js)$/.test(p)) return 6;
  return 5;
}

function hasEsModuleSyntax(code: string): boolean {
  return /(?:^|\n)\s*(?:import\s+(?:[\s\S]*?from\s+)?['"][^'"]+['"]|export\s+(?:default\s+|function\s+|async\s+function\s+|class\s+|const\s+|let\s+|var\s+|\{))/.test(
    code
  );
}

function transpileSimpleEsModule(
  code: string,
  filePath: string,
  allPathsSet: Set<string>
): string {
  const resolveSpec = (spec: string) => {
    const resolved = resolveRelativePath(filePath, spec);
    if (allPathsSet.has(resolved)) return resolved;
    if (allPathsSet.has(`${resolved}.js`)) return `${resolved}.js`;
    if (allPathsSet.has(`${resolved}.json`)) return `${resolved}.json`;
    if (allPathsSet.has(`${resolved}/index.js`)) return `${resolved}/index.js`;
    return resolved;
  };

  let out = code;

  // import * as Ns from './x.js'
  out = out.replace(
    /(^|\n)\s*import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]\s*;?/g,
    (_, lead, ns, spec) => `${lead}const ${ns} = __kitestRequire(${JSON.stringify(resolveSpec(spec))});`
  );

  // import DefaultExport, { a, b as c } from './x.js'
  out = out.replace(
    /(^|\n)\s*import\s+([A-Za-z_$][\w$]*)\s*,\s*\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"]\s*;?/g,
    (_, lead, defName, named, spec) => {
      const target = JSON.stringify(resolveSpec(spec));
      const mapped = named
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
        .map((s: string) => s.replace(/\s+as\s+/g, ': '))
        .join(', ');
      return `${lead}const __mod_${defName} = __kitestRequire(${target}); const ${defName} = __mod_${defName}.default ?? __mod_${defName}; const { ${mapped} } = __mod_${defName};`;
    }
  );

  // import { a, b as c } from './x.js'
  out = out.replace(
    /(^|\n)\s*import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"]\s*;?/g,
    (_, lead, named, spec) => {
      const target = JSON.stringify(resolveSpec(spec));
      const mapped = named
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
        .map((s: string) => s.replace(/\s+as\s+/g, ': '))
        .join(', ');
      return `${lead}const { ${mapped} } = __kitestRequire(${target});`;
    }
  );

  // import DefaultExport from './x.js'
  out = out.replace(
    /(^|\n)\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]\s*;?/g,
    (_, lead, defName, spec) => {
      const target = JSON.stringify(resolveSpec(spec));
      return `${lead}const __m_${defName} = __kitestRequire(${target}); const ${defName} = (__m_${defName} && __m_${defName}.__esModule) ? __m_${defName}.default : __m_${defName};`;
    }
  );

  // side-effect import './x.js'
  out = out.replace(
    /(^|\n)\s*import\s+['"]([^'"]+)['"]\s*;?/g,
    (_, lead, spec) => `${lead}__kitestRequire(${JSON.stringify(resolveSpec(spec))});`
  );

  // export default function / class / expression
  out = out.replace(
    /(^|\n)\s*export\s+default\s+async\s+function\s+([A-Za-z_$][\w$]*)/g,
    (_, lead, name) => `${lead}async function ${name}`
  );
  out = out.replace(
    /(^|\n)\s*export\s+default\s+function\s+([A-Za-z_$][\w$]*)/g,
    (_, lead, name) => `${lead}function ${name}`
  );
  // Capture default named declarations before stripping export default
  const defaultFnMatch = code.match(/(?:^|\n)\s*export\s+default\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/);
  const defaultClassMatch = code.match(/(?:^|\n)\s*export\s+default\s+class\s+([A-Za-z_$][\w$]*)/);
  out = out.replace(
    /(^|\n)\s*export\s+default\s+class\s+([A-Za-z_$][\w$]*)/g,
    (_, lead, name) => `${lead}class ${name}`
  );
  out = out.replace(
    /(^|\n)\s*export\s+default\s+/g,
    (_, lead) => `${lead}exports.default = `
  );

  // export async function / export function / export class
  const namedExports: string[] = [];
  out = out.replace(
    /(^|\n)\s*export\s+(async\s+function|function|class)\s+([A-Za-z_$][\w$]*)/g,
    (_, lead, kw, name) => {
      namedExports.push(name);
      return `${lead}${kw} ${name}`;
    }
  );

  // export const / let / var
  out = out.replace(
    /(^|\n)\s*export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)/g,
    (_, lead, kw, name) => {
      namedExports.push(name);
      return `${lead}${kw} ${name}`;
    }
  );

  // export { a, b as c }
  out = out.replace(
    /(^|\n)\s*export\s+\{([\s\S]*?)\}\s*;?/g,
    (_, lead, items) => {
      const assigns = items
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
        .map((s: string) => {
          const [localName, alias] = s.split(/\s+as\s+/).map((p: string) => p.trim());
          return `exports[${JSON.stringify(alias || localName)}] = ${localName};`;
        })
        .join(' ');
      return `${lead}${assigns}`;
    }
  );

  if (defaultFnMatch?.[1]) {
    out += `\nexports.default = ${defaultFnMatch[1]};`;
  }
  if (defaultClassMatch?.[1]) {
    out += `\nexports.default = ${defaultClassMatch[1]};`;
  }
  if (namedExports.length > 0) {
    out +=
      '\n' +
      namedExports
        .map((n) => `if (typeof ${n} !== 'undefined') exports[${JSON.stringify(n)}] = ${n};`)
        .join('\n');
  }
  out = `Object.defineProperty(exports, '__esModule', { value: true });\n${out}`;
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

export function bundleProjectFilesToHtml(
  rawFiles: BundleableProjectFile[],
  title: string,
  options?: { includeBridge?: boolean }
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

  const rawJsFiles = files.filter(
    (f) =>
      f.path.toLowerCase().endsWith('.js') ||
      f.language.toLowerCase() === 'javascript' ||
      f.language.toLowerCase() === 'js'
  );

  const bridgeScript = options?.includeBridge
    ? `<script>
(function(){
  const post = (type, payload) => {
    try { window.parent.postMessage({ source: 'kitest-ai-preview', type, payload }, '*'); } catch {}
  };
  const origLog = console.log;
  const origErr = console.error;
  console.log = function(){ post('log', Array.from(arguments).map(String).join(' ')); origLog.apply(console, arguments); };
  console.error = function(){ post('error', Array.from(arguments).map(String).join(' ')); origErr.apply(console, arguments); };
  window.addEventListener('error', function(ev){
    post('runtime_error', (ev.message || 'Runtime Error') + (ev.lineno ? ' (Line ' + ev.lineno + ')' : ''));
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

    // Strip only local relative CSS/JS tags while preserving external CDN tags (Google Fonts, Three.js, Chart.js)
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

    const usesEsModules = orderedJsFiles.some((f) => hasEsModuleSyntax(f.content));
    let jsBlock = '';

    if (orderedJsFiles.length > 0) {
      if (usesEsModules) {
        const allPathsSet = new Set([
          ...orderedJsFiles.map((f) => f.path),
          ...jsonFiles.map((f) => f.path),
        ]);
        const jsonModDefs = jsonFiles
          .map(
            (jf) =>
              `__kitestDefine(${JSON.stringify(jf.path)}, function(exports, require, module) { module.exports = (window.__KITEST_FILES__ || {})[${JSON.stringify(jf.path)}]; });`
          )
          .join('\n');
        const jsModDefs = orderedJsFiles
          .map((jf) => {
            const transpiled = transpileSimpleEsModule(jf.content, jf.path, allPathsSet);
            return `__kitestDefine(${JSON.stringify(jf.path)}, function(exports, require, module) {\n${transpiled}\n});`;
          })
          .join('\n\n');

        const entryFile =
          orderedJsFiles.find((f) => f.isEntry) ||
          orderedJsFiles.find((f) => /(main\.js|app\.js|index\.js)$/i.test(f.path)) ||
          orderedJsFiles[orderedJsFiles.length - 1];

        jsBlock = `<script>
${virtualFilesBootstrap}
(function(){
  const __defs = Object.create(null);
  const __cache = Object.create(null);
  window.__kitestDefine = function(path, factory) { __defs[path] = factory; };
  window.__kitestRequire = function(path) {
    if (__cache[path]) return __cache[path].exports;
    const factory = __defs[path];
    if (!factory) {
      console.warn('Module not found:', path);
      return {};
    }
    const module = { exports: {} };
    __cache[path] = module;
    factory(module.exports, window.__kitestRequire, module);
    return module.exports;
  };
  ${jsonModDefs}
  ${jsModDefs}
  __kitestRequire(${JSON.stringify(entryFile.path)});
})();
</script>`;
      } else {
        const combinedJs = orderedJsFiles
          .map((f) => `/* === ${f.path} === */\n${f.content}`)
          .join('\n\n');
        jsBlock = `<script>\n${virtualFilesBootstrap}\n${combinedJs}\n</script>`;
      }
    } else if (virtualFilesBootstrap) {
      jsBlock = `<script>\n${virtualFilesBootstrap}\n</script>`;
    }

    if (bridgeScript) {
      html = html.includes('<head>')
        ? html.replace('<head>', `<head>\n${bridgeScript}`)
        : `${bridgeScript}\n${html}`;
    }

    if (cssCode) {
      const styleBlock = `<style>\n${cssCode}\n</style>`;
      html = html.includes('</head>')
        ? html.replace('</head>', `${styleBlock}\n</head>`)
        : `${styleBlock}\n${html}`;
    }

    if (jsBlock) {
      html = html.includes('</body>')
        ? html.replace('</body>', `${jsBlock}\n</body>`)
        : `${html}\n${jsBlock}`;
    }

    return html;
  }

  // Non-web multi-language project summary preview
  const blocks = files
    .map(
      (f) => `<div style="background:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:16px;margin-bottom:14px;">
        <div style="font-family:monospace;font-size:12px;color:#38bdf8;margin-bottom:8px;">${f.path.replace(/</g, '&lt;')} · ${f.language}</div>
        <pre style="margin:0;overflow:auto;font-size:12px;color:#e2e8f0;white-space:pre;">${f.content
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')}</pre>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html><html lang="uz"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />${bridgeScript}<title>${title.replace(/</g, '&lt;')}</title></head>
  <body style="margin:0;padding:24px;font-family:system-ui,sans-serif;background:#020617;color:#f8fafc;">
    <h2 style="margin:0 0 16px;font-size:18px;">${title.replace(/</g, '&lt;')}</h2>
    ${blocks}
  </body></html>`;
}
