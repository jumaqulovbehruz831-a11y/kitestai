import { GoogleGenAI } from '@google/genai';
import { PDFParse } from 'pdf-parse';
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
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return {
        text: (result.text || '').trim(),
        fileType: 'pdf',
      };
    } finally {
      await parser.destroy().catch(() => {});
    }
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
