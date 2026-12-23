import { GoogleGenAI } from '@google/genai';
import zlib from 'node:zlib';
import mammoth from 'mammoth';

export interface TextChunk {
  chunkIndex: number;
  sectionTitle: string;
  content: string;
}

export function normalizeVector(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (!norm || !isFinite(norm)) return vec;
  return vec.map((v) => v / norm);
}

function extractReadablePdfFallback(buffer: Buffer): string {
  const parts: string[] = [];
  const raw = buffer.toString('latin1');
  const collectTextOps = (content: string) => {
    const tjMatches = content.match(/\((?:\\.|[^\\()])*\)\s*Tj/g) || [];
    for (const m of tjMatches) {
      const inner = m.slice(1, m.lastIndexOf(')'));
      const clean = inner.replace(/\\n/g, '\n').replace(/\\r/g, '').replace(/\\([()\\])/g, '$1').trim();
      if (clean && /[A-Za-z0-9\u0400-\u04FF]{2,}/.test(clean)) parts.push(clean);
    }
    const arrMatches = content.match(/\[(?:[^\]]+)\]\s*TJ/g) || [];
    for (const m of arrMatches) {
      const segs = m.match(/\((?:\\.|[^\\()])*\)/g) || [];
      const line = segs
        .map((s) => s.slice(1, -1).replace(/\\([()\\])/g, '$1'))
        .join('')
        .trim();
      if (line && /[A-Za-z0-9\u0400-\u04FF]{2,}/.test(line)) parts.push(line);
    }
  };

  collectTextOps(raw);
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const streamBuf = Buffer.from(match[1], 'latin1');
    try {
      const inflated = zlib.inflateSync(streamBuf).toString('latin1');
      collectTextOps(inflated);
    } catch {
      // Non-FlateDecode or binary stream — skip silently
    }
    if (parts.length > 5000) break;
  }
  return parts.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function extractDocumentTextFromBase64(params: {
  base64Content: string;
  fileName: string;
  mimeType?: string;
}): Promise<{ text: string; fileType: 'pdf' | 'docx' | 'txt' }> {
  const rawBase64 = params.base64Content.includes(',')
    ? params.base64Content.split(',')[1]
    : params.base64Content;
  const buffer = Buffer.from(rawBase64, 'base64');
  const lowerName = params.fileName.toLowerCase();
  const mime = (params.mimeType || '').toLowerCase();

  if (lowerName.endsWith('.pdf') || mime.includes('pdf')) {
    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (apiKey && rawBase64.length <= 26_000_000) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: rawBase64,
                  },
                },
                {
                  text: 'Extract all readable text from this PDF faithfully in its original language, preserving headings and paragraph breaks. Return ONLY the extracted text with no commentary.',
                },
              ],
            },
          ],
        });
        const text = (response.text || '').trim();
        if (text) {
          return { text, fileType: 'pdf' };
        }
      } catch (err) {
        console.warn('[ragService] Gemini PDF extraction fallback triggered:', err);
      }
    }

    return {
      text: extractReadablePdfFallback(buffer),
      fileType: 'pdf',
    };
  }

  if (
    lowerName.endsWith('.docx') ||
    mime.includes('wordprocessingml') ||
    mime.includes('msword')
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return {
      text: (result.value || '').trim(),
      fileType: 'docx',
    };
  }

  return {
    text: buffer.toString('utf8').trim(),
    fileType: 'txt',
  };
}

export function splitTextIntoSemanticChunks(
  rawText: string,
  maxChunkChars = 950,
  overlapChars = 160
): TextChunk[] {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n{2,}/);
  const chunks: TextChunk[] = [];
  let currentSection = 'Asosiy qism';
  let buffer = '';

  const flushBuffer = () => {
    const trimmed = buffer.trim();
    if (!trimmed) return;
    chunks.push({
      chunkIndex: chunks.length,
      sectionTitle: currentSection,
      content: trimmed,
    });
  };

  for (const para of paragraphs) {
    const p = para.trim();
    if (!p) continue;

    // Detect markdown or numbered section headings
    const headingMatch =
      p.match(/^#{1,4}\s+(.+)$/) ||
      p.match(/^(\d+[\.\)]\s*[A-ZА-ЯЎҚҒҲ].{3,75})$/) ||
      p.match(/^((?:Bob|Mavzu|Bo['’]lim|Dars|Chapter|Section)\s*\d*[:.\-]?\s*.{2,80})$/i);

    if (headingMatch && p.length <= 120) {
      if (buffer.length > maxChunkChars * 0.5) {
        flushBuffer();
        buffer = '';
      }
      currentSection = headingMatch[1].replace(/^#+\s*/, '').trim().slice(0, 90);
    }

    if ((buffer + '\n\n' + p).length <= maxChunkChars) {
      buffer = buffer ? `${buffer}\n\n${p}` : p;
    } else if (p.length <= maxChunkChars) {
      flushBuffer();
      const tail =
        buffer.length > overlapChars
          ? buffer.slice(buffer.length - overlapChars).trim()
          : '';
      buffer = tail ? `${tail}\n\n${p}` : p;
    } else {
      // Split very long paragraph across sentence boundaries
      if (buffer) {
        flushBuffer();
        buffer = '';
      }
      let cursor = 0;
      while (cursor < p.length) {
        const end = Math.min(p.length, cursor + maxChunkChars);
        const slice = p.slice(cursor, end).trim();
        if (slice) {
          chunks.push({
            chunkIndex: chunks.length,
            sectionTitle: currentSection,
            content: slice,
          });
        }
        if (end >= p.length) break;
        cursor = Math.max(cursor + 1, end - overlapChars);
      }
    }
  }

  flushBuffer();
  return chunks.slice(0, 120);
}

export async function generateEmbeddingVector(
  ai: GoogleGenAI,
  text: string
): Promise<number[]> {
  const response = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: text.slice(0, 8000),
    config: {
      outputDimensionality: 768,
    },
  });

  const values = response.embeddings?.[0]?.values;
  if (!values || !Array.isArray(values) || values.length === 0) {
    throw new Error('Gemini Embedding API vektorni qaytarmadi.');
  }
  return normalizeVector(values);
}
