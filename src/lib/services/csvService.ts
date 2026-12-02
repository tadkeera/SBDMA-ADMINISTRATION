/**
 * CSV Service — NO OCR, structural parsing with encoding/delimiter/header detection
 */
export interface CsvParseResult {
  delimiter: string;
  encoding: string;
  hasHeader: boolean;
  headers: string[];
  rows: string[][]; // normalized values
  rawRows: string[][]; // original
  rowCount: number;
}

function detectDelimiter(sample: string): string {
  const candidates = [',',';','\t','|'];
  let best=';'; let maxCols=0;
  for(const d of candidates){
    const lines = sample.split('\n').slice(0,5);
    const cols = lines.map(l=> l.split(d).length);
    const avg = cols.reduce((a,b)=>a+b,0)/cols.length;
    if(avg>maxCols){ maxCols=avg; best=d; }
  }
  return best;
}

function detectEncoding(blob: Blob): string {
  // Simple: check BOM
  // In browser we assume utf-8; windows-1256 would need detection lib — we default utf-8 and allow override
  return 'utf-8';
}

function parseCsvText(text:string, delimiter:string): string[][] {
  const rows: string[][] = [];
  let cur=''; let inQuotes=false; let row:string[]=[];
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(ch==='"'){
      if(inQuotes && text[i+1]==='"'){ cur+='"'; i++; } else inQuotes=!inQuotes;
    } else if(ch===delimiter && !inQuotes){
      row.push(cur); cur='';
    } else if((ch==='\n' || ch==='\r') && !inQuotes){
      if(ch==='\r' && text[i+1]==='\n') i++;
      row.push(cur); cur='';
      if(row.length>1 || row[0]!=='') rows.push(row);
      row=[];
    } else cur+=ch;
  }
  if(cur!=='' || row.length>0){ row.push(cur); rows.push(row); }
  // Trim
  return rows.map(r=> r.map(c=> c.trim()));
}

function normalizeValue(v:string): string {
  // Arabic-Indic digits → Latin, trim
  return v.replace(/[٠-٩]/g, d=> String.fromCharCode(d.charCodeAt(0)-0x0660+48))
          .replace(/[۰-۹]/g, d=> String.fromCharCode(d.charCodeAt(0)-0x06F0+48))
          .trim();
}

export async function parseCsvBlob(blob: Blob, opts?: { delimiter?:string; hasHeader?:boolean }): Promise<CsvParseResult> {
  const encoding = detectEncoding(blob);
  const text = await blob.text();
  // Remove BOM
  const clean = text.replace(/^\uFEFF/, '');
  const sample = clean.slice(0, 4096);
  const delimiter = opts?.delimiter || detectDelimiter(sample);
  const rawRows = parseCsvText(clean, delimiter).filter(r=> r.some(c=> c!=='')); // remove empty lines
  if(rawRows.length===0) return { delimiter, encoding, hasHeader:false, headers:[], rows:[], rawRows:[], rowCount:0 };

  // Header detection: if first row contains non-numeric and others numeric, assume header
  const first = rawRows[0];
  const second = rawRows[1];
  let hasHeader = opts?.hasHeader;
  if(hasHeader===undefined){
    if(!second) hasHeader=false;
    else {
      const firstHasText = first.some(c=> isNaN(Number(c.replace(',','.'))) && c.length>0);
      const secondHasNum = second.some(c=> !isNaN(Number(c.replace(',','.'))) && c!=='');
      hasHeader = firstHasText && secondHasNum;
      // Also check if first row looks like header keywords
      const headerKeywords = ['name','product','batch','quantity','invoice','date','importer','manufacturer','amount','رقم','اسم','كمية','تاريخ'];
      if(first.some(c=> headerKeywords.some(k=> c.toLowerCase().includes(k)))) hasHeader=true;
    }
  }

  const headers = hasHeader ? first.map(h=> h.trim()) : first.map((_,i)=> `col_${i+1}`);
  const dataRows = hasHeader ? rawRows.slice(1) : rawRows;
  const rows = dataRows.map(r=> r.map(normalizeValue));
  return {
    delimiter,
    encoding,
    hasHeader: !!hasHeader,
    headers,
    rows,
    rawRows,
    rowCount: rawRows.length,
  };
}

// Security: sanitize CSV on export to prevent formula injection
export function sanitizeForCsvExport(value: string): string {
  if (value.startsWith('=') || value.startsWith('+') || value.startsWith('-') || value.startsWith('@')) {
    return `'${value}`;
  }
  return value;
}
