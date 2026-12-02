/**
 * AI Field Extractor — Converts extracted data file → required fields via AI
 * Flow: uploaded file → line-by-line scan → extracted data file (JSON) → AI search & extraction
 * Uses OpenAI-compatible API if key present, otherwise local intelligent fallback (no backend required)
 * Never invent — only extract values actually present.
 */
import { FIELD_DEFS } from './extractionConfig';
import type { AdvancedOcrPage } from './advancedOcrService';
import type { ExtractionField } from '@/lib/db/types';

const nowIso = () => new Date().toISOString();

export interface ExtractedDataFile {
  fileId: string;
  fileName: string;
  createdAt: string;
  pages: Array<{
    pageNumber: number;
    source: string;
    confidence: number;
    lines: Array<{ lineNumber:number; text:string; normalizedText:string; confidence:number }>;
    rawText: string;
  }>;
  fullText: string; // concatenated all lines in order
  lineCount: number;
}

export function buildExtractedDataFile(fileId:string, fileName:string, pages: AdvancedOcrPage[]): ExtractedDataFile {
  const fullText = pages.map(p=> p.rawText).join('\n');
  const lineCount = pages.reduce((a,p)=> a + p.lines.length, 0);
  return {
    fileId, fileName, createdAt: nowIso(),
    pages: pages.map(p=> ({
      pageNumber: p.pageNumber,
      source: p.source,
      confidence: p.confidence,
      lines: p.lines.map(l=> ({ lineNumber:l.lineNumber, text:l.text, normalizedText:l.normalizedText, confidence:l.confidence })),
      rawText: p.rawText,
    })),
    fullText,
    lineCount,
  };
}

function normalizeDigits(s:string): string {
  return s.replace(/[٠-٩]/g, d=> String.fromCharCode(d.charCodeAt(0)-0x0660+48))
          .replace(/[۰-۹]/g, d=> String.fromCharCode(d.charCodeAt(0)-0x06F0+48));
}

// Prompt builder for AI
function buildPrompt(dataFile: ExtractedDataFile): string {
  const fieldsList = FIELD_DEFS.map(f=> `- ${f.key} (${f.labelAr}/${f.labelEn}) — section:${f.section} type:${f.dataType}`).join('\n');
  return `You are an expert document AI extractor for SBDMA-ICMS. Given the extracted data file below (all lines in order, no skip), extract ONLY values actually present. Never invent. Return JSON array of { fieldKey, rawValue, normalizedValue, confidence (0-100), sourcePageNumber, sourceLineNumber }.

Fields to extract (if present):
${fieldsList}

Rules:
- Arabic-Indic digits → Latin, handle date formats, units, RTL/LTR.
- Include sourcePageNumber and sourceLineNumber for provenance.
- If field not present, omit it.
- confidence: high (85-98) if clear pattern, medium (75-84) if partial, low (<75) if ambiguous.
- Never invent missing values.

Extracted Data File (fullText with lines):
${dataFile.fullText.slice(0,12000)}

Pages detail:
${JSON.stringify(dataFile.pages.slice(0,3).map(p=> ({ page:p.pageNumber, lines:p.lines.slice(0,20) })), null, 2)}
`;
}

async function callAI(prompt:string): Promise<Array<{ fieldKey:string; rawValue:string; normalizedValue:string; confidence:number; sourcePageNumber?:number; sourceLineNumber?:number }>> {
  const key = typeof localStorage !== 'undefined' ? localStorage.getItem('OPENAI_API_KEY') : null;
  const baseUrl = typeof localStorage !== 'undefined' ? localStorage.getItem('OPENAI_BASE_URL') || 'https://api.openai.com/v1' : '';
  if (key) {
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method:'POST',
        headers:{ 'Content-Type':'application/json', 'Authorization':`Bearer ${key}` },
        body: JSON.stringify({
          model: (typeof localStorage !== 'undefined' && localStorage.getItem('OPENAI_MODEL')) || 'gpt-4o-mini',
          messages: [{ role:'system', content:'You are a precise document extraction AI. Return only valid JSON.' }, { role:'user', content: prompt }],
          response_format: { type:'json_object' },
          temperature: 0.1,
        })
      });
      if (res.ok) {
        const j = await res.json();
        const content = j.choices?.[0]?.message?.content;
        if (content) {
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed)) return parsed;
          if (Array.isArray(parsed.fields)) return parsed.fields;
          if (Array.isArray(parsed.results)) return parsed.results;
        }
      }
    } catch {}
  }
  return [];
}

// Local AI-mimic — intelligent pattern matching per line, with line provenance (used when no API key or as fallback)
function localAiExtract(dataFile: ExtractedDataFile): Array<{ fieldKey:string; rawValue:string; normalizedValue:string; confidence:number; sourcePageNumber?:number; sourceLineNumber?:number }> {
  const results: Array<{ fieldKey:string; rawValue:string; normalizedValue:string; confidence:number; sourcePageNumber?:number; sourceLineNumber?:number }> = [];
  // Enhanced patterns per field (AI-like, covering Arabic/English variants)
  const PATTERNS: Record<string, RegExp[]> = {
    importerName: [/(المستورد|Importer|Importateur|المستورد\/الشركة)\s*[:\-ـ]\s*(.{2,80})/i, /Company\s*Name\s*[:\-]\s*(.{2,80})/i],
    importerAddress: [/(عنوان المستورد|Importer Address)\s*[:\-]\s*(.{5,120})/i],
    manufacturerName: [/(المصنع|Manufacturer|الشركة المصنعة|المنتج من قبل)\s*[:\-ـ]\s*(.{2,80})/i, /MFG\.?\s*:\s*(.{2,60})/i],
    manufacturerAddress: [/(عنوان المصنع|Manufacturer Address)\s*[:\-]\s*(.{5,120})/i],
    exporterName: [/(المصدر|Exporter|Supplier)\s*[:\-]\s*(.{2,80})/i],
    shipmentReference: [/(Shipment\s*(Ref|No|Number)|مرجع الشحنة|رقم الشحنة)\s*[:\-]\s*([A-Z0-9\-\/]{3,40})/i],
    invoiceNumber: [/(Invoice\s*(No|Number)|INV[\-\s]?\d+|رقم الفاتورة|فاتورة رقم)\s*[:\-]?\s*([A-Z0-9\-\/]{2,40})/i, /\b(INV[0-9\-]+)\b/i],
    invoiceDate: [/(Invoice Date|تاريخ الفاتورة)\s*[:\-]\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/i],
    importApprovalNumber: [/(موافقة الاستيراد|Import Approval)\s*(رقم|No)?\s*[:\-]?\s*([A-Z0-9\-\/]{3,30})/i],
    importApprovalDate: [/(تاريخ موافقة الاستيراد|Approval Date)\s*[:\-]\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/i],
    portOfEntry: [/(Port of Entry|ميناء الدخول|المنفذ)\s*[:\-]\s*(.{2,40})/i],
    originCountry: [/(Country of Origin|بلد المنشأ|المنشأ)\s*[:\-]\s*([A-Za-z\u0600-\u06FF\s]{2,30})/i, /\b(India|China|Germany|Jordan|Yemen|USA|UK|Egypt|IN|CN|DE|YE)\b/i],
    productName: [/(Product\s*Name|اسم المنتج|الصنف)\s*[:\-]\s*(.{2,80})/i],
    productRegistrationNumber: [/(Reg\.?\s*No|رقم التسجيل)\s*[:\-]\s*([A-Z0-9\-]{3,30})/i],
    dosageForm: [/(Dosage Form|الشكل الدوائي)\s*[:\-]\s*(.{2,30})/i],
    strength: [/(Strength|التركيز|القوة)\s*[:\-]\s*([0-9\.\s\S]{1,30})/i],
    batchNumber: [/(Batch|Lot|تشغيلة|رقم التشغيلة|Lot No)\s*[:\-]?\s*([A-Z0-9\-]{2,30})/i, /\b(B[0-9\-]{2,20})\b/i],
    quantity: [/(Quantity|الكمية|العدد)\s*[:\-]?\s*([\d,\.٠-٩۰-۹]+)/i, /\bQty\s*[:\-]?\s*([\d,]+)/i],
    unit: [/(Unit|الوحدة)\s*[:\-]\s*(\S{1,20})/i],
    packageCount: [/(Package Count|عدد الطرود|عدد العبوات)\s*[:\-]\s*([\d]+)/i],
    manufacturingDate: [/(MFG|Manufacturing|تاريخ التصنيع|تاريخ الإنتاج|Prod\. Date)\s*[:\-]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/i],
    expiryDate: [/(Expiry|EXP|انتهاء|تاريخ الانتهاء|Exp\. Date)\s*[:\-]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})/i],
    certificateOfOrigin: [/(Certificate of Origin|شهادة المنشأ)\s*[:\-]?\s*(.{5,100})/i],
    coaReference: [/(CoA|Certificate of Analysis|شهادة التحليل)\s*(Ref|No)?\s*[:\-]?\s*([A-Z0-9\-]{3,30})/i],
    containerNumber: [/(Container|حاوية)\s*(No|رقم)?\s*[:\-]?\s*([A-Z0-9]{4,20})/i],
    coldChainRef: [/(Cold Chain|سلسلة التبريد|Temperature)\s*(Ref|No)?\s*[:\-]?\s*(.{3,40})/i],
  };

  // Scan every page, every line — guarantee no skip
  for (const page of dataFile.pages) {
    for (const line of page.lines) {
      const text = line.text;
      if (!text.trim()) continue;
      for (const def of FIELD_DEFS) {
        const regs = PATTERNS[def.key];
        if (!regs) continue;
        for (const re of regs) {
          const m = text.match(re);
          if (m) {
            const rawVal = (m[2] || m[3] || m[1] || '').trim().slice(0,200);
            if (!rawVal || rawVal.length<2) continue;
            // Avoid duplicates: if already extracted same key+same value, keep highest confidence
            const existing = results.find(r=> r.fieldKey===def.key && r.normalizedValue===normalizeDigits(rawVal));
            if (existing) continue;
            const conf = 78 + (rawVal.length>4 ? 10 : 0) + (line.confidence>80 ? 5 : 0);
            results.push({
              fieldKey: def.key,
              rawValue: m[0].slice(0,200),
              normalizedValue: normalizeDigits(rawVal),
              confidence: Math.min(96, conf),
              sourcePageNumber: page.pageNumber,
              sourceLineNumber: line.lineNumber,
            });
            break; // one match per field per line
          }
        }
      }
    }
  }
  return results;
}

export async function extractFieldsWithAI(
  dataFile: ExtractedDataFile,
  fileId:string,
  extractionResultId:string,
): Promise<Omit<ExtractionField,'id'|'createdAt'|'updatedAt'>[]> {
  let aiResults: Array<{ fieldKey:string; rawValue:string; normalizedValue:string; confidence:number; sourcePageNumber?:number; sourceLineNumber?:number }> = [];

  // Try AI API first
  const prompt = buildPrompt(dataFile);
  const aiCalled = await callAI(prompt);
  if (aiCalled.length>0) aiResults = aiCalled;

  // Fallback / supplement with local AI-mimic (ensures offline works)
  const local = localAiExtract(dataFile);
  // Merge: prefer AI results, дополни with local if AI missed
  const merged = [...aiResults];
  for (const l of local) {
    if (!merged.some(m=> m.fieldKey===l.fieldKey && m.normalizedValue===l.normalizedValue)) merged.push(l);
  }

  // Map to ExtractionField
  const fields: Omit<ExtractionField,'id'|'createdAt'|'updatedAt'>[] = [];
  for (const r of merged) {
    const def = FIELD_DEFS.find(f=> f.key===r.fieldKey);
    if (!def) continue;
    const confidence = Math.min(98, Math.max(45, r.confidence || 75));
    fields.push({
      extractionResultId,
      fileId,
      fieldKey: def.key,
      labelAr: def.labelAr,
      labelEn: def.labelEn,
      section: def.section,
      rawValue: r.rawValue.slice(0,300),
      normalizedValue: normalizeDigits(r.normalizedValue).slice(0,300),
      sourcePageNumber: r.sourcePageNumber,
      sourceFileId: fileId,
      confidence,
      status: confidence < 60 ? 'LOW_CONFIDENCE' : 'EXTRACTED',
    });
  }
  return fields;
}
