import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ALL_DAYS,
  COURSE_TYPES,
  FACULTY_PALETTE,
  SHAPE_VARIANTS,
  SUBJECT_PALETTE,
  TIER_LABELS,
} from '../data/presets';
import type {
  AppState,
  ColumnMapping,
  Faculty,
  RichDoc,
  UploadMapperState,
  WorkloadItem,
} from '../types';
import { exportSampleWorkloadExcel, downloadBlob, downloadWordDocument } from '../utils/exporters';
import {
  applyMappedWorkload,
  autoMapColumns,
  buildStateFromExtractedTimetables,
  detectHeaderRow,
  extractTimetablesFromRichDoc,
  parseCsvRfc4180,
  parseExactDocumentFile,
  parseUploadedFile,
} from '../utils/parsers';
import {
  countFacultyHours,
  getClassNames,
  getPeriods,
  getSortedFaculty,
  getTeachDays,
} from '../utils/scheduler';
import { ExactDocViewer } from './ExactDocViewer';
import { Modal } from './Modal';
import { ShapeIcon } from './ShapeIcon';

interface Step2WorkloadProps {
  state: AppState;
  colorMode: 'faculty' | 'unique';
  exactDoc: RichDoc | null;
  onSetExactDoc: (doc: RichDoc | null) => void;
  onMutate: (fn: (draft: AppState) => AppState, toastMsg?: string) => void;
  onConfirm: (title: string, text: string, onYes: () => void) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onNext: () => void;
  onOpenExactInStep5: () => void;
}

export function Step2Workload({
  state,
  colorMode,
  exactDoc,
  onSetExactDoc,
  onMutate,
  onConfirm,
  onToast,
  onNext,
  onOpenExactInStep5,
}: Step2WorkloadProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const exactFileRef = useRef<HTMLInputElement>(null);

  const [dragOver, setDragOver] = useState(false);
  const [uploadMapper, setUploadMapper] = useState<UploadMapperState | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);
  const [showExactViewer, setShowExactViewer] = useState(false);
  const [adoptDocTimings, setAdoptDocTimings] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('__ALL__');
  const [facultyFilter, setFacultyFilter] = useState('__ALL__');

  // Modals
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [addFacOpen, setAddFacOpen] = useState(false);
  const [newFacName, setNewFacName] = useState('');
  const [newFacDesig, setNewFacDesig] = useState('Assistant Professor');
  const [newFacTier, setNewFacTier] = useState<Faculty['tier']>(4);

  const sortedFac = getSortedFaculty(state.faculty);
  const classes = getClassNames(state);
  const weeklyCap = getPeriods(state.slots).length * getTeachDays(state).length;
  const totalReqHrs = state.workload
    .filter((w) => !w.excludeClash)
    .reduce((s, w) => s + (Number(w.hours) || 0), 0);
  const labCount = state.workload.filter((w) => w.blockSize >= 2).length;

  const filteredWorkload = state.workload.filter((w) => {
    if (classFilter !== '__ALL__' && w.className !== classFilter) return false;
    if (facultyFilter !== '__ALL__' && w.facultyId !== facultyFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const facName = state.faculty.find((f) => f.id === w.facultyId)?.name || '';
      const hit =
        w.title.toLowerCase().includes(q) ||
        w.abbrev.toLowerCase().includes(q) ||
        w.code.toLowerCase().includes(q) ||
        w.className.toLowerCase().includes(q) ||
        facName.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const handleWorkloadFile = async (file: File) => {
    setStatusBanner({ type: 'warning', text: `Reading "${file.name}"...` });
    try {
      const ext = (file.name.split('.').pop() || '').toLowerCase();
      if (['docx', 'doc', 'xlsx', 'xls'].includes(ext)) {
        try {
          const rich = await parseExactDocumentFile(file);
          if (rich?.blocks.length) {
            onSetExactDoc(rich);
            const detected = extractTimetablesFromRichDoc(rich).filter((x) => !x.isFacultySheet);
            setShowExactViewer(detected.length > 0);
          }
        } catch {
          // Proceed with tabular mapper even if rich view fails
        }
      }

      const parsed = await parseUploadedFile(file);
      if (parsed.type === 'json' && parsed.data?.workload) {
        onMutate(() => parsed.data, `Loaded JSON project "${file.name}"`);
        setStatusBanner({ type: 'success', text: `Loaded JSON project "${file.name}".` });
        setUploadMapper(null);
        return;
      }

      if (parsed.type === 'sheets') {
        const sheetNames = Object.keys(parsed.sheets);
        if (!sheetNames.length) throw new Error('No readable sheets or tables found.');
        const selectedSheet = sheetNames[0];
        const rows = parsed.sheets[selectedSheet];
        const hdrIdx = detectHeaderRow(rows);
        setUploadMapper({
          fileName: file.name,
          sheets: parsed.sheets,
          sheetNames,
          selectedSheet,
          importAllSheets: false,
          headerRowIdx: hdrIdx,
          carryDown: true,
          mode: 'replace',
          mapping: autoMapColumns(rows[hdrIdx] || [], rows.slice(hdrIdx + 1, hdrIdx + 8)),
        });
        setStatusBanner({
          type: 'success',
          text: `Parsed "${file.name}" (${sheetNames.length} sheet/table, ${rows.length} rows). Verify mapping below to import.`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setStatusBanner({ type: 'error', text: `Upload error (${file.name}): ${msg}` });
      onToast(msg, 'error');
    }
  };

  const handleExactFile = async (file: File) => {
    try {
      const rich = await parseExactDocumentFile(file);
      if (!rich?.blocks.length) throw new Error('No tables found in document.');
      onSetExactDoc(rich);
      setShowExactViewer(true);
      const found = extractTimetablesFromRichDoc(rich).filter((x) => !x.isFacultySheet);
      onToast(
        found.length
          ? `Exact view ready (${found.length} timetable grid${found.length > 1 ? 's' : ''} detected)`
          : `Exact document view loaded for "${file.name}"`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Exact view failed', 'error');
    }
  };

  const commitMapped = () => {
    if (!uploadMapper) return;
    const res = applyMappedWorkload(state, uploadMapper);
    if (res.error || !res.nextState) {
      setStatusBanner({ type: 'error', text: res.error || 'Could not import workload.' });
      onToast(res.error || 'Import failed', 'error');
      return;
    }
    onMutate(() => res.nextState!);
    setUploadMapper(null);
    const msg =
      uploadMapper.mode === 'update'
        ? `Updated ${res.updatedCount} course(s) and added ${res.importedCount} new course(s).`
        : `Imported ${res.importedCount} course allocation(s).`;
    setStatusBanner({ type: 'success', text: msg });
    onToast(msg, 'success');
  };

  const loadExactIntoWorkspace = () => {
    if (!exactDoc) return;
    const res = buildStateFromExtractedTimetables(state, exactDoc, adoptDocTimings);
    if (res.error || !res.nextState) {
      onToast(res.error || 'No timetable grid found', 'warning');
      return;
    }
    onMutate(() => res.nextState!, `Loaded ${res.count} exact Class Timetable(s) from "${exactDoc.fileName}"`);
  };

  const updateWorkload = (id: string, patch: Partial<WorkloadItem>, syncAbbrev = false) => {
    onMutate((prev) => {
      const workload = prev.workload.map((w) => (w.id === id ? { ...w, ...patch } : w));
      if (!syncAbbrev || !patch.abbrev) return { ...prev, workload };
      const schedule = { ...prev.schedule };
      for (const cls of Object.keys(schedule)) {
        const clsObj = { ...schedule[cls] };
        for (const d of ALL_DAYS) {
          clsObj[d] = (clsObj[d] || []).map((c) =>
            c && c.workloadId === id ? { ...c, abbrev: patch.abbrev! } : c
          );
        }
        schedule[cls] = clsObj;
      }
      return { ...prev, workload, schedule };
    });
  };

  const deleteWorkload = (id: string) => {
    onMutate((prev) => {
      const workload = prev.workload.filter((w) => w.id !== id);
      const schedule = { ...prev.schedule };
      for (const cls of Object.keys(schedule)) {
        const clsObj = { ...schedule[cls] };
        for (const d of ALL_DAYS) {
          clsObj[d] = (clsObj[d] || []).map((c) => (c && c.workloadId === id ? null : c));
        }
        schedule[cls] = clsObj;
      }
      return { ...prev, workload, schedule };
    }, 'Deleted course');
  };

  const addCourse = () => {
    onMutate((prev) => {
      const sorted = getSortedFaculty(prev.faculty);
      const facId = sorted[0]?.id || '';
      const countForFac = prev.workload.filter((w) => w.facultyId === facId).length;
      const defaultClass = getClassNames(prev)[0] || 'II / IV A';
      const item: WorkloadItem = {
        id: `wl_${Date.now()}`,
        className: classFilter !== '__ALL__' ? classFilter : defaultClass,
        facultyId: facultyFilter !== '__ALL__' ? facultyFilter : facId,
        code: 'CE000',
        title: 'New Course',
        abbrev: `SUB${prev.workload.length + 1}`,
        type: 'T',
        credit: 3,
        hours: 4,
        blockSize: 1,
        excludeClash: false,
        shapeIdx: countForFac % 8,
        color: SUBJECT_PALETTE[prev.workload.length % SUBJECT_PALETTE.length],
      };
      return { ...prev, workload: [...prev.workload, item] };
    }, 'Added course row');
  };

  const reorderFaculty = (facId: string, dir: -1 | 1) => {
    onMutate((prev) => {
      const sorted = getSortedFaculty(prev.faculty);
      const idx = sorted.findIndex((f) => f.id === facId);
      const swapIdx = idx + dir;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return prev;
      const nextFacs = prev.faculty.map((f) => ({ ...f }));
      const a = nextFacs.find((f) => f.id === sorted[idx].id)!;
      const b = nextFacs.find((f) => f.id === sorted[swapIdx].id)!;
      if (a.tier !== b.tier) {
        const tmp = a.tier;
        a.tier = b.tier;
        b.tier = tmp;
      }
      const re = getSortedFaculty(nextFacs);
      const iA = re.findIndex((f) => f.id === a.id);
      const iB = re.findIndex((f) => f.id === b.id);
      if (iA >= 0 && iB >= 0) [re[iA], re[iB]] = [re[iB], re[iA]];
      re.forEach((f, k) => {
        const target = nextFacs.find((x) => x.id === f.id);
        if (target) target.rank = k + 1;
      });
      return { ...prev, faculty: nextFacs };
    });
  };

  const detectedTTs = exactDoc
    ? extractTimetablesFromRichDoc(exactDoc).filter((x) => !x.isFacultySheet)
    : [];

  const sampleCsv = () => {
    const csv = [
      'Faculty Name,Class,Code,Course Title,Abbrev,Type,Credit,Hours,BlockSize',
      'Mr. B. K. Bharatvaj Bhalaji,II / IV A,CE25401,Strength of Materials II,SOM-II,T,3,5,1',
      'Mr. B. K. Bharatvaj Bhalaji,II / IV A,CE25C07,Fluid Mechanics Lab,FMM Lab,L,2,2,2',
      'Mr. R. Prabhu,II / IV A,CE25404,Design of RCC Elements,DRCC,T,3,5,1',
      'Mr. C. Mohanasundaram,III / VI A,CE3602,Structural Analysis II,SA-II,T,3,5,1',
    ].join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv' }), 'SchedulRank_Sample_Workload.csv');
  };

  const sampleWord = () => {
    const tbl = `<h3>Department Workload Allocation</h3><table><thead><tr><th>Faculty Name</th><th>Class</th><th>Code</th><th>Course Title</th><th>Abbrev</th><th>Type</th><th>Hours</th><th>BlockSize</th></tr></thead><tbody>
      <tr><td>Mr. B. K. Bharatvaj Bhalaji</td><td>II / IV A</td><td>CE25401</td><td>Strength of Materials II</td><td>SOM-II</td><td>T</td><td>5</td><td>1</td></tr>
      <tr><td>Mr. B. K. Bharatvaj Bhalaji</td><td>II / IV A</td><td>CE25C07</td><td>Fluid Mechanics Lab</td><td>FMM Lab</td><td>L</td><td>2</td><td>2</td></tr>
      <tr><td>Mr. R. Prabhu</td><td>II / IV A</td><td>CE25404</td><td>Design of RCC Elements</td><td>DRCC</td><td>T</td><td>5</td><td>1</td></tr>
      <tr><td>Mr. C. Mohanasundaram</td><td>III / VI A</td><td>CE3602</td><td>Structural Analysis II</td><td>SA-II</td><td>T</td><td>5</td><td>1</td></tr>
    </tbody></table>`;
    downloadWordDocument('SchedulRank_Sample_Workload.doc', tbl);
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv,.tsv,.txt,.docx,.doc,.pdf,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleWorkloadFile(f);
        }}
      />
      <input
        ref={exactFileRef}
        type="file"
        accept=".docx,.doc,.xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void handleExactFile(f);
        }}
      />

      {statusBanner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            statusBanner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : statusBanner.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            aria-label="Dismiss status message"
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Exact Uploaded Document Viewer */}
      {exactDoc && showExactViewer && (
        <section className="rounded-xl border border-teal-300 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-200 bg-teal-50/70 px-5 py-3">
            <div>
              <h3 className="text-sm font-bold text-teal-950">Exact Document View — {exactDoc.fileName}</h3>
              <p className="text-xs text-teal-800 mt-0.5 tabular-nums">
                {exactDoc.blocks.filter((b) => b.kind === 'table').length} table(s)
                {detectedTTs.length > 0 && ` · ${detectedTTs.length} class timetable(s) detected`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {detectedTTs.length > 0 && (
                <>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={adoptDocTimings}
                      onChange={(e) => setAdoptDocTimings(e.target.checked)}
                    />
                    Adopt timings
                  </label>
                  <button
                    type="button"
                    onClick={loadExactIntoWorkspace}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Load into Workspace
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onOpenExactInStep5}
                className="rounded-md border border-teal-300 bg-white px-2.5 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50"
              >
                Open in Step 5
              </button>
              <button
                type="button"
                onClick={() => setShowExactViewer(false)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Hide
              </button>
            </div>
          </div>
          <div className="max-h-[420px] overflow-y-auto p-4">
            <ExactDocViewer doc={exactDoc} />
          </div>
        </section>
      )}

      {/* Interactive Column Mapper */}
      {uploadMapper && (
        <section className="rounded-xl border border-indigo-400 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-indigo-50/70 px-5 py-3">
            <div>
              <h3 className="text-sm font-bold text-indigo-950">Column Mapper — {uploadMapper.fileName}</h3>
              <p className="text-xs text-indigo-800 mt-0.5 tabular-nums">
                {(uploadMapper.sheets[uploadMapper.selectedSheet] || []).length} rows in &ldquo;{uploadMapper.selectedSheet}&rdquo;
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={commitMapped}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Import Mapped Workload
              </button>
              <button
                type="button"
                onClick={() => setUploadMapper(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Worksheet / Table</span>
                <select
                  value={uploadMapper.selectedSheet}
                  onChange={(e) => {
                    const name = e.target.value;
                    const rows = uploadMapper.sheets[name] || [];
                    const hIdx = detectHeaderRow(rows);
                    setUploadMapper({
                      ...uploadMapper,
                      selectedSheet: name,
                      headerRowIdx: hIdx,
                      mapping: autoMapColumns(rows[hIdx] || [], rows.slice(hIdx + 1, hIdx + 8)),
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {uploadMapper.sheetNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Header Row # (1-based)</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, (uploadMapper.sheets[uploadMapper.selectedSheet] || []).length)}
                  value={uploadMapper.headerRowIdx + 1}
                  onChange={(e) => {
                    const idx = Math.max(0, (parseInt(e.target.value, 10) || 1) - 1);
                    const rows = uploadMapper.sheets[uploadMapper.selectedSheet] || [];
                    setUploadMapper({
                      ...uploadMapper,
                      headerRowIdx: idx,
                      mapping: autoMapColumns(rows[idx] || [], rows.slice(idx + 1, idx + 8)),
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Import Mode</span>
                <select
                  value={uploadMapper.mode}
                  onChange={(e) =>
                    setUploadMapper({
                      ...uploadMapper,
                      mode: e.target.value as UploadMapperState['mode'],
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="replace">Replace All</option>
                  <option value="update">Update / Merge Existing</option>
                  <option value="append">Append as New Rows</option>
                </select>
              </label>
              <div className="flex flex-col justify-end gap-1.5 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uploadMapper.carryDown}
                    onChange={(e) => setUploadMapper({ ...uploadMapper, carryDown: e.target.checked })}
                  />
                  Carry down blank Faculty &amp; Class
                </label>
                {uploadMapper.sheetNames.length > 1 && (
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={uploadMapper.importAllSheets}
                      onChange={(e) =>
                        setUploadMapper({ ...uploadMapper, importAllSheets: e.target.checked })
                      }
                    />
                    Import all {uploadMapper.sheetNames.length} sheets
                  </label>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
              {(
                [
                  ['faculty', 'Faculty Name'],
                  ['className', 'Class / Year-Sem'],
                  ['title', 'Course Title'],
                  ['abbrev', 'Abbreviation'],
                  ['code', 'Course Code'],
                  ['type', 'Type (T/L/TWL)'],
                  ['credit', 'Credits'],
                  ['hours', 'Hours / L-T-P'],
                  ['blockSize', 'Block Size'],
                ] as [keyof ColumnMapping, string][]
              ).map(([field, label]) => {
                const hdrRow = uploadMapper.sheets[uploadMapper.selectedSheet]?.[uploadMapper.headerRowIdx] || [];
                return (
                  <label key={field} className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-600">{label}</span>
                    <select
                      value={uploadMapper.mapping[field]}
                      onChange={(e) =>
                        setUploadMapper({
                          ...uploadMapper,
                          mapping: { ...uploadMapper.mapping, [field]: Number(e.target.value) },
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                    >
                      <option value={-1}>— None —</option>
                      {hdrRow.map((h, i) => (
                        <option key={i} value={i}>
                          Col {i + 1}: {h || '(empty)'}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>

            <div className="max-h-48 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50">
                  <tr>
                    {(uploadMapper.sheets[uploadMapper.selectedSheet]?.[uploadMapper.headerRowIdx] || []).map(
                      (h, i) => (
                        <th
                          key={i}
                          className="border-b border-slate-200 px-2.5 py-1.5 text-left font-semibold text-slate-600 whitespace-nowrap"
                        >
                          {h || `Col ${i + 1}`}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(uploadMapper.sheets[uploadMapper.selectedSheet] || [])
                    .slice(uploadMapper.headerRowIdx + 1, uploadMapper.headerRowIdx + 7)
                    .map((r, ri) => (
                      <tr key={ri} className="border-b border-slate-100">
                        {(
                          uploadMapper.sheets[uploadMapper.selectedSheet]?.[uploadMapper.headerRowIdx] || []
                        ).map((_, ci) => (
                          <td key={ci} className="px-2.5 py-1.5 text-slate-700 whitespace-nowrap">
                            {r[ci] || ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* Main 2-column layout: Workload + Hierarchy Ladder */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_350px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          {/* Import Panel */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Import Workload or Timetable</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Excel (.xlsx, .xls, .csv) · Word (.docx, .doc) · PDF · JSON
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" /> Browse File
                </button>
                <button
                  type="button"
                  onClick={() => exactFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100 whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" /> Exact Word/Excel TT
                </button>
                {exactDoc && (
                  <button
                    type="button"
                    onClick={() => setShowExactViewer((v) => !v)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {showExactViewer ? 'Hide Doc' : 'Show Uploaded Doc'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPasteModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" /> Paste Table
                </button>
                <button
                  type="button"
                  onClick={exportSampleWorkloadExcel}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" /> Sample .xlsx
                </button>
                <button
                  type="button"
                  onClick={sampleWord}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" /> .doc
                </button>
                <button
                  type="button"
                  onClick={sampleCsv}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" /> .csv
                </button>
              </div>
            </div>

            <div className="p-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files[0];
                  if (f) void handleWorkloadFile(f);
                }}
                className={`w-full rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors ${
                  dragOver
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-900'
                    : 'border-slate-300 bg-slate-50/70 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40'
                }`}
              >
                <div className="text-xs font-semibold text-slate-800">
                  Drop Excel, Word, CSV, PDF, or JSON here — or click to browse
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Automatically detects headers, L-T-P hours, merged cells, and existing class timetables.
                </div>
              </button>
            </div>
          </section>

          {/* Workload Table */}
          <section className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Course Workload Allocation</h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {state.workload.length} courses · {totalReqHrs} total hrs/wk · {labCount} lab blocks · {weeklyCap} slots/class
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addCourse}
                  className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Course
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onConfirm(
                      'Clear All Workload & Faculty',
                      'Remove all courses, faculty, and schedule slots so you can start from scratch?',
                      () =>
                        onMutate(
                          (p) => ({ ...p, workload: [], faculty: [], schedule: {}, unavailable: {} }),
                          'Cleared workload & schedule'
                        )
                    )
                  }
                  className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                >
                  Start Slot Picking →
                </button>
              </div>
            </div>

            {/* Search & Filter Toolbar */}
            <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search course, code, faculty..."
                  aria-label="Search workload courses"
                  className="w-full rounded-md border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
              <select
                aria-label="Filter by class"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="__ALL__">All Classes ({classes.length})</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by faculty"
                value={facultyFilter}
                onChange={(e) => setFacultyFilter(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="__ALL__">All Faculty ({sortedFac.length})</option>
                {sortedFac.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              {(searchQuery || classFilter !== '__ALL__' || facultyFilter !== '__ALL__') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setClassFilter('__ALL__');
                    setFacultyFilter('__ALL__');
                  }}
                  className="text-xs font-medium text-indigo-600 hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Class</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Faculty</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Abbrev</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Course Title</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Shape / Color</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Type</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap text-right">Cr</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap text-right">Hrs</th>
                    <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Block</th>
                    <th className="px-2 py-2.5 font-semibold w-9" aria-label="Delete" />
                  </tr>
                </thead>
                <tbody>
                  {filteredWorkload.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-5 py-8 text-center text-slate-500">
                        {state.workload.length === 0
                          ? 'No courses yet. Upload an Excel/Word/PDF file or click Add Course.'
                          : 'No courses match the active filters.'}
                      </td>
                    </tr>
                  ) : (
                    filteredWorkload.map((w) => {
                      const fac = state.faculty.find((f) => f.id === w.facultyId);
                      const dispCol = colorMode === 'unique' ? w.color : fac?.color || w.color;
                      const shName = SHAPE_VARIANTS[(w.shapeIdx || 0) % 8].name;
                      return (
                        <tr key={w.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              aria-label={`Class for ${w.abbrev}`}
                              value={w.className}
                              onChange={(e) => updateWorkload(w.id, { className: e.target.value || 'Class A' })}
                              className="w-20 rounded border border-transparent px-1.5 py-1 font-semibold text-slate-800 hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              aria-label={`Faculty for ${w.abbrev}`}
                              value={w.facultyId}
                              onChange={(e) => updateWorkload(w.id, { facultyId: e.target.value })}
                              className="max-w-[165px] rounded border border-transparent bg-transparent px-1 py-1 text-slate-700 hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            >
                              {sortedFac.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              aria-label={`Abbreviation for ${w.title}`}
                              value={w.abbrev}
                              onChange={(e) => updateWorkload(w.id, { abbrev: e.target.value || 'SUB' }, true)}
                              className="w-20 rounded border border-transparent px-1.5 py-1 font-mono font-bold text-slate-900 hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              aria-label={`Title for ${w.abbrev}`}
                              value={w.title}
                              onChange={(e) => updateWorkload(w.id, { title: e.target.value })}
                              className="min-w-[150px] w-full rounded border border-transparent px-1.5 py-1 text-slate-700 hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateWorkload(w.id, { shapeIdx: ((w.shapeIdx || 0) + 1) % 8 })}
                                aria-label={`Change shape for ${w.abbrev} (${shName})`}
                                title={`Shape: ${shName} (click to cycle)`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white hover:border-indigo-500"
                              >
                                <ShapeIcon shapeIdx={w.shapeIdx || 0} color={dispCol} size={12} />
                              </button>
                              <input
                                type="color"
                                aria-label={`Color for ${w.abbrev}`}
                                value={w.color || '#3730a3'}
                                onChange={(e) => updateWorkload(w.id, { color: e.target.value })}
                                className="h-5 w-5 cursor-pointer rounded-full border border-slate-300 bg-transparent p-0"
                              />
                            </div>
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              aria-label={`Type for ${w.abbrev}`}
                              value={w.type}
                              onChange={(e) =>
                                updateWorkload(w.id, {
                                  type: e.target.value,
                                  excludeClash: e.target.value === 'PW',
                                })
                              }
                              className="w-16 rounded border border-transparent bg-transparent px-1 py-1 text-slate-700 hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            >
                              {COURSE_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <input
                              type="number"
                              min={0}
                              max={20}
                              aria-label={`Credits for ${w.abbrev}`}
                              value={w.credit ?? 0}
                              onChange={(e) =>
                                updateWorkload(w.id, { credit: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-12 rounded border border-transparent px-1 py-1 text-right font-mono tabular-nums hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <input
                              type="number"
                              min={0}
                              max={35}
                              aria-label={`Weekly hours for ${w.abbrev}`}
                              value={w.hours}
                              onChange={(e) =>
                                updateWorkload(w.id, { hours: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-12 rounded border border-transparent px-1 py-1 text-right font-mono font-bold tabular-nums hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              aria-label={`Block size for ${w.abbrev}`}
                              value={w.blockSize}
                              onChange={(e) =>
                                updateWorkload(w.id, { blockSize: Number(e.target.value) || 1 })
                              }
                              className="w-14 rounded border border-transparent bg-transparent px-1 py-1 font-mono hover:border-slate-300 focus:border-indigo-500 focus:bg-white"
                            >
                              <option value={1}>1h</option>
                              <option value={2}>2h</option>
                              <option value={3}>3h</option>
                            </select>
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <button
                              type="button"
                              onClick={() => deleteWorkload(w.id)}
                              aria-label={`Delete ${w.abbrev}`}
                              className="inline-flex rounded p-1 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* 5-Tier Faculty Hierarchy Ladder */}
        <aside className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Faculty Hierarchy Ladder</h2>
              <p className="text-[11px] text-slate-500 mt-0.5">Rank 1 picks first and locks slots</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNewFacName('');
                setNewFacDesig('Assistant Professor');
                setNewFacTier(4);
                setAddFacOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Faculty
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {sortedFac.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No faculty members yet. Click <strong>+ Faculty</strong> or upload a workload file.
              </div>
            ) : (
              sortedFac.map((f, idx) => {
                const hrs = countFacultyHours(state, f.id);
                const subjCount = state.workload.filter((w) => w.facultyId === f.id).length;
                const overloaded = weeklyCap > 0 && hrs.target > weeklyCap;
                return (
                  <div key={f.id} className="p-3.5 hover:bg-slate-50/60 transition-colors">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white tabular-nums"
                          style={{ backgroundColor: f.color }}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">{f.name}</div>
                          <div
                            className={`text-[11px] tabular-nums ${
                              overloaded ? 'font-semibold text-rose-700' : 'text-slate-500'
                            }`}
                          >
                            {subjCount} subjects · {hrs.target} hrs/wk
                            {overloaded ? ' (over capacity)' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <input
                          type="color"
                          aria-label={`Color for ${f.name}`}
                          value={f.color}
                          onChange={(e) =>
                            onMutate((prev) => ({
                              ...prev,
                              faculty: prev.faculty.map((x) =>
                                x.id === f.id ? { ...x, color: e.target.value } : x
                              ),
                            }))
                          }
                          className="h-5 w-5 cursor-pointer rounded-full border border-slate-300 p-0"
                        />
                        <button
                          type="button"
                          onClick={() => reorderFaculty(f.id, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${f.name} higher`}
                          className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => reorderFaculty(f.id, 1)}
                          disabled={idx === sortedFac.length - 1}
                          aria-label={`Move ${f.name} lower`}
                          className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-[1fr_68px_68px] gap-2">
                      <select
                        aria-label={`Tier for ${f.name}`}
                        value={f.tier}
                        onChange={(e) =>
                          onMutate((prev) => ({
                            ...prev,
                            faculty: prev.faculty.map((x) =>
                              x.id === f.id ? { ...x, tier: Number(e.target.value) as Faculty['tier'] } : x
                            ),
                          }))
                        }
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                      >
                        {([1, 2, 3, 4, 5] as const).map((t) => (
                          <option key={t} value={t}>
                            {TIER_LABELS[t]}
                          </option>
                        ))}
                      </select>
                      <label className="text-[10px] text-slate-500">
                        Max 1st
                        <input
                          type="number"
                          min={0}
                          max={6}
                          value={f.maxFirstHours}
                          onChange={(e) =>
                            onMutate((prev) => ({
                              ...prev,
                              faculty: prev.faculty.map((x) =>
                                x.id === f.id ? { ...x, maxFirstHours: Number(e.target.value) || 0 } : x
                              ),
                            }))
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-900 tabular-nums"
                        />
                      </label>
                      <label className="text-[10px] text-slate-500">
                        Consec
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={f.maxConsecutive}
                          onChange={(e) =>
                            onMutate((prev) => ({
                              ...prev,
                              faculty: prev.faculty.map((x) =>
                                x.id === f.id
                                  ? { ...x, maxConsecutive: Math.max(1, Number(e.target.value) || 1) }
                                  : x
                              ),
                            }))
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-900 tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* Paste Table Modal */}
      <Modal
        open={pasteModalOpen}
        title="Paste Workload from Excel / Google Sheets"
        onClose={() => setPasteModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setPasteModalOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!pasteText.trim()) return onToast('Paste some rows first', 'warning');
                const rows = parseCsvRfc4180(pasteText.trim());
                const hIdx = detectHeaderRow(rows);
                setUploadMapper({
                  fileName: 'Pasted Spreadsheet Data',
                  sheets: { Pasted: rows },
                  sheetNames: ['Pasted'],
                  selectedSheet: 'Pasted',
                  importAllSheets: false,
                  headerRowIdx: hIdx,
                  carryDown: true,
                  mode: 'replace',
                  mapping: autoMapColumns(rows[hIdx] || [], rows.slice(hIdx + 1, hIdx + 8)),
                });
                setPasteModalOpen(false);
                setPasteText('');
              }}
              className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Parse &amp; Map Columns
            </button>
          </>
        }
      >
        <label className="block">
          <span className="mb-1.5 block text-xs text-slate-600">
            Copy rows directly from Excel or Google Sheets (including header row) and paste below.
          </span>
          <textarea
            rows={8}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Faculty Name	Class	Code	Course Title	Abbrev	Type	Credit	Hours"
            className="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs text-slate-900"
          />
        </label>
      </Modal>

      {/* Add Faculty Modal */}
      <Modal
        open={addFacOpen}
        title="Add Faculty Member"
        onClose={() => setAddFacOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddFacOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const name = newFacName.trim();
                if (!name) return onToast('Enter a faculty name', 'error');
                onMutate(
                  (prev) => ({
                    ...prev,
                    faculty: [
                      ...prev.faculty,
                      {
                        id: `fac_${Date.now()}`,
                        name,
                        designation: newFacDesig.trim() || 'Assistant Professor',
                        color: FACULTY_PALETTE[prev.faculty.length % FACULTY_PALETTE.length],
                        tier: newFacTier,
                        rank: prev.faculty.length + 1,
                        maxFirstHours: 2,
                        maxConsecutive: 2,
                        done: false,
                      },
                    ],
                  }),
                  `Added ${name}`
                );
                setAddFacOpen(false);
              }}
              className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Add Faculty
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600">Faculty Name</span>
            <input
              type="text"
              value={newFacName}
              onChange={(e) => setNewFacName(e.target.value)}
              placeholder="e.g. Dr. K. Arun"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Designation</span>
              <input
                type="text"
                value={newFacDesig}
                onChange={(e) => setNewFacDesig(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Hierarchy Tier</span>
              <select
                value={newFacTier}
                onChange={(e) => setNewFacTier(Number(e.target.value) as Faculty['tier'])}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                {([1, 2, 3, 4, 5] as const).map((t) => (
                  <option key={t} value={t}>
                    {TIER_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
