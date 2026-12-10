import * as XLSX from 'xlsx';
import type { DocumentCategoryKey } from '../types/carbonflow.ts';
import type { ParsedDocumentContent } from './deterministicAnalysis.ts';

function readPrintablePdfStrings(bytes: Uint8Array): string {
  const decoder = new TextDecoder('latin1');
  const raw = decoder.decode(bytes);
  const matches = raw.match(/[A-Za-z0-9][A-Za-z0-9\s.,:$%/()_\-\n]{4,}/g) || [];
  return matches
    .filter((chunk) => /[a-zA-Z]{2,}/.test(chunk))
    .slice(0, 400)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function parseBrowserFile(params: {
  category: DocumentCategoryKey;
  file: File;
}): Promise<ParsedDocumentContent> {
  const { category, file } = params;
  const lower = file.name.toLowerCase();
  const mimeType = file.type || '';
  const buffer = await file.arrayBuffer();

  if (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    mimeType === 'text/csv' ||
    mimeType === 'application/vnd.ms-excel' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
    const allRows: Record<string, unknown>[] = [];
    const textLines: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      allRows.push(...rows);
      const csvText = XLSX.utils.sheet_to_csv(sheet);
      textLines.push(`Sheet: ${sheetName}\n${csvText}`);
    }

    return {
      category,
      fileName: file.name,
      mimeType,
      extractedText: textLines.join('\n\n').trim(),
      structuredRows: allRows,
    };
  }

  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    try {
      const mammothMod = await import('mammoth');
      const extractor = mammothMod.default?.extractRawText || mammothMod.extractRawText;
      if (typeof extractor === 'function') {
        const res = await extractor({ arrayBuffer: buffer });
        return {
          category,
          fileName: file.name,
          mimeType,
          extractedText: (res.value || '').trim(),
        };
      }
    } catch {
      // Fallback to readable strings below
    }
    return {
      category,
      fileName: file.name,
      mimeType,
      extractedText: readPrintablePdfStrings(new Uint8Array(buffer)),
    };
  }

  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    try {
      const { extractText } = await import('unpdf');
      const result = await extractText(new Uint8Array(buffer), { mergePages: true });
      const text = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '');
      if (text.trim().length > 0) {
        return {
          category,
          fileName: file.name,
          mimeType,
          extractedText: text.trim(),
        };
      }
    } catch {
      // Fallback below if browser PDF worker is restricted
    }
    return {
      category,
      fileName: file.name,
      mimeType,
      extractedText: readPrintablePdfStrings(new Uint8Array(buffer)),
    };
  }

  if (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    mimeType.startsWith('image/')
  ) {
    const resolvedMime = lower.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const base64 = btoa(binary);
    return {
      category,
      fileName: file.name,
      mimeType: resolvedMime,
      extractedText: `[Image file: ${file.name} (${Math.round(buffer.byteLength / 1024)} KB)]`,
      imageDataUrl: `data:${resolvedMime};base64,${base64}`,
    };
  }

  throw new Error(`Unsupported file format for "${file.name}".`);
}
