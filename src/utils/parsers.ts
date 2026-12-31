import * as XLSX from 'xlsx';
import { ALL_DAYS, FACULTY_PALETTE, SUBJECT_PALETTE } from '../data/presets';
import type {
  AppState,
  BellSlot,
  ColumnMapping,
  DayName,
  Faculty,
  RichBlock,
  RichBlockTable,
  RichCell,
  RichDoc,
  ScheduleCell,
  UploadMapperState,
  WorkloadItem,
} from '../types';
import { generateAbbrev, getPeriods, parseTimeTo24, timeToMins } from './scheduler';

async function unzipEntries(arrayBuffer: ArrayBuffer): Promise<Record<string, Uint8Array>> {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('Invalid ZIP/Office archive.');
  const cdOffset = view.getUint32(eocd + 16, true);
  const cdCount = view.getUint16(eocd + 10, true);
  const dec = new TextDecoder('utf-8');
  const files: Record<string, Uint8Array> = {};
  let ptr = cdOffset;

  for (let i = 0; i < cdCount; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localOffset = view.getUint32(ptr + 42, true);
    const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compData = bytes.subarray(dataStart, dataStart + compSize);
    if (method === 0) {
      files[name] = compData;
    } else if (method === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Browser lacks DecompressionStream for offline ZIP extraction.');
      }
      const ds = new DecompressionStream('deflate-raw');
      const w = ds.writable.getWriter();
      await w.write(compData);
      await w.close();
      files[name] = new Uint8Array(await new Response(ds.readable).arrayBuffer());
    }
  }
  return files;
}

function getZipEntry(files: Record<string, Uint8Array>, path: string): Uint8Array | null {
  if (files[path]) return files[path];
  const norm = String(path || '').replace(/^\/+/, '').toLowerCase();
  for (const k of Object.keys(files)) {
    if (k.replace(/^\/+/, '').toLowerCase() === norm) return files[k];
  }
  return null;
}

export function parseCsvRfc4180(text: string, forcedDelim: string | null = null): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const delim =
    forcedDelim ||
    (firstLine.includes('\t')
      ? '\t'
      : (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length
        ? ';'
        : ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQ = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === delim) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        field = '';
      } else field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function splitSmartLine(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((s) => s.trim());
  if (line.includes('|')) {
    return line
      .split('|')
      .map((s) => s.trim())
      .filter((_, i, a) => !(i === 0 && a[0] === '') && !(i === a.length - 1 && a[a.length - 1] === ''));
  }
  if (line.includes(',') && (line.match(/,/g) || []).length >= 2) {
    return parseCsvRfc4180(line, ',')[0] || [line];
  }
  return line
    .split(/\s{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseHtmlTables(htmlText: string, fallbackLabel: string): Record<string, string[][]> {
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));
  const sheets: Record<string, string[][]> = {};
  tables.forEach((tbl, idx) => {
    const rows: string[][] = [];
    Array.from(tbl.querySelectorAll('tr')).forEach((tr) => {
      const rowArr: string[] = [];
      Array.from(tr.querySelectorAll('th,td')).forEach((cell) => {
        const txt = (cell.textContent || '').replace(/\s+/g, ' ').trim();
        const span = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
        rowArr.push(txt);
        for (let s = 1; s < span; s++) rowArr.push('');
      });
      if (rowArr.some((x) => x !== '')) rows.push(rowArr);
    });
    if (rows.length) sheets[`Table ${idx + 1}`] = rows;
  });
  if (!Object.keys(sheets).length) {
    const textRows = (doc.body?.innerText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map(splitSmartLine);
    if (textRows.length) sheets[fallbackLabel || 'Document'] = textRows;
  }
  return sheets;
}

async function parseDocxSheets(arrayBuffer: ArrayBuffer): Promise<Record<string, string[][]>> {
  const files = await unzipEntries(arrayBuffer);
  const docEntry = getZipEntry(files, 'word/document.xml');
  if (!docEntry) throw new Error('No word/document.xml found inside .docx.');
  const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(docEntry), 'application/xml');
  const tables = Array.from(doc.getElementsByTagNameNS('*', 'tbl'));
  const sheets: Record<string, string[][]> = {};
  const combinedWorkloadRows: string[][] = [];
  let lastDetectedFaculty = '';

  tables.forEach((tbl, tIdx) => {
    const rows: string[][] = [];
    Array.from(tbl.getElementsByTagNameNS('*', 'tr')).forEach((tr) => {
      const rowArr: string[] = [];
      Array.from(tr.getElementsByTagNameNS('*', 'tc')).forEach((tc) => {
        const txt = Array.from(tc.getElementsByTagNameNS('*', 't'))
          .map((t) => t.textContent)
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        rowArr.push(txt);
        const gs = tc.getElementsByTagNameNS('*', 'gridSpan')[0];
        const span = gs
          ? parseInt(gs.getAttribute('w:val') || gs.getAttribute('val') || '1', 10) || 1
          : 1;
        for (let s = 1; s < span; s++) rowArr.push('');
      });
      if (rowArr.some((x) => x !== '')) {
        rows.push(rowArr);
        const joined = rowArr.join(' | ');
        const fm = joined.match(/Faculty\s*Name\s*\|?\s*:?\s*\|?\s*([^|]+)/i);
        if (fm && fm[1].trim() && !/designation/i.test(fm[1])) {
          lastDetectedFaculty = fm[1].trim();
        }
      }
    });
    if (rows.length) {
      sheets[`Word Table ${tIdx + 1}`] = rows;
      const hdrIdx = rows.findIndex(
        (r) => r.some((c) => /course\s*title|subject/i.test(c)) && r.some((c) => /hour|hrs/i.test(c))
      );
      if (hdrIdx >= 0) {
        const hdr = rows[hdrIdx];
        const hasFacCol = hdr.some((c) => /faculty|staff|teacher/i.test(c));
        if (!combinedWorkloadRows.length) {
          combinedWorkloadRows.push(hasFacCol ? hdr : ['Faculty Name', ...hdr]);
        }
        for (let r = hdrIdx + 1; r < rows.length; r++) {
          const row = rows[r];
          if (row.some((c) => /^total\s*hours/i.test(c))) break;
          if (row.some((c) => /course\s*type:/i.test(c))) break;
          if (row.filter(Boolean).length >= 3) {
            combinedWorkloadRows.push(
              hasFacCol ? row : [lastDetectedFaculty || `Faculty ${tIdx + 1}`, ...row]
            );
          }
        }
      }
    }
  });

  if (!Object.keys(sheets).length) {
    const paraRows: string[][] = [];
    Array.from(doc.getElementsByTagNameNS('*', 'p')).forEach((p) => {
      const txt = Array.from(p.getElementsByTagNameNS('*', 't'))
        .map((t) => t.textContent)
        .join('')
        .trim();
      if (txt) paraRows.push(splitSmartLine(txt));
    });
    if (paraRows.length) sheets['Word Text'] = paraRows;
  }

  if (combinedWorkloadRows.length > 1) {
    return { 'Smart Combined Workload': combinedWorkloadRows, ...sheets };
  }
  if (!Object.keys(sheets).length) {
    throw new Error('No readable tables or text found in Word document.');
  }
  return sheets;
}

async function parseLegacyDoc(file: File): Promise<Record<string, string[][]>> {
  const text = await file.text();
  if (/<table[\s>]/i.test(text) || /<html[\s>]/i.test(text)) {
    return parseHtmlTables(text, file.name);
  }
  let cleaned = text;
  if (/^\{\\rtf/i.test(cleaned.trim())) {
    cleaned = cleaned
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\tab/g, '\t')
      .replace(/\\cell/g, '\t')
      .replace(/\\row/g, '\n')
      .replace(/\\[a-z]+\d*\s?/gi, '')
      .replace(/[{}]/g, '');
  }
  const rows = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1 && /[A-Za-z0-9]/.test(l))
    .map(splitSmartLine);
  if (!rows.length) {
    throw new Error('Could not extract rows from legacy .doc file. Save as .docx or .xlsx and retry.');
  }
  return { [file.name]: rows };
}

async function parsePdfOffline(arrayBuffer: ArrayBuffer, fileName: string): Promise<Record<string, string[][]>> {
  const bytes = new Uint8Array(arrayBuffer);
  const latin = new TextDecoder('latin1').decode(bytes);
  const extractedLines: string[][] = [];

  const extractTextOps = (streamStr: string) => {
    const blocks = streamStr.match(/BT[\s\S]*?ET/g) || [];
    for (const blk of blocks) {
      const parts: string[] = [];
      const regex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(blk)) !== null) {
        if (m[1] !== undefined) parts.push(m[1].replace(/\\([()\\])/g, '$1'));
        else if (m[2] !== undefined) {
          const sub = m[2].match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g) || [];
          parts.push(sub.map((s) => s.slice(1, -1).replace(/\\([()\\])/g, '$1')).join(''));
        }
      }
      const line = parts.join('  ').replace(/\s{3,}/g, '  ').trim();
      if (line) extractedLines.push(splitSmartLine(line));
    }
  };

  extractTextOps(latin);
  if (!extractedLines.length && typeof DecompressionStream !== 'undefined') {
    const stRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let sm: RegExpExecArray | null;
    while ((sm = stRegex.exec(latin)) !== null) {
      const startIdx = sm.index + sm[0].indexOf('\n') + 1;
      const endIdx = sm.index + sm[0].lastIndexOf('endstream');
      const rawSlice = bytes.subarray(startIdx, endIdx);
      try {
        const ds = new DecompressionStream('deflate');
        const w = ds.writable.getWriter();
        await w.write(rawSlice);
        await w.close();
        const out = new TextDecoder('latin1').decode(await new Response(ds.readable).arrayBuffer());
        extractTextOps(out);
      } catch {
        // Ignore non-deflate stream
      }
    }
  }

  if (!extractedLines.length) {
    throw new Error('Could not extract text from this PDF. It may be a scanned image; export to Excel/Word or paste table text.');
  }
  return { [fileName || 'PDF Workload']: extractedLines };
}

export async function parseUploadedFile(
  file: File
): Promise<{ type: 'json'; data: AppState } | { type: 'sheets'; sheets: Record<string, string[][]> }> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'json') {
    const txt = await file.text();
    return { type: 'json', data: JSON.parse(txt) as AppState };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const buf = await file.arrayBuffer();
    const headProbe = new TextDecoder('utf-8').decode(new Uint8Array(buf, 0, Math.min(400, buf.byteLength)));
    if (/<html|<table/i.test(headProbe)) {
      const htmlSheets = parseHtmlTables(await file.text(), file.name);
      if (Object.keys(htmlSheets).length) return { type: 'sheets', sheets: htmlSheets };
    }
    const wb = XLSX.read(buf, { type: 'array' });
    const sheets: Record<string, string[][]> = {};
    for (const name of wb.SheetNames) {
      const ws = wb.Sheets[name];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: false });
      const cleaned = rawRows
        .map((r) => (Array.isArray(r) ? r.map((v) => String(v ?? '').trim()) : []))
        .filter((r) => r.some((c) => c !== ''));
      if (cleaned.length) sheets[name] = cleaned;
    }
    if (!Object.keys(sheets).length) {
      throw new Error('Excel workbook has no readable sheets or rows.');
    }
    return { type: 'sheets', sheets };
  }

  if (ext === 'docx') {
    return { type: 'sheets', sheets: await parseDocxSheets(await file.arrayBuffer()) };
  }

  if (ext === 'doc') {
    return { type: 'sheets', sheets: await parseLegacyDoc(file) };
  }

  if (ext === 'pdf') {
    return { type: 'sheets', sheets: await parsePdfOffline(await file.arrayBuffer(), file.name) };
  }

  const rows = parseCsvRfc4180(await file.text());
  if (!rows.length) throw new Error('File is empty.');
  return { type: 'sheets', sheets: { [file.name]: rows } };
}

export async function parseExactDocumentFile(file: File): Promise<RichDoc | null> {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'docx') {
    const buf = await file.arrayBuffer();
    const files = await unzipEntries(buf);
    const docEntry = getZipEntry(files, 'word/document.xml');
    if (!docEntry) throw new Error('No word/document.xml found inside .docx.');
    const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(docEntry), 'application/xml');
    const body = doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
    const blocks: RichBlock[] = [];
    let tblNum = 0;

    for (const child of Array.from(body.childNodes)) {
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      if (el.localName === 'p') {
        const txt = Array.from(el.getElementsByTagNameNS('*', 't'))
          .map((t) => t.textContent)
          .join('')
          .replace(/\s+/g, ' ')
          .trim();
        if (txt) blocks.push({ kind: 'para', text: txt });
      } else if (el.localName === 'tbl') {
        tblNum++;
        const rawRows: RichCell[][] = [];
        const activeVMerge: (RichCell | null)[] = [];
        Array.from(el.childNodes).forEach((tr) => {
          if (tr.nodeType !== 1 || (tr as Element).localName !== 'tr') return;
          const rowCells: RichCell[] = [];
          let colCursor = 0;
          Array.from(tr.childNodes).forEach((tc) => {
            if (tc.nodeType !== 1 || (tc as Element).localName !== 'tc') return;
            const tcEl = tc as Element;
            const tcPr = Array.from(tcEl.childNodes).find(
              (n) => n.nodeType === 1 && (n as Element).localName === 'tcPr'
            ) as Element | undefined;
            const gsEl = tcPr ? tcPr.getElementsByTagNameNS('*', 'gridSpan')[0] : null;
            const colspan = gsEl
              ? Math.max(1, parseInt(gsEl.getAttribute('w:val') || gsEl.getAttribute('val') || '1', 10) || 1)
              : 1;
            const vmEl = tcPr ? tcPr.getElementsByTagNameNS('*', 'vMerge')[0] : null;
            const vmVal = vmEl ? vmEl.getAttribute('w:val') || vmEl.getAttribute('val') || 'continue' : null;
            const paras = Array.from(tcEl.getElementsByTagNameNS('*', 'p'))
              .map((p) =>
                Array.from(p.getElementsByTagNameNS('*', 't'))
                  .map((t) => t.textContent)
                  .join('')
                  .trim()
              )
              .filter(Boolean);
            const text = paras.join('\n').trim();

            if (vmEl && vmVal !== 'restart') {
              const origin = activeVMerge[colCursor];
              if (origin) {
                origin.rowspan = (origin.rowspan || 1) + 1;
                if (text && !origin.text) origin.text = text;
              }
              colCursor += colspan;
            } else {
              const cellObj: RichCell = { text, colspan, rowspan: 1, colIdx: colCursor };
              rowCells.push(cellObj);
              for (let k = 0; k < colspan; k++) {
                activeVMerge[colCursor + k] = vmEl && vmVal === 'restart' ? cellObj : null;
              }
              colCursor += colspan;
            }
          });
          if (rowCells.length) rawRows.push(rowCells);
        });
        if (rawRows.length) {
          blocks.push({ kind: 'table', title: `Word Table ${tblNum}`, rows: rawRows });
        }
      }
    }
    return { fileName: file.name, kind: 'word', blocks };
  }

  if (ext === 'doc') {
    const txt = await file.text();
    if (/<table/i.test(txt)) {
      const doc = new DOMParser().parseFromString(txt, 'text/html');
      const blocks: RichBlock[] = [];
      let tblNum = 0;
      Array.from(doc.querySelectorAll('table')).forEach((tbl) => {
        tblNum++;
        const rows: RichCell[][] = [];
        Array.from(tbl.querySelectorAll('tr')).forEach((tr) => {
          const cells: RichCell[] = [];
          Array.from(tr.querySelectorAll('th,td')).forEach((td) => {
            cells.push({
              text: ((td as HTMLElement).innerText || td.textContent || '').replace(/\s+/g, ' ').trim(),
              colspan: Math.max(1, parseInt(td.getAttribute('colspan') || '1', 10) || 1),
              rowspan: Math.max(1, parseInt(td.getAttribute('rowspan') || '1', 10) || 1),
            });
          });
          if (cells.length) rows.push(cells);
        });
        if (rows.length) blocks.push({ kind: 'table', title: `Document Table ${tblNum}`, rows });
      });
      return { fileName: file.name, kind: 'word', blocks };
    }
    const legacy = await parseLegacyDoc(file);
    return {
      fileName: file.name,
      kind: 'word',
      blocks: Object.entries(legacy).map(([k, rows]) => ({
        kind: 'table',
        title: k,
        rows: rows.map((r) => r.map((t) => ({ text: t, colspan: 1, rowspan: 1 }))),
      })),
    };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    const buf = await file.arrayBuffer();
    const probe = new TextDecoder('utf-8').decode(new Uint8Array(buf, 0, Math.min(400, buf.byteLength)));
    if (/<table/i.test(probe)) {
      const txt = await file.text();
      const doc = new DOMParser().parseFromString(txt, 'text/html');
      const blocks: RichBlock[] = [];
      Array.from(doc.querySelectorAll('table')).forEach((tbl, i) => {
        const rows: RichCell[][] = Array.from(tbl.querySelectorAll('tr')).map((tr) =>
          Array.from(tr.querySelectorAll('th,td')).map((td) => ({
            text: (td.textContent || '').replace(/\s+/g, ' ').trim(),
            colspan: Math.max(1, parseInt(td.getAttribute('colspan') || '1', 10) || 1),
            rowspan: Math.max(1, parseInt(td.getAttribute('rowspan') || '1', 10) || 1),
          }))
        );
        if (rows.length) blocks.push({ kind: 'table', title: `Table ${i + 1}`, rows });
      });
      return { fileName: file.name, kind: 'excel', blocks };
    }

    const wb = XLSX.read(buf, { type: 'array' });
    const blocks: RichBlock[] = [];
    for (const shName of wb.SheetNames) {
      const ws = wb.Sheets[shName];
      if (!ws || !ws['!ref']) continue;
      const range = XLSX.utils.decode_range(ws['!ref']);
      const merges = ws['!merges'] || [];
      const mergeStart = new Map<string, { rowspan: number; colspan: number }>();
      const mergeCovered = new Set<string>();
      for (const mg of merges) {
        mergeStart.set(`${mg.s.r},${mg.s.c}`, {
          rowspan: mg.e.r - mg.s.r + 1,
          colspan: mg.e.c - mg.s.c + 1,
        });
        for (let r = mg.s.r; r <= mg.e.r; r++) {
          for (let c = mg.s.c; c <= mg.e.c; c++) {
            if (r !== mg.s.r || c !== mg.s.c) mergeCovered.add(`${r},${c}`);
          }
        }
      }
      const rows: RichCell[][] = [];
      for (let r = range.s.r; r <= range.e.r; r++) {
        const rowCells: RichCell[] = [];
        let hasContent = false;
        for (let c = range.s.c; c <= range.e.c; c++) {
          if (mergeCovered.has(`${r},${c}`)) continue;
          const addr = XLSX.utils.encode_cell({ r, c });
          const cell = ws[addr] as XLSX.CellObject | undefined;
          const txt = cell ? String(cell.w ?? cell.v ?? '').trim() : '';
          if (txt) hasContent = true;
          const mg = mergeStart.get(`${r},${c}`);
          rowCells.push({ text: txt, colspan: mg ? mg.colspan : 1, rowspan: mg ? mg.rowspan : 1 });
        }
        if (hasContent || rowCells.some((x) => x.rowspan > 1)) rows.push(rowCells);
      }
      if (rows.length) blocks.push({ kind: 'table', title: shName, rows });
    }
    return { fileName: file.name, kind: 'excel', blocks };
  }

  return null;
}

function expandRichTableToMatrix(richRows: RichCell[][]): string[][] {
  const matrix: string[][] = [];
  for (let r = 0; r < richRows.length; r++) {
    if (!matrix[r]) matrix[r] = [];
    let c = 0;
    for (const cell of richRows[r]) {
      while (matrix[r][c] !== undefined) c++;
      const cs = cell.colspan || 1;
      const rs = cell.rowspan || 1;
      for (let dr = 0; dr < rs; dr++) {
        if (!matrix[r + dr]) matrix[r + dr] = [];
        for (let dc = 0; dc < cs; dc++) {
          matrix[r + dr][c + dc] = dr === 0 && dc === 0 ? cell.text : dr > 0 ? '' : cell.text;
        }
      }
      c += cs;
    }
  }
  const maxCols = Math.max(0, ...matrix.map((r) => r.length));
  return matrix.map((r) => {
    const out = Array<string>(maxCols).fill('');
    for (let i = 0; i < r.length; i++) out[i] = String(r[i] ?? '').trim();
    return out;
  });
}

export interface ExtractedTimetable {
  className: string;
  isFacultySheet: boolean;
  meta: {
    department: string;
    academicYear: string;
    yearSem: string;
    section: string;
    hallNo: string;
    wef: string;
    chiefMentor: string;
    facultyName: string;
  };
  slots: BellSlot[];
  grid: Record<DayName, string[]>;
  courses: {
    type: string;
    code: string;
    title: string;
    abbrev: string;
    facultyName: string;
    credit: number;
    hours: number;
  }[];
}

export function extractTimetablesFromRichDoc(richDoc: RichDoc | null): ExtractedTimetable[] {
  if (!richDoc?.blocks?.length) return [];
  const tables = richDoc.blocks.filter((b): b is RichBlockTable => b.kind === 'table');
  const found: ExtractedTimetable[] = [];

  for (const tbl of tables) {
    const mat = expandRichTableToMatrix(tbl.rows);
    const dayRowMap: Partial<Record<DayName, number>> = {};
    let startRowIdx = -1;
    let endRowIdx = -1;
    let periodNumRowIdx = -1;
    let courseHdrIdx = -1;
    const meta = {
      department: '',
      academicYear: '',
      yearSem: '',
      section: 'A',
      hallNo: '',
      wef: '',
      chiefMentor: '',
      facultyName: '',
    };

    for (let r = 0; r < mat.length; r++) {
      const row = mat[r];
      const c0 = (row[0] || '').trim();
      const joined = row.join(' | ');

      for (let c = 0; c < row.length; c++) {
        const k = row[c].toLowerCase().replace(/\s+/g, ' ').trim();
        const val = (row[c + 1] === ':' ? row[c + 2] : row[c + 1]) || '';
        if (/^department$/.test(k) && val) meta.department = val;
        else if (/^academic\s*year$/.test(k) && val) meta.academicYear = val;
        else if (/^year\s*\/?\s*sem/.test(k) && val) meta.yearSem = val;
        else if (/^section$/.test(k) && val) meta.section = val;
        else if (/^(lecturer\s*)?hall\s*no/.test(k) && val) meta.hallNo = val;
        else if (/^w\.?\s*e\.?\s*f/.test(k) && val) meta.wef = val;
        else if (/chief\s*mentor/.test(k) && val) meta.chiefMentor = val;
        else if (/^faculty\s*name$/.test(k) && val && !meta.facultyName) meta.facultyName = val;
      }

      if (/^start\s*time/i.test(c0)) startRowIdx = r;
      else if (/^end\s*time/i.test(c0)) endRowIdx = r;
      else if (row.filter((v) => /^\d+$/.test(v)).length >= 4 && periodNumRowIdx < 0) periodNumRowIdx = r;
      else if (/^(monday|tuesday|wednesday|thursday|friday|saturday)$/i.test(c0)) {
        const dNorm = ALL_DAYS.find((d) => d.toLowerCase() === c0.toLowerCase());
        if (dNorm) dayRowMap[dNorm] = r;
      }
      if (courseHdrIdx < 0 && /course\s*title/i.test(joined) && /(abbrev|code|hours)/i.test(joined)) {
        courseHdrIdx = r;
      }
    }

    if (Object.keys(dayRowMap).length < 3) continue;

    const headerRow = periodNumRowIdx >= 0 ? mat[periodNumRowIdx] : startRowIdx > 0 ? mat[startRowIdx - 1] : [];
    const startRow = startRowIdx >= 0 ? mat[startRowIdx] : [];
    const endRow = endRowIdx >= 0 ? mat[endRowIdx] : [];
    const monRow = dayRowMap.Monday !== undefined ? mat[dayRowMap.Monday] : [];
    const colCount = Math.max(headerRow.length, startRow.length, monRow.length);

    const detectedSlots: BellSlot[] = [];
    const periodColIndices: number[] = [];

    for (let c = 1; c < colCount; c++) {
      const hTxt = (headerRow[c] || '').replace(/\s+/g, ' ').trim();
      const mTxt = (monRow[c] || '').replace(/\s+/g, ' ').trim();
      const st24 = parseTimeTo24(startRow[c]);
      const en24 = parseTimeTo24(endRow[c]);

      if (/break|lunch|nap|recess|interval/i.test(hTxt)) {
        const timeMatch = hTxt.match(/(\d{1,2}:\d{2}\s*[AP]M?)\s*[-–to]+\s*(\d{1,2}:\d{2}\s*[AP]M?)/i);
        const lblOnly =
          hTxt.replace(/\d{1,2}:\d{2}\s*[AP]?M?\s*[-–to]+\s*\d{1,2}:\d{2}\s*[AP]?M?/gi, '').trim() || 'BREAK';
        detectedSlots.push({
          id: `sb_${c}`,
          type: 'break',
          label: lblOnly,
          start: timeMatch ? parseTimeTo24(timeMatch[1]) || '10:40' : st24 || '10:40',
          end: timeMatch ? parseTimeTo24(timeMatch[2]) || '11:00' : en24 || '11:00',
        });
      } else if (
        /mentor|assembly|prayer/i.test(mTxt) ||
        (!/^\d+$/.test(hTxt) && c === 1 && st24 && en24 && timeToMins(en24) - timeToMins(st24) <= 20)
      ) {
        detectedSlots.push({
          id: `sm_${c}`,
          type: 'mentor',
          label: mTxt || 'Mentor Mentee Meeting',
          start: st24 || '09:00',
          end: en24 || '09:10',
        });
      } else if (/^\d+$/.test(hTxt) || st24) {
        const pNum = /^\d+$/.test(hTxt) ? hTxt : String(periodColIndices.length + 1);
        periodColIndices.push(c);
        detectedSlots.push({
          id: `sp_${pNum}`,
          type: 'period',
          label: `P${pNum}`,
          start: st24 || '09:10',
          end: en24 || '09:55',
        });
      }
    }

    if (!periodColIndices.length) continue;

    const grid = {} as Record<DayName, string[]>;
    for (const d of ALL_DAYS) {
      const rIdx = dayRowMap[d];
      grid[d] = periodColIndices.map((ci) =>
        rIdx !== undefined ? String(mat[rIdx][ci] || '').replace(/\s+/g, ' ').trim() : ''
      );
    }

    const courses: ExtractedTimetable['courses'] = [];
    if (courseHdrIdx >= 0) {
      const cHdr = mat[courseHdrIdx].map((x) => x.toLowerCase());
      const idxType = cHdr.findIndex((x) => /type/.test(x));
      const idxCode = cHdr.findIndex((x) => /code/.test(x));
      const idxTitle = cHdr.findIndex((x) => /course\s*title|subject/.test(x));
      const idxAbbr = cHdr.findIndex((x) => /abbrev|short/.test(x));
      const idxFac = cHdr.findIndex((x) => /faculty|staff/.test(x));
      const idxCr = cHdr.findIndex((x) => /credit/.test(x));
      const idxHrs = cHdr.findIndex((x) => /hour|hrs/.test(x));

      for (let r = courseHdrIdx + 1; r < mat.length; r++) {
        const row = mat[r];
        if (row.some((x) => /^total\s*hours/i.test(x)) || row.some((x) => /^\*?course\s*type:/i.test(x))) break;
        const title = idxTitle >= 0 ? row[idxTitle] : '';
        const abbr = idxAbbr >= 0 ? row[idxAbbr] : '';
        if (!title && !abbr) continue;
        const type = (idxType >= 0 ? row[idxType] : 'T').toUpperCase() || 'T';
        const hrsNum = parseInt(String(idxHrs >= 0 ? row[idxHrs] : '').replace(/[^0-9]/g, ''), 10);
        const crNum = parseInt(String(idxCr >= 0 ? row[idxCr] : '').replace(/[^0-9]/g, ''), 10);
        courses.push({
          type,
          code: (idxCode >= 0 ? row[idxCode] : '—') || '—',
          title: title || abbr,
          abbrev: abbr || generateAbbrev(title, idxCode >= 0 ? row[idxCode] : ''),
          facultyName: (idxFac >= 0 ? row[idxFac] : meta.facultyName) || 'Unassigned Faculty',
          credit: Number.isFinite(crNum) ? crNum : 0,
          hours: Number.isFinite(hrsNum) ? hrsNum : 0,
        });
      }
    }

    const classLabel = meta.yearSem
      ? `${meta.yearSem}${meta.section ? ' ' + meta.section : ''}`.trim()
      : meta.facultyName
        ? `Faculty: ${meta.facultyName}`
        : tbl.title;

    found.push({
      className: classLabel,
      isFacultySheet: !meta.yearSem && Boolean(meta.facultyName),
      meta,
      slots: detectedSlots,
      grid,
      courses,
    });
  }

  return found;
}

export function buildStateFromExtractedTimetables(
  prevState: AppState,
  richDoc: RichDoc,
  adoptTimings: boolean
): { nextState?: AppState; count: number; error?: string } {
  const extracted = extractTimetablesFromRichDoc(richDoc).filter((x) => !x.isFacultySheet);
  if (!extracted.length) {
    return {
      count: 0,
      error: 'No Monday–Saturday Class Timetable grids detected. Use the Column Mapper instead.',
    };
  }

  const first = extracted[0];
  const slots =
    adoptTimings && first.slots.filter((s) => s.type === 'period').length >= 3
      ? first.slots
      : prevState.slots;
  const numP = getPeriods(slots).length;

  const faculty: Faculty[] = [];
  const workload: WorkloadItem[] = [];
  const classMeta: AppState['classMeta'] = {};
  const schedule: AppState['schedule'] = {};
  const saturdayLabels = { ...prevState.saturdayLabels };

  const getOrAddFac = (rawName: string): Faculty => {
    const name = String(rawName || 'Unassigned Faculty').trim() || 'Unassigned Faculty';
    let f = faculty.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!f) {
      f = {
        id: `fac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        designation: /dept/i.test(name) ? 'External Dept.' : 'Assistant Professor',
        color: FACULTY_PALETTE[faculty.length % FACULTY_PALETTE.length],
        tier: (/dept/i.test(name) ? 5 : Math.min(4, faculty.length + 1)) as Faculty['tier'],
        rank: faculty.length + 1,
        maxFirstHours: 2,
        maxConsecutive: 2,
        done: false,
      };
      faculty.push(f);
    }
    return f;
  };

  for (const item of extracted) {
    const clsName = item.className;
    classMeta[clsName] = {
      yearSem: item.meta.yearSem || clsName,
      section: item.meta.section || 'A',
      hallNo: item.meta.hallNo || first.meta.hallNo || prevState.meta.defaultHall || '',
      wef: item.meta.wef || first.meta.wef || prevState.meta.wef || '',
      chiefMentor: item.meta.chiefMentor || '',
    };

    const classWls: WorkloadItem[] = [];
    for (const c of item.courses) {
      const fac = getOrAddFac(c.facultyName);
      const isLab = c.type === 'L' || /\blab\b/i.test(`${c.title} ${c.abbrev}`);
      const wl: WorkloadItem = {
        id: `wl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        className: clsName,
        facultyId: fac.id,
        code: c.code,
        title: c.title,
        abbrev: c.abbrev,
        type: c.type,
        credit: c.credit || 0,
        hours: c.hours,
        blockSize: isLab ? 2 : 1,
        excludeClash: c.type === 'PW' || c.type === 'P',
        shapeIdx: workload.filter((w) => w.facultyId === fac.id).length % 8,
        color: SUBJECT_PALETTE[workload.length % SUBJECT_PALETTE.length],
      };
      workload.push(wl);
      classWls.push(wl);
    }

    const clsSched = {} as Record<DayName, (ScheduleCell | null)[]>;
    for (const d of ALL_DAYS) {
      const row: (ScheduleCell | null)[] = Array(numP).fill(null);
      const srcRow = item.grid[d] || [];
      for (let p = 0; p < numP; p++) {
        const rawLbl = String(srcRow[p] || '').trim();
        if (!rawLbl) continue;
        if (d === 'Saturday' && /placement|sas\s*vibes|activity/i.test(rawLbl)) {
          if (p < 2) saturdayLabels.first = rawLbl;
          else saturdayLabels.rest = rawLbl;
          continue;
        }
        const normLbl = rawLbl.toLowerCase().replace(/\s*\(lab\)\s*/g, '').replace(/[^a-z0-9]/g, '');
        let matched = classWls.find((w) => {
          const wa = w.abbrev.toLowerCase().replace(/[^a-z0-9]/g, '');
          return (
            wa === rawLbl.toLowerCase().replace(/[^a-z0-9]/g, '') ||
            wa === normLbl ||
            (wa === 'drce' && normLbl === 'drcc') ||
            (wa === 'drcc' && normLbl === 'drce')
          );
        });
        if (!matched) {
          const fac = getOrAddFac('Department Faculty');
          matched = {
            id: `wl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            className: clsName,
            facultyId: fac.id,
            code: '—',
            title: rawLbl,
            abbrev: rawLbl,
            type: /lab/i.test(rawLbl) ? 'L' : 'T',
            credit: 0,
            hours: 0,
            blockSize: /lab/i.test(rawLbl) ? 2 : 1,
            excludeClash: /^pw$/i.test(rawLbl),
            shapeIdx: workload.filter((w) => w.facultyId === fac.id).length % 8,
            color: SUBJECT_PALETTE[workload.length % SUBJECT_PALETTE.length],
          };
          workload.push(matched);
          classWls.push(matched);
        }
        row[p] = {
          workloadId: matched.id,
          facultyId: matched.facultyId,
          abbrev: rawLbl,
          className: clsName,
          isPriorityLock: true,
        };
      }
      clsSched[d] = row;
    }
    schedule[clsName] = clsSched;
  }

  return {
    count: extracted.length,
    nextState: {
      ...prevState,
      meta: {
        ...prevState.meta,
        department: first.meta.department || prevState.meta.department,
        academicYear: first.meta.academicYear || prevState.meta.academicYear,
        wef: first.meta.wef || prevState.meta.wef,
        defaultHall: first.meta.hallNo || prevState.meta.defaultHall,
      },
      classMeta,
      slots,
      saturdayLabels,
      faculty,
      workload,
      schedule,
      unavailable: {},
    },
  };
}

export function detectHeaderRow(rows: string[][]): number {
  const kw =
    /(faculty|teacher|staff|instructor|handled|class|year|sem|section|course|subject|paper|title|abbrev|short|code|hour|hrs|period|load|type|credit|ltp|l-t-p)/i;
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(25, rows.length); i++) {
    const score = (rows[i] || []).filter((c) => kw.test(String(c || ''))).length;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function autoMapColumns(headerRow: string[], sampleRows: string[][] = []): ColumnMapping {
  const map: ColumnMapping = {
    faculty: -1,
    className: -1,
    code: -1,
    title: -1,
    abbrev: -1,
    type: -1,
    credit: -1,
    hours: -1,
    blockSize: -1,
  };
  (headerRow || []).forEach((h, idx) => {
    const s = String(h || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s/-]/g, ' ')
      .trim();
    if (
      map.faculty < 0 &&
      /(faculty|staff|teacher|instructor|handled\s*by|professor|name)/.test(s) &&
      !/course|subject|class|paper|dept/.test(s)
    )
      map.faculty = idx;
    else if (map.className < 0 && /(class|year|sem|section|batch|branch|yr)/.test(s)) map.className = idx;
    else if (map.code < 0 && /(code|course\s*id|sub\s*code|paper\s*id)/.test(s)) map.code = idx;
    else if (map.abbrev < 0 && /(abbrev|short|alias|acronym|abbr)/.test(s)) map.abbrev = idx;
    else if (map.title < 0 && /(title|course|subject|paper|name\s*of)/.test(s)) map.title = idx;
    else if (map.type < 0 && /(type|category|mode|t\/l)/.test(s)) map.type = idx;
    else if (map.credit < 0 && /(credit|cr\b|pts)/.test(s)) map.credit = idx;
    else if (map.hours < 0 && /(hour|hrs|period|load|ltp|l-t-p|weekly|contact|total)/.test(s)) map.hours = idx;
    else if (map.blockSize < 0 && /(block|consec|lab\s*hr|duration)/.test(s)) map.blockSize = idx;
  });

  if (map.title < 0 && map.abbrev < 0 && sampleRows.length) {
    const colCount = Math.max(...sampleRows.map((r) => r.length), (headerRow || []).length);
    let longestTextCol = -1;
    let longestAvg = 0;
    for (let c = 0; c < colCount; c++) {
      if (Object.values(map).includes(c)) continue;
      const vals = sampleRows.map((r) => String(r[c] || '').trim()).filter(Boolean);
      if (!vals.length) continue;
      const avg = vals.reduce((a, v) => a + v.length, 0) / vals.length;
      const numericRatio = vals.filter((v) => /^\d+(\.\d+)?$/.test(v)).length / vals.length;
      if (numericRatio < 0.5 && avg > longestAvg) {
        longestAvg = avg;
        longestTextCol = c;
      }
    }
    if (longestTextCol >= 0) map.title = longestTextCol;
  }

  return map;
}

function parseHoursValue(raw: string): number {
  const s = String(raw || '').trim();
  const ltp = s.match(/^(\d+)\s*[-–:]\s*(\d+)\s*[-–:]\s*(\d+)$/);
  if (ltp) return Number(ltp[1]) + Number(ltp[2]) + Number(ltp[3]);
  const n = parseFloat(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 4;
}

export function applyMappedWorkload(
  prevState: AppState,
  mapper: UploadMapperState
): { nextState?: AppState; importedCount: number; updatedCount: number; error?: string } {
  if (mapper.mapping.title < 0 && mapper.mapping.abbrev < 0) {
    return {
      importedCount: 0,
      updatedCount: 0,
      error: 'Please map at least the Course Title or Abbreviation column.',
    };
  }

  const targetSheets = mapper.importAllSheets ? mapper.sheetNames : [mapper.selectedSheet];
  const extracted: {
    facName: string;
    clsName: string;
    code: string;
    title: string;
    abbrev: string;
    type: string;
    credit: number;
    hours: number;
    blockSize: number;
  }[] = [];

  for (const shName of targetSheets) {
    const rows = mapper.sheets[shName] || [];
    const hdrIdx = mapper.importAllSheets ? detectHeaderRow(rows) : mapper.headerRowIdx;
    let lastFac = '';
    let lastCls = '';
    for (let r = hdrIdx + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      if (row.some((c) => /^total(\s+hours)?$/i.test(String(c || '').trim()))) continue;
      if (row.some((c) => /^\*?course\s*type:/i.test(String(c || '').trim()))) continue;

      let facName = mapper.mapping.faculty >= 0 ? String(row[mapper.mapping.faculty] || '').trim() : '';
      let clsName = mapper.mapping.className >= 0 ? String(row[mapper.mapping.className] || '').trim() : '';
      const title = mapper.mapping.title >= 0 ? String(row[mapper.mapping.title] || '').trim() : '';
      const abbrevRaw = mapper.mapping.abbrev >= 0 ? String(row[mapper.mapping.abbrev] || '').trim() : '';
      const code = mapper.mapping.code >= 0 ? String(row[mapper.mapping.code] || '').trim() : '—';
      if (!title && !abbrevRaw) continue;

      if (mapper.carryDown) {
        if (facName) lastFac = facName;
        else facName = lastFac;
        if (clsName) lastCls = clsName;
        else clsName = lastCls;
      }

      const type =
        (mapper.mapping.type >= 0 ? String(row[mapper.mapping.type] || 'T').trim().toUpperCase() : 'T') || 'T';
      const creditRaw =
        mapper.mapping.credit >= 0
          ? parseInt(String(row[mapper.mapping.credit] || '').replace(/[^0-9]/g, ''), 10)
          : 3;
      const hours = mapper.mapping.hours >= 0 ? parseHoursValue(row[mapper.mapping.hours]) : 4;
      const isLab = type === 'L' || /\blab\b/i.test(`${title} ${abbrevRaw}`);
      const blockSize =
        mapper.mapping.blockSize >= 0
          ? parseInt(row[mapper.mapping.blockSize], 10) || (isLab ? 2 : 1)
          : isLab
            ? 2
            : 1;

      extracted.push({
        facName: facName || 'Unassigned Faculty',
        clsName:
          clsName ||
          (shName && !/^(pasted|word table|pdf page|all pdf|smart combined)/i.test(shName)
            ? shName
            : 'Class A'),
        code: code || '—',
        title: title || abbrevRaw,
        abbrev: abbrevRaw || generateAbbrev(title, code),
        type,
        credit: Number.isFinite(creditRaw) ? creditRaw : 0,
        hours,
        blockSize: Math.max(1, Math.min(3, blockSize)),
      });
    }
  }

  if (!extracted.length) {
    return {
      importedCount: 0,
      updatedCount: 0,
      error: '0 course rows detected with this Header Row # and Column Mapping.',
    };
  }

  const faculty = mapper.mode === 'replace' ? [] : prevState.faculty.map((f) => ({ ...f }));
  const workload = mapper.mode === 'replace' ? [] : prevState.workload.map((w) => ({ ...w }));
  const schedule = mapper.mode === 'replace' ? {} : prevState.schedule;
  const unavailable = mapper.mode === 'replace' ? {} : prevState.unavailable;
  let importedCount = 0;
  let updatedCount = 0;

  const getOrCreateFac = (rawName: string): Faculty => {
    const name = String(rawName || 'Faculty').trim() || 'Faculty';
    let f = faculty.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!f) {
      f = {
        id: `fac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        color: FACULTY_PALETTE[faculty.length % FACULTY_PALETTE.length],
        tier: Math.min(4, faculty.length + 1) as Faculty['tier'],
        rank: faculty.length + 1,
        maxFirstHours: 2,
        maxConsecutive: 2,
        done: false,
      };
      faculty.push(f);
    }
    return f;
  };

  for (const item of extracted) {
    const fac = getOrCreateFac(item.facName);
    if (mapper.mode === 'update') {
      const existing = workload.find(
        (w) =>
          w.className.toLowerCase() === item.clsName.toLowerCase() &&
          (w.abbrev.toLowerCase() === item.abbrev.toLowerCase() ||
            (item.code !== '—' && w.code.toLowerCase() === item.code.toLowerCase()))
      );
      if (existing) {
        existing.facultyId = fac.id;
        existing.title = item.title;
        existing.code = item.code;
        existing.type = item.type;
        existing.credit = item.credit;
        existing.hours = item.hours;
        existing.blockSize = item.blockSize;
        existing.excludeClash = item.type === 'PW' || item.type === 'P';
        updatedCount++;
        continue;
      }
    }

    const existingForFac = workload.filter((w) => w.facultyId === fac.id).length;
    workload.push({
      id: `wl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      className: item.clsName,
      facultyId: fac.id,
      code: item.code,
      title: item.title,
      abbrev: item.abbrev,
      type: item.type,
      credit: item.credit,
      hours: item.hours,
      blockSize: item.blockSize,
      excludeClash: item.type === 'PW' || item.type === 'P',
      shapeIdx: existingForFac % 8,
      color: SUBJECT_PALETTE[workload.length % SUBJECT_PALETTE.length],
    });
    importedCount++;
  }

  return {
    importedCount,
    updatedCount,
    nextState: { ...prevState, faculty, workload, schedule, unavailable },
  };
}
