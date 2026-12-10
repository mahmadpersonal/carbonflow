import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import * as XLSX from 'xlsx';
import type { DocumentCategoryKey } from '../src/types/carbonflow.ts';

export interface ParsedDocumentContent {
  category: DocumentCategoryKey;
  fileName: string;
  mimeType: string;
  extractedText: string;
  structuredRows?: Record<string, unknown>[];
  imageDataUrl?: string;
}

export async function parseUploadedBuffer(params: {
  category: DocumentCategoryKey;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<ParsedDocumentContent> {
  const { category, fileName, mimeType, buffer } = params;
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    const text = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '');
    return {
      category,
      fileName,
      mimeType,
      extractedText: text.trim(),
    };
  }

  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const res = await mammoth.extractRawText({ buffer });
    return {
      category,
      fileName,
      mimeType,
      extractedText: (res.value || '').trim(),
    };
  }

  if (
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    mimeType === 'text/csv' ||
    mimeType === 'application/vnd.ms-excel' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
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
      fileName,
      mimeType,
      extractedText: textLines.join('\n\n').trim(),
      structuredRows: allRows,
    };
  }

  if (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    mimeType.startsWith('image/')
  ) {
    const resolvedMime = lower.endsWith('.png') ? 'image/png' : 'image/jpeg';
    const base64 = buffer.toString('base64');
    return {
      category,
      fileName,
      mimeType: resolvedMime,
      extractedText: `[Image file: ${fileName} (${Math.round(buffer.length / 1024)} KB)]`,
      imageDataUrl: `data:${resolvedMime};base64,${base64}`,
    };
  }

  throw new Error(`Unsupported file format for "${fileName}".`);
}
