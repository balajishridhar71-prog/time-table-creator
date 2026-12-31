import { Fragment, useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Palette,
  Printer,
  Upload,
} from 'lucide-react';
import { COURSE_TYPE_FOOTNOTE, TIER_LABELS } from '../data/presets';
import type {
  AppState,
  ClassMeta,
  ColorMode,
  Faculty,
  MasterViewMode,
  RichDoc,
} from '../types';
import {
  exportClassWordDocs,
  exportFacultyWordDocs,
  exportMasterCsv,
  exportMasterExcelWorkbook,
} from '../utils/exporters';
import {
  buildStateFromExtractedTimetables,
  extractTimetablesFromRichDoc,
  parseExactDocumentFile,
} from '../utils/parsers';
import {
  auditSchedule,
  computeSequenceMap,
  countFacultyHours,
  countPlacedHoursForWorkload,
  formatTime12,
  getActiveDays,
  getClassMeta,
  getClassNames,
  getSortedFaculty,
  getTeachDays,
  isFacultyBusyAt,
  shortClassTag,
  shortFacName,
} from '../utils/scheduler';
import { ExactDocViewer } from './ExactDocViewer';
import { ShapeIcon, getPatternTileStyle } from './ShapeIcon';

interface Step5MasterProps {
  state: AppState;
  colorMode: ColorMode;
  showSeqBadges: boolean;
  exactDoc: RichDoc | null;
  masterViewMode: MasterViewMode;
  onChangeViewMode: (mode: MasterViewMode) => void;
  onToggleSeqBadges: () => void;
  onSetExactDoc: (doc: RichDoc | null) => void;
  onMutate: (fn: (draft: AppState) => AppState, toastMsg?: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function Step5Master({
  state,
  colorMode,
  showSeqBadges,
  exactDoc,
  masterViewMode,
  onChangeViewMode,
  onToggleSeqBadges,
  onSetExactDoc,
  onMutate,
  onToast,
}: Step5MasterProps) {
  const exactFileRef = useRef<HTMLInputElement>(null);
  const [masterTarget, setMasterTarget] = useState('');
  const [formalPrintView, setFormalPrintView] = useState(true);
  const [padCourseRows13, setPadCourseRows13] = useState(false);

  const classes = useMemo(() => getClassNames(state), [state.workload, state.schedule]);
  const sortedFac = useMemo(() => getSortedFaculty(state.faculty), [state.faculty]);
  const activeDays = useMemo(() => getActiveDays(state), [state.workingDays, state.saturdayMode]);
  const teachDays = useMemo(() => getTeachDays(state), [state.workingDays, state.saturdayMode]);
  const seqInfo = useMemo(() => computeSequenceMap(state), [state]);
  const audit = useMemo(() => auditSchedule(state), [state]);

  const activeClassTarget =
    masterTarget === '__ALL__'
      ? '__ALL__'
      : classes.includes(masterTarget)
        ? masterTarget
        : classes[0] || '';
  const activeFacTarget =
    masterTarget === '__ALL__'
      ? '__ALL__'
      : sortedFac.some((f) => f.id === masterTarget)
        ? masterTarget
        : sortedFac[0]?.id || '';

  const getDisplayColor = (wlId: string) => {
    const wl = state.workload.find((w) => w.id === wlId);
    if (!wl) return '#3730a3';
    if (colorMode === 'unique') return wl.color || '#3730a3';
    return state.faculty.find((f) => f.id === wl.facultyId)?.color || wl.color || '#3730a3';
  };

  const renderOfficialTimingGrid = (
    renderCell: (day: (typeof activeDays)[number], pIdx: number) => React.ReactNode
  ) => {
    const hasMentor = state.slots.some((s) => s.type === 'mentor');
    const nonMentorSlots = state.slots.filter((s) => s.type !== 'mentor');
    const mentorSlot = state.slots.find((s) => s.type === 'mentor');
    const totalBreakSpan = 3 + activeDays.length;
    let pNum = 0;

    return (
      <table className="w-full border-collapse text-[11px] text-black mb-2.5 table-fixed">
        <colgroup>
          <col className="w-[82px]" />
          {hasMentor && <col className="w-[42px]" />}
          {nonMentorSlots.map((s) => (
            <col key={s.id} className={s.type === 'break' ? 'w-[32px]' : undefined} />
          ))}
        </colgroup>
        <tbody>
          <tr>
            <th rowSpan={2} className="border border-slate-900 bg-slate-50 px-1 py-1 font-bold">
              Timing / Day
            </th>
            {hasMentor && <th className="border border-slate-900 bg-slate-50" />}
            <th
              colSpan={nonMentorSlots.length}
              className="border border-slate-900 bg-slate-50 py-1 font-bold"
            >
              Period
            </th>
          </tr>
          <tr>
            {hasMentor && <th className="border border-slate-900 bg-slate-50" />}
            {nonMentorSlots.map((s) => {
              if (s.type === 'break') {
                return (
                  <th
                    key={s.id}
                    rowSpan={totalBreakSpan}
                    className="border border-slate-900 bg-slate-50 px-0.5 py-1 text-center align-middle"
                  >
                    <div className="vertical-label inline-block text-[8.5px] font-bold leading-none whitespace-nowrap">
                      {s.label} · {formatTime12(s.start)}–{formatTime12(s.end)}
                    </div>
                  </th>
                );
              }
              pNum++;
              return (
                <th key={s.id} className="border border-slate-900 bg-slate-50 py-1 font-bold font-mono">
                  {pNum}
                </th>
              );
            })}
          </tr>
          <tr>
            <th className="border border-slate-900 bg-slate-50 py-0.5 text-[10px] font-semibold">
              Start Time
            </th>
            {hasMentor && mentorSlot && (
              <th className="border border-slate-900 bg-slate-50 py-0.5 text-[8.5px] font-mono font-medium">
                {formatTime12(mentorSlot.start)}
              </th>
            )}
            {nonMentorSlots
              .filter((s) => s.type === 'period')
              .map((s) => (
                <th
                  key={s.id}
                  className="border border-slate-900 bg-slate-50 py-0.5 text-[9px] font-mono font-medium"
                >
                  {formatTime12(s.start)}
                </th>
              ))}
          </tr>
          <tr>
            <th className="border border-slate-900 bg-slate-50 py-0.5 text-[10px] font-semibold">
              End Time
            </th>
            {hasMentor && mentorSlot && (
              <th className="border border-slate-900 bg-slate-50 py-0.5 text-[8.5px] font-mono font-medium">
                {formatTime12(mentorSlot.end)}
              </th>
            )}
            {nonMentorSlots
              .filter((s) => s.type === 'period')
              .map((s) => (
                <th
                  key={s.id}
                  className="border border-slate-900 bg-slate-50 py-0.5 text-[9px] font-mono font-medium"
                >
                  {formatTime12(s.end)}
                </th>
              ))}
          </tr>
          {activeDays.map((d, dIdx) => {
            let pIdx = 0;
            return (
              <tr key={d}>
                <td className="border border-slate-900 px-1.5 py-1.5 text-left font-bold">
                  {d}
                </td>
                {hasMentor && mentorSlot && dIdx === 0 && (
                  <td
                    rowSpan={activeDays.length}
                    className="border border-slate-900 bg-slate-50/50 text-center align-middle"
                  >
                    <span className="vertical-label inline-block text-[9px] font-bold whitespace-nowrap">
                      {/meeting/i.test(mentorSlot.label)
                        ? mentorSlot.label
                        : `${mentorSlot.label} Meeting`}
                    </span>
                  </td>
                )}
                {nonMentorSlots.map((s) => {
                  if (s.type === 'break') return null;
                  const idx = pIdx++;
                  return <Fragment key={s.id}>{renderCell(d, idx)}</Fragment>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  const renderClassSheet = (cls: string) => {
    const cm = getClassMeta(state, cls);
    const courses = state.workload.filter((w) => w.className === cls);
    const totalHrs = courses.reduce(
      (s, w) => s + (w.hours || countPlacedHoursForWorkload(state, w.id)),
      0
    );

    return (
      <article
        key={cls}
        className="print-sheet rounded-xl border border-slate-300 bg-white p-5 mb-5 text-slate-950"
      >
        <div className="text-center mb-3">
          <h2 className="text-base font-extrabold uppercase tracking-tight">
            {state.meta.institution}
          </h2>
          <p className="text-xs font-bold mt-0.5">
            DEPARTMENT OF {state.meta.department} — CLASS TIME TABLE
          </p>
        </div>

        <table className="w-full border-collapse text-xs mb-2.5">
          <tbody>
            <tr>
              <td className="w-[18%] border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Department</td>
              <td className="w-[2%] border border-slate-900 text-center font-bold">:</td>
              <td className="w-[30%] border border-slate-900 px-2 py-1">{state.meta.department}</td>
              <td className="w-[18%] border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Academic Year</td>
              <td className="w-[2%] border border-slate-900 text-center font-bold">:</td>
              <td className="w-[30%] border border-slate-900 px-2 py-1">{state.meta.academicYear}</td>
            </tr>
            <tr>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Year/Semester</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1">{cm.yearSem}</td>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Section</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1">{cm.section}</td>
            </tr>
            <tr>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Hall No.</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1 font-mono">{cm.hallNo}</td>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">W.e.f</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1 font-mono">{cm.wef}</td>
            </tr>
            <tr>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Chief Mentor</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td colSpan={4} className="border border-slate-900 px-2 py-1">
                {cm.chiefMentor}
              </td>
            </tr>
          </tbody>
        </table>

        {renderOfficialTimingGrid((d, p) => {
          if (d === 'Saturday' && state.saturdayMode === 'reserved') {
            return (
              <td className="border border-slate-900 px-1 py-1.5 text-center font-semibold text-[10px]">
                {p < 2 ? state.saturdayLabels.first : state.saturdayLabels.rest}
              </td>
            );
          }
          const c = state.schedule[cls]?.[d]?.[p];
          if (!c) return <td className="border border-slate-900 px-1 py-1.5" />;
          const seqObj = seqInfo.map.get(`${cls}|${d}|${p}`);
          if (formalPrintView) {
            return (
              <td className="border border-slate-900 px-1 py-1.5 text-center font-bold">
                {c.abbrev}
                {showSeqBadges && seqObj && (
                  <span className="ml-0.5 font-mono text-[8.5px] font-normal">(#{seqObj.seq})</span>
                )}
              </td>
            );
          }
          const wl = state.workload.find((w) => w.id === c.workloadId);
          const col = getDisplayColor(c.workloadId);
          return (
            <td
              className="border border-slate-900 px-1 py-1 text-center"
              style={getPatternTileStyle(col, wl?.shapeIdx || 0)}
            >
              <span className="inline-flex items-center justify-center gap-1 font-bold text-[10.5px]">
                <ShapeIcon shapeIdx={wl?.shapeIdx || 0} color={col} size={9} />
                {c.abbrev}
                {showSeqBadges && seqObj && (
                  <span
                    className="rounded-full px-1 text-[8px] font-mono text-white"
                    style={{ backgroundColor: col }}
                  >
                    #{seqObj.seq}
                  </span>
                )}
              </span>
            </td>
          );
        })}

        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-50">
              <th className="w-10 border border-slate-900 py-1 font-bold">S.No</th>
              <th className="w-12 border border-slate-900 py-1 font-bold">Type*</th>
              <th className="w-20 border border-slate-900 py-1 font-bold">Code</th>
              <th className="border border-slate-900 py-1 font-bold">Course Title</th>
              <th className="w-20 border border-slate-900 py-1 font-bold">Abbrev</th>
              <th className="border border-slate-900 py-1 font-bold">Faculty Name</th>
              <th className="w-12 border border-slate-900 py-1 font-bold">Credit</th>
              <th className="w-12 border border-slate-900 py-1 font-bold">Hours</th>
            </tr>
          </thead>
          <tbody>
            {courses.map((w, i) => {
              const fac = state.faculty.find((f) => f.id === w.facultyId);
              const hrsVal = w.hours || countPlacedHoursForWorkload(state, w.id);
              return (
                <tr key={w.id}>
                  <td className="border border-slate-900 py-1 text-center font-mono">{i + 1}</td>
                  <td className="border border-slate-900 py-1 text-center">{w.type}</td>
                  <td className="border border-slate-900 py-1 text-center font-mono">{w.code || '—'}</td>
                  <td className="border border-slate-900 px-2 py-1 text-left">{w.title}</td>
                  <td className="border border-slate-900 py-1 text-center font-bold">{w.abbrev}</td>
                  <td className="border border-slate-900 px-2 py-1 text-left">{fac?.name || '—'}</td>
                  <td className="border border-slate-900 py-1 text-center font-mono">
                    {w.credit || '—'}
                  </td>
                  <td className="border border-slate-900 py-1 text-center font-mono font-semibold">
                    {hrsVal}
                  </td>
                </tr>
              );
            })}
            {padCourseRows13 &&
              Array.from({ length: Math.max(0, 13 - courses.length) }, (_, idx) => (
                <tr key={`pad-${idx}`}>
                  <td className="border border-slate-900 py-1 text-center font-mono">
                    {courses.length + idx + 1}
                  </td>
                  <td className="border border-slate-900 py-1" />
                  <td className="border border-slate-900 py-1" />
                  <td className="border border-slate-900 py-1" />
                  <td className="border border-slate-900 py-1" />
                  <td className="border border-slate-900 py-1" />
                  <td className="border border-slate-900 py-1" />
                  <td className="border border-slate-900 py-1" />
                </tr>
              ))}
            <tr className="font-bold bg-slate-50">
              <td colSpan={7} className="border border-slate-900 px-2 py-1 text-right">
                TOTAL HOURS
              </td>
              <td className="border border-slate-900 py-1 text-center font-mono">{totalHrs}</td>
            </tr>
          </tbody>
        </table>

        <p className="mt-1.5 text-[9.5px] leading-snug text-slate-800">{COURSE_TYPE_FOOTNOTE}</p>
        <div className="mt-7 flex items-center justify-between px-4 text-xs font-bold">
          <span>Time Table Coordinator</span>
          <span>HOD</span>
          <span>Principal</span>
        </div>
      </article>
    );
  };

  const renderFacultySheet = (fac: Faculty) => {
    const facCourses = state.workload.filter((w) => w.facultyId === fac.id);
    const hrs = countFacultyHours(state, fac.id);
    const classesHandled = Array.from(new Set(facCourses.map((w) => w.className))).join(', ') || '—';

    return (
      <article
        key={fac.id}
        className="print-sheet rounded-xl border border-slate-300 bg-white p-5 mb-5 text-slate-950"
      >
        <div className="text-center mb-3">
          <h2 className="text-base font-extrabold uppercase tracking-tight">
            {state.meta.institution}
          </h2>
          <p className="text-xs font-bold mt-0.5">
            DEPARTMENT OF {state.meta.department} — INDIVIDUAL FACULTY TIME TABLE
          </p>
        </div>

        <table className="w-full border-collapse text-xs mb-2.5">
          <tbody>
            <tr>
              <td className="w-[18%] border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Department</td>
              <td className="w-[2%] border border-slate-900 text-center font-bold">:</td>
              <td className="w-[30%] border border-slate-900 px-2 py-1">{state.meta.department}</td>
              <td className="w-[18%] border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Academic Year</td>
              <td className="w-[2%] border border-slate-900 text-center font-bold">:</td>
              <td className="w-[30%] border border-slate-900 px-2 py-1">{state.meta.academicYear}</td>
            </tr>
            <tr>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Faculty Name</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1 font-semibold">{fac.name}</td>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Designation</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1">
                {fac.designation || TIER_LABELS[fac.tier]}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Work Load / Week</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1 font-mono">{hrs.placed} Hours / Week</td>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">W.E.F.</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td className="border border-slate-900 px-2 py-1 font-mono">{state.meta.wef}</td>
            </tr>
            <tr>
              <td className="border border-slate-900 bg-slate-50 px-2 py-1 font-bold">Classes Handled</td>
              <td className="border border-slate-900 text-center font-bold">:</td>
              <td colSpan={4} className="border border-slate-900 px-2 py-1">
                {classesHandled}
              </td>
            </tr>
          </tbody>
        </table>

        {renderOfficialTimingGrid((d, p) => {
          const hit = isFacultyBusyAt(state, fac.id, d, p, null);
          if (!hit) return <td className="border border-slate-900 px-1 py-1.5" />;
          const seqObj = seqInfo.map.get(`${hit.className}|${d}|${p}`);
          if (formalPrintView) {
            return (
              <td className="border border-slate-900 px-1 py-1 text-center leading-tight">
                <div className="font-bold">{hit.abbrev}</div>
                <div className="text-[9px] font-medium">
                  ({shortClassTag(hit.className)}){showSeqBadges && seqObj ? ` #${seqObj.seq}` : ''}
                </div>
              </td>
            );
          }
          const wl = state.workload.find((w) => w.id === hit.workloadId);
          const col = getDisplayColor(hit.workloadId);
          return (
            <td
              className="border border-slate-900 px-1 py-1 text-center"
              style={getPatternTileStyle(col, wl?.shapeIdx || 0)}
            >
              <div className="inline-flex items-center justify-center gap-0.5 font-bold text-[10px]">
                <ShapeIcon shapeIdx={wl?.shapeIdx || 0} color={col} size={9} />
                {hit.abbrev}
                {showSeqBadges && seqObj && (
                  <span
                    className="rounded-full px-1 text-[8px] font-mono text-white"
                    style={{ backgroundColor: col }}
                  >
                    #{seqObj.seq}
                  </span>
                )}
              </div>
              <div className="text-[9px] opacity-85">({shortClassTag(hit.className)})</div>
            </td>
          );
        })}

        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-50">
              <th className="w-10 border border-slate-900 py-1 font-bold">S.No.</th>
              <th className="w-12 border border-slate-900 py-1 font-bold">Type*</th>
              <th className="w-20 border border-slate-900 py-1 font-bold">Year/Sem.</th>
              <th className="w-20 border border-slate-900 py-1 font-bold">Code</th>
              <th className="border border-slate-900 py-1 font-bold">Course Title</th>
              <th className="w-20 border border-slate-900 py-1 font-bold">Abbrev.</th>
              <th className="w-12 border border-slate-900 py-1 font-bold">Credit</th>
              <th className="w-12 border border-slate-900 py-1 font-bold">Hours</th>
            </tr>
          </thead>
          <tbody>
            {facCourses.map((w, i) => (
              <tr key={w.id}>
                <td className="border border-slate-900 py-1 text-center font-mono">{i + 1}</td>
                <td className="border border-slate-900 py-1 text-center">{w.type}</td>
                <td className="border border-slate-900 py-1 text-center">{w.className}</td>
                <td className="border border-slate-900 py-1 text-center font-mono">{w.code || '—'}</td>
                <td className="border border-slate-900 px-2 py-1 text-left">{w.title}</td>
                <td className="border border-slate-900 py-1 text-center font-bold">{w.abbrev}</td>
                <td className="border border-slate-900 py-1 text-center font-mono">{w.credit || '—'}</td>
                <td className="border border-slate-900 py-1 text-center font-mono font-semibold">
                  {w.excludeClash ? '—' : countPlacedHoursForWorkload(state, w.id)}
                </td>
              </tr>
            ))}
            <tr className="font-bold bg-slate-50">
              <td colSpan={7} className="border border-slate-900 px-2 py-1 text-right">
                TOTAL HOURS
              </td>
              <td className="border border-slate-900 py-1 text-center font-mono">{hrs.placed}</td>
            </tr>
          </tbody>
        </table>

        <p className="mt-1.5 text-[9.5px] leading-snug text-slate-800">{COURSE_TYPE_FOOTNOTE}</p>
        <div className="mt-7 flex items-center justify-between px-4 text-xs font-bold">
          <span>Faculty Signature</span>
          <span>HOD</span>
          <span>Principal</span>
        </div>
      </article>
    );
  };

  const singleClassMeta =
    masterViewMode === 'class' && activeClassTarget && activeClassTarget !== '__ALL__'
      ? getClassMeta(state, activeClassTarget)
      : null;

  const updateClassMetaField = (field: keyof ClassMeta, val: string) => {
    if (!activeClassTarget || activeClassTarget === '__ALL__') return;
    onMutate((prev) => ({
      ...prev,
      classMeta: {
        ...prev.classMeta,
        [activeClassTarget]: {
          ...getClassMeta(prev, activeClassTarget),
          [field]: val,
        },
      },
    }));
  };

  const detectedTTs = exactDoc
    ? extractTimetablesFromRichDoc(exactDoc).filter((x) => !x.isFacultySheet)
    : [];

  return (
    <div className="space-y-4">
      <input
        ref={exactFileRef}
        type="file"
        accept=".docx,.doc,.xlsx,.xls"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const rich = await parseExactDocumentFile(file);
            if (!rich?.blocks.length) throw new Error('No readable tables found.');
            onSetExactDoc(rich);
            onToast(`Loaded exact document view for "${file.name}"`, 'success');
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'Failed to parse document', 'error');
          }
        }}
      />

      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
          {(
            [
              ['class', 'Class Timetables'],
              ['faculty', 'Faculty Timetables'],
              ['exact-doc', 'Exact Uploaded Doc'],
              ['audit', 'Audit & Heatmap'],
            ] as [MasterViewMode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={masterViewMode === m}
              onClick={() => {
                onChangeViewMode(m);
                setMasterTarget('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                masterViewMode === m
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer mr-1">
            <input
              type="checkbox"
              checked={padCourseRows13}
              onChange={(e) => setPadCourseRows13(e.target.checked)}
            />
            13-row format
          </label>
          <button
            type="button"
            onClick={() => setFormalPrintView((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Palette className="h-3.5 w-3.5" />
            {formalPrintView ? 'Color View' : 'Submission B&W'}
          </button>
          <button
            type="button"
            onClick={onToggleSeqBadges}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {showSeqBadges ? '#1/#2 On' : '#1/#2 Off'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" /> Print / PDF
          </button>
          <button
            type="button"
            onClick={() => {
              exportMasterExcelWorkbook(state);
              onToast('Downloaded multi-sheet Excel workbook', 'success');
            }}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              exportClassWordDocs(
                state,
                activeClassTarget && activeClassTarget !== '__ALL__' ? [activeClassTarget] : classes,
                padCourseRows13
              );
              onToast('Downloaded official Class Word document', 'success');
            }}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" /> Class (.doc)
          </button>
          <button
            type="button"
            onClick={() => {
              exportFacultyWordDocs(state, sortedFac);
              onToast('Downloaded Faculty Word document', 'success');
            }}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100 whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" /> Faculty (.doc)
          </button>
          <button
            type="button"
            onClick={() => {
              exportMasterCsv(state);
              onToast('Downloaded Master CSV', 'success');
            }}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            CSV
          </button>
        </div>
      </div>

      {/* View Content */}
      {masterViewMode === 'class' && (
        <div>
          <div className="no-print mb-3 flex flex-wrap items-center gap-1.5">
            {classes.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setMasterTarget(c)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeClassTarget === c
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400'
                }`}
              >
                {c}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMasterTarget('__ALL__')}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeClassTarget === '__ALL__'
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400'
              }`}
            >
              All Classes
            </button>
          </div>

          {singleClassMeta && (
            <div className="no-print mb-4 rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2.5 text-xs font-bold text-slate-700">
                Submission Header Fields — {activeClassTarget}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-500">Year / Semester</span>
                  <input
                    type="text"
                    value={singleClassMeta.yearSem}
                    onChange={(e) => updateClassMetaField('yearSem', e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-500">Section</span>
                  <input
                    type="text"
                    value={singleClassMeta.section}
                    onChange={(e) => updateClassMetaField('section', e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-500">Hall No.</span>
                  <input
                    type="text"
                    value={singleClassMeta.hallNo}
                    onChange={(e) => updateClassMetaField('hallNo', e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-500">W.E.F.</span>
                  <input
                    type="text"
                    value={singleClassMeta.wef}
                    onChange={(e) => updateClassMetaField('wef', e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-500">Chief Mentor</span>
                  <input
                    type="text"
                    value={singleClassMeta.chiefMentor}
                    onChange={(e) => updateClassMetaField('chiefMentor', e.target.value)}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </label>
              </div>
            </div>
          )}

          <div className="print-table-wrap overflow-x-auto">
            {activeClassTarget === '__ALL__'
              ? classes.map((c) => renderClassSheet(c))
              : activeClassTarget
                ? renderClassSheet(activeClassTarget)
                : (
                  <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                    No classes scheduled yet.
                  </div>
                )}
          </div>
        </div>
      )}

      {masterViewMode === 'faculty' && (
        <div>
          <div className="no-print mb-3 flex flex-wrap items-center gap-1.5">
            {sortedFac.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setMasterTarget(f.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeFacTarget === f.id
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400'
                }`}
              >
                {shortFacName(f.name)}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMasterTarget('__ALL__')}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeFacTarget === '__ALL__'
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-indigo-400'
              }`}
            >
              All Faculty
            </button>
          </div>
          <div className="print-table-wrap overflow-x-auto">
            {activeFacTarget === '__ALL__'
              ? sortedFac.map((f) => renderFacultySheet(f))
              : sortedFac.find((f) => f.id === activeFacTarget)
                ? renderFacultySheet(sortedFac.find((f) => f.id === activeFacTarget)!)
                : null}
          </div>
        </div>
      )}

      {masterViewMode === 'exact-doc' && (
        <section className="rounded-xl border border-teal-300 bg-white overflow-hidden">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-teal-200 bg-teal-50/70 px-5 py-3">
            <div>
              <h3 className="text-sm font-bold text-teal-950">Exact Uploaded Word / Excel Document</h3>
              {exactDoc && <p className="text-xs text-teal-800 mt-0.5">{exactDoc.fileName}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => exactFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Upload className="h-3.5 w-3.5" /> Upload Word / Excel
              </button>
              {detectedTTs.length > 0 && exactDoc && (
                <button
                  type="button"
                  onClick={() => {
                    const res = buildStateFromExtractedTimetables(state, exactDoc, true);
                    if (res.error || !res.nextState) {
                      onToast(res.error || 'Import failed', 'warning');
                    } else {
                      onMutate(
                        () => res.nextState!,
                        `Loaded ${res.count} exact Class Timetable(s)`
                      );
                      onChangeViewMode('class');
                    }
                  }}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Load into Workspace ({detectedTTs.length})
                </button>
              )}
            </div>
          </div>
          <div className="p-5">
            <ExactDocViewer doc={exactDoc} />
          </div>
        </section>
      )}

      {masterViewMode === 'audit' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs font-medium text-slate-500">Completion</div>
              <div className="mt-1 text-xl font-bold font-mono text-slate-900 tabular-nums">
                {audit.totalPlaced}/{audit.totalRequired}h
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs font-medium text-slate-500">Faculty Clashes</div>
              <div
                className={`mt-1 text-xl font-bold font-mono tabular-nums ${
                  audit.clashCount === 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {audit.clashCount}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs font-medium text-slate-500">Priority Locks</div>
              <div className="mt-1 text-xl font-bold font-mono text-indigo-700 tabular-nums">
                {audit.lockedHours}h
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="text-xs font-medium text-slate-500">Constraint Notices</div>
              <div
                className={`mt-1 text-xl font-bold font-mono tabular-nums ${
                  audit.issues.length === 0 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {audit.issues.length}
              </div>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Faculty Daily Load Heatmap &amp; Fairness Audit
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-4 py-2.5 text-left font-semibold">Faculty</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Placed / Target</th>
                    <th className="px-3 py-2.5 text-right font-semibold">1st Hours</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Max Consec</th>
                    {teachDays.map((d) => (
                      <th key={d} className="px-3 py-2.5 text-center font-semibold">
                        {d.slice(0, 3)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {audit.facultyStats.map((fs) => (
                    <tr key={fs.faculty.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{fs.faculty.name}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <span
                          className={
                            fs.placed < fs.target ? 'font-semibold text-amber-700' : 'text-emerald-700'
                          }
                        >
                          {fs.placed}/{fs.target}h
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <span
                          className={
                            fs.firstHours > fs.faculty.maxFirstHours
                              ? 'font-bold text-rose-700'
                              : 'text-slate-700'
                          }
                        >
                          {fs.firstHours} / {fs.faculty.maxFirstHours}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        <span
                          className={
                            fs.maxConsecSeen > fs.faculty.maxConsecutive
                              ? 'font-bold text-amber-700'
                              : 'text-slate-700'
                          }
                        >
                          {fs.maxConsecSeen} / {fs.faculty.maxConsecutive}
                        </span>
                      </td>
                      {teachDays.map((d) => {
                        const cnt = fs.dailyCounts[d] ?? 0;
                        const cls =
                          cnt >= 5
                            ? 'bg-rose-100 text-rose-900 font-bold'
                            : cnt >= 3
                              ? 'bg-amber-100 text-amber-900 font-semibold'
                              : cnt > 0
                                ? 'bg-emerald-50 text-emerald-900'
                                : 'text-slate-400';
                        return (
                          <td key={d} className={`px-3 py-2 text-center font-mono tabular-nums ${cls}`}>
                            {cnt}h
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {audit.issues.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Detected Notices &amp; Constraints ({audit.issues.length})
                </h3>
              </div>
              <ul className="divide-y divide-slate-100 text-xs">
                {audit.issues.map((iss, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-3 px-5 py-2.5">
                    <span
                      className={
                        iss.severity === 'error' ? 'font-semibold text-rose-800' : 'text-slate-700'
                      }
                    >
                      {iss.message}
                    </span>
                    <span
                      className={`shrink-0 font-medium ${
                        iss.severity === 'error' ? 'text-rose-700' : 'text-amber-700'
                      }`}
                    >
                      {iss.severity === 'error' ? 'Conflict' : 'Advisory'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
