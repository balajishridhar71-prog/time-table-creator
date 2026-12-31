import { Fragment, useMemo, useState, type DragEvent } from 'react';
import {
  Ban,
  Check,
  Eraser,
  Lock,
  Palette,
  Pencil,
  Sparkles,
  Star,
} from 'lucide-react';
import { DEFAULT_SOLVER_OPTIONS, SHAPE_VARIANTS } from '../data/presets';
import type {
  AppState,
  ColorMode,
  DayName,
  SidePanelMode,
  ToolMode,
  WorkloadItem,
} from '../types';
import {
  analyzeFacultyLookahead,
  checkPlacementError,
  computeSequenceMap,
  countFacultyHours,
  countPlacedHoursForWorkload,
  getActiveDays,
  getBreakAfterPeriodSet,
  getClassNames,
  getComparisonFaculty,
  getFacultyInitials,
  getFacultyOrderIndex,
  getPeriods,
  getSmartPickSuggestions,
  getSortedFaculty,
  getTeachDays,
  hexToRgb,
  isFacultyBusyAt,
  isFacultyUnavailable,
  moveOrSwapCell,
  runAutoBuilder,
  shortClassTag,
  shortFacName,
} from '../utils/scheduler';
import { ShapeIcon, getPatternTileStyle } from './ShapeIcon';

interface Step3PickerProps {
  state: AppState;
  activeFacultyId: string | null;
  selectedClassTab: string;
  selectedWorkloadId: string | null;
  colorMode: ColorMode;
  showSeqBadges: boolean;
  onSetActiveFaculty: (id: string) => void;
  onSetSelectedClass: (cls: string) => void;
  onSetSelectedWorkload: (id: string | null) => void;
  onToggleColorMode: () => void;
  onToggleSeqBadges: () => void;
  onMutate: (fn: (draft: AppState) => AppState, toastMsg?: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onGoStep4: () => void;
  onGoStep2: () => void;
}

export function Step3Picker({
  state,
  activeFacultyId,
  selectedClassTab,
  selectedWorkloadId,
  colorMode,
  showSeqBadges,
  onSetActiveFaculty,
  onSetSelectedClass,
  onSetSelectedWorkload,
  onToggleColorMode,
  onToggleSeqBadges,
  onMutate,
  onToast,
  onGoStep4,
  onGoStep2,
}: Step3PickerProps) {
  const [toolMode, setToolMode] = useState<ToolMode>('assign');
  const [adminOverride, setAdminOverride] = useState(false);
  const [showLookahead, setShowLookahead] = useState(true);
  const [highlightSmart, setHighlightSmart] = useState(true);
  const [compareFacultyId, setCompareFacultyId] = useState('__AUTO__');
  const [sidePanelMode, setSidePanelMode] = useState<SidePanelMode>('split');

  // Lightweight hover state (no DOM mutation thrashing)
  const [hoverSlot, setHoverSlot] = useState<{ day: DayName; p: number } | null>(null);
  const [hoverWlId, setHoverWlId] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<
    | { kind: 'cell'; day: DayName; p: number }
    | { kind: 'palette'; workloadId: string }
    | null
  >(null);

  const sortedFac = useMemo(() => getSortedFaculty(state.faculty), [state.faculty]);
  const allClasses = useMemo(() => getClassNames(state), [state.workload, state.schedule]);
  const activeDays = useMemo(() => getActiveDays(state), [state.workingDays, state.saturdayMode]);
  const teachDays = useMemo(() => getTeachDays(state), [state.workingDays, state.saturdayMode]);
  const periods = useMemo(() => getPeriods(state.slots), [state.slots]);
  const brkAfter = useMemo(() => getBreakAfterPeriodSet(state.slots), [state.slots]);
  const seqInfo = useMemo(() => computeSequenceMap(state), [state]);

  const activeFac = sortedFac.find((f) => f.id === activeFacultyId) || sortedFac[0] || null;
  const activeOrder = activeFac ? getFacultyOrderIndex(state.faculty, activeFac.id) : -1;

  const facCourses = useMemo(
    () => (activeFac ? state.workload.filter((w) => w.facultyId === activeFac.id && !w.excludeClash) : []),
    [state.workload, activeFac]
  );

  const focusClass = useMemo(() => {
    if (selectedClassTab && allClasses.includes(selectedClassTab)) return selectedClassTab;
    return facCourses[0]?.className || allClasses[0] || '';
  }, [selectedClassTab, allClasses, facCourses]);

  const selectedWl = useMemo(() => {
    const classCourses = facCourses.filter((w) => w.className === focusClass);
    const explicit = classCourses.find((w) => w.id === selectedWorkloadId);
    if (explicit) return explicit;
    return (
      classCourses.find((w) => countPlacedHoursForWorkload(state, w.id) < w.hours) ||
      classCourses[0] ||
      facCourses[0] ||
      null
    );
  }, [facCourses, focusClass, selectedWorkloadId, state]);

  const nextFac = useMemo(
    () => getComparisonFaculty(state.faculty, activeFac?.id || null, compareFacultyId),
    [state.faculty, activeFac, compareFacultyId]
  );

  const lookahead = useMemo(
    () => analyzeFacultyLookahead(state, nextFac?.id || null, focusClass),
    [state, nextFac, focusClass]
  );

  const smartPicks = useMemo(
    () => getSmartPickSuggestions(state, activeFac?.id || null, focusClass, selectedWl, lookahead),
    [state, activeFac, focusClass, selectedWl, lookahead]
  );

  if (!activeFac || !allClasses.length) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <h2 className="text-base font-bold text-slate-900">Ready for Priority Slot Picking</h2>
        <p className="mt-1.5 text-sm text-slate-500">
          Add faculty members and course workloads in Step 2 to begin scheduling.
        </p>
        <button
          type="button"
          onClick={onGoStep2}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          Go to Step 2: Workload &amp; Hierarchy
        </button>
      </div>
    );
  }

  const getDisplayColor = (wl: WorkloadItem | undefined) => {
    if (!wl) return '#3730a3';
    if (colorMode === 'unique') return wl.color || '#3730a3';
    return state.faculty.find((f) => f.id === wl.facultyId)?.color || wl.color || '#3730a3';
  };

  const placeCourseAt = (wl: WorkloadItem, day: DayName, rawP: number) => {
    if (wl.className !== focusClass) {
      onToast(
        `"${wl.abbrev}" belongs to ${wl.className}. Switch class tab to ${wl.className}.`,
        'warning'
      );
      return;
    }
    const block = Math.max(1, Number(wl.blockSize) || 1);
    const numP = periods.length;
    let startP = rawP;
    if (block > 1 && startP + block > numP) startP = numP - block;

    const err = checkPlacementError(state, wl, day, startP, block);
    if (err) {
      onToast(err, 'error');
      return;
    }

    const beforeCount = countPlacedHoursForWorkload(state, wl.id);
    onMutate((prev) => {
      const nextCls = { ...prev.schedule[wl.className] };
      const nextRow = [...(nextCls[day] || [])];
      for (let k = 0; k < block; k++) {
        nextRow[startP + k] = {
          workloadId: wl.id,
          facultyId: activeFac.id,
          abbrev: wl.abbrev,
          className: wl.className,
          isPriorityLock: true,
        };
      }
      nextCls[day] = nextRow;
      return { ...prev, schedule: { ...prev.schedule, [wl.className]: nextCls } };
    }, `Locked ${wl.abbrev} (#${beforeCount + 1}${block > 1 ? `–#${beforeCount + block}` : ''}) on ${day.slice(0, 3)} P${startP + 1}`);
  };

  const handleCellClick = (day: DayName, p: number) => {
    const existing = state.schedule[focusClass]?.[day]?.[p] || null;

    if (toolMode === 'unavail') {
      onMutate((prev) => {
        const cur = prev.unavailable[activeFac.id] || {};
        const key = `${day}|${p}`;
        return {
          ...prev,
          unavailable: {
            ...prev.unavailable,
            [activeFac.id]: { ...cur, [key]: !cur[key] },
          },
        };
      });
      return;
    }

    if (toolMode === 'erase') {
      if (!existing) return;
      const ownerOrder = getFacultyOrderIndex(state.faculty, existing.facultyId);
      if (existing.isPriorityLock && ownerOrder < activeOrder && !adminOverride) {
        onToast('Protected by higher-priority faculty. Enable Admin Override to erase.', 'error');
        return;
      }
      onMutate((prev) => {
        const nextRow = [...prev.schedule[focusClass][day]];
        nextRow[p] = null;
        return {
          ...prev,
          schedule: {
            ...prev.schedule,
            [focusClass]: { ...prev.schedule[focusClass], [day]: nextRow },
          },
        };
      }, `Cleared ${existing.abbrev}`);
      return;
    }

    if (existing) {
      if (existing.facultyId === activeFac.id || adminOverride) {
        onMutate((prev) => {
          const nextRow = [...prev.schedule[focusClass][day]];
          nextRow[p] = null;
          return {
            ...prev,
            schedule: {
              ...prev.schedule,
              [focusClass]: { ...prev.schedule[focusClass], [day]: nextRow },
            },
          };
        }, `Removed ${existing.abbrev}`);
      } else {
        const owner = state.faculty.find((f) => f.id === existing.facultyId);
        onToast(`Slot locked by ${shortFacName(owner?.name)}`, 'warning');
      }
      return;
    }

    if (!selectedWl) {
      onToast('Select a subject from the palette first.', 'warning');
      return;
    }
    placeCourseAt(selectedWl, day, p);
  };

  const handleDropOnSlot = (e: DragEvent, toDay: DayName, toP: number) => {
    e.preventDefault();
    if (!dragPayload) return;
    if (dragPayload.kind === 'palette') {
      const wl = state.workload.find((w) => w.id === dragPayload.workloadId);
      if (wl) placeCourseAt(wl, toDay, toP);
    } else {
      const res = moveOrSwapCell(
        state,
        focusClass,
        { day: dragPayload.day, p: dragPayload.p },
        { day: toDay, p: toP },
        adminOverride
      );
      if (res.error) onToast(res.error, 'error');
      else if (res.nextState) onMutate(() => res.nextState!, res.message);
    }
    setDragPayload(null);
  };

  const autoFillActiveFaculty = () => {
    const res = runAutoBuilder(state, DEFAULT_SOLVER_OPTIONS, {
      onlyFacultyId: activeFac.id,
      lockPlaced: true,
    });
    if (res.report.newlyPlaced === 0) {
      onToast(
        res.report.unplaced.length
          ? 'Could not auto-place remaining hours without clashes.'
          : `${shortFacName(activeFac.name)} is already fully scheduled.`,
        res.report.unplaced.length ? 'warning' : 'info'
      );
      return;
    }
    onMutate(
      () => res.nextState,
      `Auto-locked ${res.report.newlyPlaced} hr(s) for ${shortFacName(activeFac.name)}`
    );
  };

  const activeHrs = countFacultyHours(state, activeFac.id);
  const actRgb = hexToRgb(activeFac.color);

  // Hover inspector text
  let inspectorTone: 'neutral' | 'good' | 'warn' = 'neutral';
  let inspectorText =
    'Hover over any slot to inspect live availability impact, or drag placed tiles to move and swap.';
  if (hoverSlot) {
    const placed = state.schedule[focusClass]?.[hoverSlot.day]?.[hoverSlot.p];
    const st = lookahead.focusCellStatus[`${hoverSlot.day}|${hoverSlot.p}`];
    if (placed) {
      const wl = state.workload.find((w) => w.id === placed.workloadId);
      const seqObj = seqInfo.map.get(`${focusClass}|${hoverSlot.day}|${hoverSlot.p}`);
      const owner = state.faculty.find((f) => f.id === placed.facultyId);
      inspectorText = `${hoverSlot.day} P${hoverSlot.p + 1}: ${placed.abbrev} (${
        wl?.title || ''
      }) · Slot #${seqObj?.seq || 1}/${seqObj?.total || '?'} · ${owner?.name || ''}`;
    } else if (nextFac) {
      if (st === 'lab_free') {
        inspectorTone = 'warn';
        inspectorText = `${hoverSlot.day} P${hoverSlot.p + 1}: Part of a 2-hr lab pair needed by ${shortFacName(
          nextFac.name
        )} in ${focusClass}.`;
      } else if (st === 'free') {
        inspectorText = `${hoverSlot.day} P${hoverSlot.p + 1}: Free for both you and ${shortFacName(
          nextFac.name
        )} (leaves ${Math.max(0, lookahead.focusFreeCount - 1)} free slots).`;
      } else {
        inspectorTone = 'good';
        inspectorText = `Smart Pick (${hoverSlot.day} P${hoverSlot.p + 1}): Zero impact on ${shortFacName(
          nextFac.name
        )} (busy or unavailable elsewhere).`;
      }
    }
  }

  const renderSideMatrix = (facId: string, mode: 'mine' | 'next') => {
    const dailyCounts: Partial<Record<DayName, number>> = {};
    return (
      <div>
        <table className="w-full border-collapse table-fixed">
          <thead>
            <tr>
              <th className="w-9 border border-slate-200 bg-slate-50 py-1 text-[9.5px] font-bold text-slate-500">
                Day
              </th>
              {periods.map((p, idx) => (
                <Fragment key={p.id}>
                  <th className="border border-slate-200 bg-slate-50 py-1 text-[9.5px] font-bold text-slate-600">
                    {p.label}
                  </th>
                  {brkAfter.has(idx) && idx < periods.length - 1 && (
                    <th className="w-1.5 bg-slate-100 border-y border-slate-200" aria-hidden="true" />
                  )}
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {teachDays.map((d) => {
              dailyCounts[d] = 0;
              return (
                <tr key={d}>
                  <td className="border border-slate-200 bg-slate-50 text-center text-[9.5px] font-bold text-slate-600">
                    {d.slice(0, 3)}
                  </td>
                  {periods.map((pObj, p) => {
                    const busyAny = isFacultyBusyAt(state, facId, d, p, null);
                    const unav = isFacultyUnavailable(state, facId, d, p);
                    if (busyAny) dailyCounts[d] = (dailyCounts[d] || 0) + 1;

                    const isSync = hoverSlot?.day === d && hoverSlot?.p === p;
                    const isGlow = Boolean(busyAny && hoverWlId && busyAny.workloadId === hoverWlId);

                    let cellClass = 'h-8 border border-slate-200 text-center text-[9px] font-bold p-0.5 cursor-pointer relative';
                    let cellStyle = undefined;
                    let content = null;

                    if (busyAny) {
                      const wl = state.workload.find((w) => w.id === busyAny.workloadId);
                      const col = getDisplayColor(wl);
                      const seqObj = seqInfo.map.get(`${busyAny.className}|${d}|${p}`);
                      cellStyle = getPatternTileStyle(col, wl?.shapeIdx || 0);
                      content = (
                        <div className="flex flex-col items-center justify-center leading-none overflow-hidden">
                          <span className="inline-flex items-center gap-0.5 max-w-full overflow-hidden">
                            <ShapeIcon shapeIdx={wl?.shapeIdx || 0} color={col} size={7} />
                            <span className="truncate text-[8px] font-extrabold">{busyAny.abbrev}</span>
                          </span>
                          <span className="font-mono text-[7.5px] opacity-85 mt-0.5">
                            {showSeqBadges && seqObj ? `#${seqObj.seq}` : shortClassTag(busyAny.className)}
                          </span>
                        </div>
                      );
                    } else if (unav) {
                      cellClass += ' bg-rose-50 text-rose-700';
                      content = '!';
                    } else if (mode === 'next') {
                      const st = lookahead.focusCellStatus[`${d}|${p}`];
                      if (st === 'lab_free') {
                        cellClass += ' bg-amber-50 text-amber-800';
                        content = 'L';
                      } else if (st === 'free') {
                        cellClass += ' bg-emerald-50 text-emerald-700';
                        content = '✓';
                      } else {
                        cellClass += ' bg-slate-100 text-slate-400';
                        content = '×';
                      }
                    } else {
                      cellClass += ' bg-emerald-50/60 text-emerald-600';
                      content = '·';
                    }

                    return (
                      <Fragment key={pObj.id}>
                        <td
                          className={`${cellClass} ${isSync ? 'sync-hover-ring' : ''} ${
                            isGlow ? 'same-subj-ring' : ''
                          }`}
                          style={cellStyle}
                          onMouseEnter={() => {
                            setHoverSlot({ day: d, p });
                            setHoverWlId(busyAny?.workloadId || null);
                          }}
                          onMouseLeave={() => {
                            setHoverSlot(null);
                            setHoverWlId(null);
                          }}
                          onClick={() => handleCellClick(d, p)}
                          title={`${d} ${pObj.label}${busyAny ? ` · ${busyAny.abbrev} (${busyAny.className})` : ''}`}
                        >
                          {content}
                        </td>
                        {brkAfter.has(p) && p < periods.length - 1 && (
                          <td className="w-1.5 bg-slate-100 border-y border-slate-200" aria-hidden="true" />
                        )}
                      </Fragment>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-slate-600 tabular-nums">
          {teachDays.map((d) => (
            <span key={d} className="rounded bg-slate-100 px-1.5 py-0.5">
              <strong className="text-slate-800">{d.slice(0, 3)}:</strong> {dailyCounts[d] || 0}h
            </span>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[232px_minmax(0,1fr)] xl:grid-cols-[224px_minmax(0,1fr)_272px] 2xl:grid-cols-[252px_minmax(0,1fr)_308px] gap-4 items-start">
      {/* LEFT COLUMN: Priority Turn Queue & Subject Palette */}
      <div className="space-y-4">
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
            <h2 className="text-xs font-bold text-slate-900">Priority Turn Queue</h2>
            <span className="text-[11px] font-mono text-slate-500 tabular-nums">1 → {sortedFac.length}</span>
          </div>
          <div className="divide-y divide-slate-100">
            {sortedFac.map((f, idx) => {
              const hrs = countFacultyHours(state, f.id);
              const pct = hrs.target ? Math.min(100, Math.round((hrs.placed / hrs.target) * 100)) : 100;
              const isAct = f.id === activeFac.id;
              const isNext = nextFac?.id === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    onSetActiveFaculty(f.id);
                    const firstCls = state.workload.find(
                      (w) => w.facultyId === f.id && !w.excludeClash
                    )?.className;
                    if (firstCls) onSetSelectedClass(firstCls);
                  }}
                  className={`w-full px-3.5 py-2.5 text-left transition-colors ${
                    isAct ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white tabular-nums"
                        style={{ backgroundColor: f.color }}
                      >
                        {idx + 1}
                      </span>
                      <span
                        className={`truncate text-xs ${
                          isAct ? 'font-bold text-slate-950' : 'font-semibold text-slate-800'
                        }`}
                      >
                        {shortFacName(f.name)}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 ${
                        hrs.placed >= hrs.target && hrs.target > 0
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {hrs.placed}/{hrs.target}h
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>
                      Tier {f.tier}
                      {f.done ? ' · Done' : ''}
                    </span>
                    {isNext && <span className="font-semibold text-teal-700">Next up</span>}
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{ width: `${pct}%`, backgroundColor: f.color }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
            <h2 className="text-xs font-bold text-slate-900">
              Subjects{' '}
              <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                ({facCourses.length})
              </span>
            </h2>
            <button
              type="button"
              onClick={autoFillActiveFaculty}
              title="Auto-lock remaining hours for this faculty"
              className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3 w-3" /> Auto
            </button>
          </div>

          <div className="p-2.5 space-y-2">
            {/* Tool Selector */}
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setToolMode('assign')}
                className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                  toolMode === 'assign'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Pencil className="h-3 w-3" /> Place
              </button>
              <button
                type="button"
                onClick={() => setToolMode('unavail')}
                className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                  toolMode === 'unavail'
                    ? 'bg-white text-rose-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Ban className="h-3 w-3" /> Unavail
              </button>
              <button
                type="button"
                onClick={() => setToolMode('erase')}
                className={`inline-flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                  toolMode === 'erase'
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eraser className="h-3 w-3" /> Erase
              </button>
            </div>

            <label className="flex items-center gap-2 px-1 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={adminOverride}
                onChange={(e) => setAdminOverride(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Admin override (edit locked slots)
            </label>

            <div className="space-y-1.5 pt-0.5">
              {facCourses.map((w) => {
                const placed = countPlacedHoursForWorkload(state, w.id);
                const target = Number(w.hours) || 0;
                const col = getDisplayColor(w);
                const isSel = selectedWl?.id === w.id;
                const isOther = w.className !== focusClass;
                const shName = SHAPE_VARIANTS[(w.shapeIdx || 0) % 8].name;

                return (
                  <div
                    key={w.id}
                    draggable
                    onDragStart={() => setDragPayload({ kind: 'palette', workloadId: w.id })}
                    onDragEnd={() => setDragPayload(null)}
                    style={getPatternTileStyle(col, w.shapeIdx || 0)}
                    onMouseEnter={() => setHoverWlId(w.id)}
                    onMouseLeave={() => setHoverWlId(null)}
                    className={`rounded-lg p-2 transition-transform cursor-grab active:cursor-grabbing ${
                      isSel ? 'ring-2 ring-indigo-600 ring-offset-1' : ''
                    } ${isOther ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMutate((prev) => ({
                              ...prev,
                              workload: prev.workload.map((item) =>
                                item.id === w.id
                                  ? { ...item, shapeIdx: ((item.shapeIdx || 0) + 1) % 8 }
                                  : item
                              ),
                            }));
                          }}
                          aria-label={`Change shape for ${w.abbrev} (${shName})`}
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-white/90 border border-slate-300/70"
                        >
                          <ShapeIcon shapeIdx={w.shapeIdx || 0} color={col} size={10} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSetSelectedWorkload(w.id);
                            onSetSelectedClass(w.className);
                            setToolMode('assign');
                          }}
                          className="truncate text-left text-xs font-extrabold hover:underline"
                        >
                          {w.abbrev}
                        </button>
                      </div>
                      <span className="font-mono text-[10px] font-semibold opacity-80 shrink-0">
                        {shortClassTag(w.className)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSetSelectedWorkload(w.id);
                        onSetSelectedClass(w.className);
                        setToolMode('assign');
                      }}
                      className="mt-1 w-full text-left"
                    >
                      <div className="flex items-center justify-between text-[10px] opacity-90 tabular-nums">
                        <span>
                          {w.blockSize > 1 ? `${w.blockSize}h block` : w.type} · {placed}/{target}h
                        </span>
                        <span className="font-bold">
                          {placed < target ? `Next #${placed + 1}` : 'Complete'}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-0.5">
                        {Array.from({ length: Math.max(target, placed) }, (_, i) => {
                          const filled = i < placed;
                          return (
                            <span
                              key={i}
                              className={`inline-flex h-4 w-4 items-center justify-center rounded font-mono text-[9px] font-bold ${
                                filled
                                  ? 'text-white'
                                  : 'border border-dashed border-slate-400/70 bg-white/60 text-slate-500'
                              }`}
                              style={filled ? { backgroundColor: col } : undefined}
                            >
                              {i + 1}
                            </span>
                          );
                        })}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* CENTER COLUMN: Interactive Timetable Grid */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden min-w-0">
        <div
          className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3"
          style={{ backgroundColor: `rgba(${actRgb.r},${actRgb.g},${actRgb.b},0.07)` }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white tabular-nums"
              style={{ backgroundColor: activeFac.color }}
            >
              {activeOrder + 1}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-slate-900">
                {activeFac.name}{' '}
                <span className="font-normal text-xs text-slate-500">· Tier {activeFac.tier}</span>
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                Placed <strong>{activeHrs.placed}/{activeHrs.target} hrs</strong>
                {selectedWl ? ` · Active: ${selectedWl.abbrev} (${selectedWl.className})` : ''}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleColorMode}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Palette className="h-3.5 w-3.5" />
              {colorMode === 'faculty' ? 'Faculty Colors' : 'Unique Colors'}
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
              onClick={() => {
                onMutate((prev) => ({
                  ...prev,
                  faculty: prev.faculty.map((f) =>
                    f.id === activeFac.id ? { ...f, done: true } : f
                  ),
                }), `Completed ${shortFacName(activeFac.name)}'s turn`);
                const next = sortedFac[activeOrder + 1];
                if (next) {
                  onSetActiveFaculty(next.id);
                  const nCls = state.workload.find(
                    (w) => w.facultyId === next.id && !w.excludeClash
                  )?.className;
                  if (nCls) onSetSelectedClass(nCls);
                }
              }}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              {activeFac.done ? 'Turn Done' : 'Done & Next →'}
            </button>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Class Tabs + Step 4 Jump */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Classes">
              {allClasses.map((cls) => (
                <button
                  key={cls}
                  type="button"
                  role="tab"
                  aria-selected={cls === focusClass}
                  onClick={() => onSetSelectedClass(cls)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    cls === focusClass
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cls}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onGoStep4}
              className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              Auto-Fill Remaining →
            </button>
          </div>

          {/* Lookahead Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLookahead}
                  onChange={(e) => setShowLookahead(e.target.checked)}
                />
                Show next faculty slots
              </label>
              <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={highlightSmart}
                  onChange={(e) => setHighlightSmart(e.target.checked)}
                />
                Highlight smart picks
              </label>
            </div>
            <label className="flex items-center gap-2">
              <span className="font-medium text-slate-500">Compare</span>
              <select
                value={compareFacultyId}
                onChange={(e) => setCompareFacultyId(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value="__AUTO__">
                  Auto ({nextFac ? shortFacName(nextFac.name) : 'None'})
                </option>
                {sortedFac
                  .filter((f) => f.id !== activeFac.id)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>

          {/* Main Timetable Grid */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] border-collapse table-fixed">
              <thead>
                <tr>
                  <th
                    rowSpan={2}
                    className="w-14 border border-slate-300 bg-slate-50 py-1.5 text-xs font-bold text-slate-700"
                  >
                    Day
                  </th>
                  {state.slots.map((s) => {
                    if (s.type === 'mentor') {
                      return (
                        <th
                          key={s.id}
                          className="w-9 border border-slate-300 bg-slate-50 text-[9px] font-mono font-semibold text-slate-600 py-1"
                        >
                          {s.start}
                        </th>
                      );
                    }
                    if (s.type === 'break') {
                      return (
                        <th
                          key={s.id}
                          rowSpan={2}
                          className="w-6 border border-slate-300 bg-amber-50/80 text-[8.5px] font-bold text-amber-800 leading-tight"
                        >
                          B<br />R<br />K
                        </th>
                      );
                    }
                    return (
                      <th
                        key={s.id}
                        className="border border-slate-300 bg-slate-50 py-1.5 text-xs font-bold text-slate-900"
                      >
                        {s.label}
                      </th>
                    );
                  })}
                </tr>
                <tr>
                  {state.slots
                    .filter((s) => s.type !== 'break')
                    .map((s) => (
                      <th
                        key={s.id}
                        className="border border-slate-300 bg-slate-100/80 py-0.5 font-mono text-[9px] font-medium text-slate-500 tabular-nums"
                      >
                        {s.type === 'mentor' ? s.end : `${s.start}–${s.end}`}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {activeDays.map((day, dIdx) => {
                  let pCounter = 0;
                  return (
                    <tr key={day}>
                      <td className="border border-slate-300 bg-slate-50 text-center text-xs font-bold text-slate-700">
                        {day.slice(0, 3)}
                      </td>
                      {state.slots.map((s) => {
                        if (s.type === 'mentor') {
                          return dIdx === 0 ? (
                            <td
                              key={s.id}
                              rowSpan={activeDays.length}
                              className="border border-slate-300 bg-slate-50 text-center align-middle"
                            >
                              <span className="vertical-label inline-block text-[9px] font-bold text-slate-500">
                                {s.label}
                              </span>
                            </td>
                          ) : null;
                        }
                        if (s.type === 'break') {
                          return dIdx === 0 ? (
                            <td
                              key={s.id}
                              rowSpan={activeDays.length}
                              className="border border-slate-300 bg-amber-50/70 text-center align-middle"
                            >
                              <span className="vertical-label inline-block text-[9px] font-bold text-amber-800">
                                {s.label}
                              </span>
                            </td>
                          ) : null;
                        }

                        const p = pCounter++;
                        if (day === 'Saturday' && state.saturdayMode === 'reserved') {
                          return (
                            <td
                              key={s.id}
                              className="border border-slate-300 bg-slate-50 px-1 text-center text-[10px] font-semibold text-slate-500"
                            >
                              {p < 2 ? state.saturdayLabels.first : state.saturdayLabels.rest}
                            </td>
                          );
                        }

                        const cell = state.schedule[focusClass]?.[day]?.[p] || null;
                        const myUnav = isFacultyUnavailable(state, activeFac.id, day, p);
                        const myBusy = isFacultyBusyAt(state, activeFac.id, day, p, focusClass);
                        const nextSt = lookahead.focusCellStatus[`${day}|${p}`];
                        const isSync = hoverSlot?.day === day && hoverSlot?.p === p;
                        const isGlow = Boolean(cell && hoverWlId && cell.workloadId === hoverWlId);
                        const isSmart =
                          !cell &&
                          !myUnav &&
                          !myBusy &&
                          showLookahead &&
                          highlightSmart &&
                          nextFac &&
                          nextSt &&
                          nextSt !== 'free' &&
                          nextSt !== 'lab_free';

                        const wl = cell
                          ? state.workload.find((w) => w.id === cell.workloadId)
                          : undefined;
                        const owner = cell
                          ? state.faculty.find((f) => f.id === cell.facultyId)
                          : undefined;
                        const seqObj = cell
                          ? seqInfo.map.get(`${focusClass}|${day}|${p}`)
                          : undefined;
                        const dispCol = getDisplayColor(wl);

                        return (
                          <td
                            key={s.id}
                            onDragOver={(e) => e.preventDefault()}
                            onDrop={(e) => handleDropOnSlot(e, day, p)}
                            onMouseEnter={() => {
                              setHoverSlot({ day, p });
                              setHoverWlId(cell?.workloadId || null);
                            }}
                            onMouseLeave={() => {
                              setHoverSlot(null);
                              setHoverWlId(null);
                            }}
                            className={`h-[64px] border border-slate-300 p-0.5 align-middle relative ${
                              myUnav
                                ? 'unavail-hatch'
                                : myBusy
                                  ? 'bg-slate-100'
                                  : isSmart
                                    ? 'bg-emerald-50/90 hover:bg-emerald-100'
                                    : !cell
                                      ? 'bg-white hover:bg-indigo-50/70'
                                      : 'bg-white'
                            } ${isSync ? 'sync-hover-ring' : ''} ${
                              isGlow ? 'same-subj-ring' : ''
                            }`}
                          >
                            {cell ? (
                              <button
                                type="button"
                                draggable
                                onDragStart={() => setDragPayload({ kind: 'cell', day, p })}
                                onDragEnd={() => setDragPayload(null)}
                                onClick={() => handleCellClick(day, p)}
                                style={getPatternTileStyle(dispCol, wl?.shapeIdx || 0)}
                                aria-label={`${day} P${p + 1}: ${cell.abbrev}${
                                  seqObj ? `, session ${seqObj.seq} of ${seqObj.total}` : ''
                                }${cell.isPriorityLock ? ', locked' : ''}. Click to remove or drag to move.`}
                                className="flex h-full w-full flex-col justify-between rounded-[5px] px-1.5 py-1 text-left transition-opacity cursor-grab active:cursor-grabbing"
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="inline-flex items-center gap-1 min-w-0">
                                    <ShapeIcon
                                      shapeIdx={wl?.shapeIdx || 0}
                                      color={dispCol}
                                      size={10}
                                    />
                                    <span className="truncate text-[11px] font-extrabold leading-tight">
                                      {cell.abbrev}
                                    </span>
                                  </span>
                                  {showSeqBadges && seqObj && (
                                    <span
                                      className="shrink-0 rounded-full px-1 py-0.5 font-mono text-[8.5px] font-bold leading-none text-white"
                                      style={{ backgroundColor: dispCol }}
                                    >
                                      #{seqObj.seq}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="inline-flex items-center gap-0.5 font-mono text-[9px] font-semibold opacity-85">
                                    {seqObj ? `${seqObj.seq}/${seqObj.total}` : ''}
                                    {cell.isPriorityLock && <Lock className="h-2.5 w-2.5" />}
                                  </span>
                                  <span
                                    className="rounded px-1 py-0.5 text-[8px] font-bold leading-none text-white"
                                    style={{ backgroundColor: owner?.color || dispCol }}
                                  >
                                    {getFacultyInitials(owner?.name)}
                                  </span>
                                </div>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleCellClick(day, p)}
                                aria-label={`${day} P${p + 1}: ${
                                  myUnav
                                    ? 'Marked unavailable'
                                    : myBusy
                                      ? `Busy in ${myBusy.className}`
                                      : isSmart
                                        ? 'Smart pick, zero impact'
                                        : 'Empty slot, click to assign'
                                }`}
                                className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-center"
                              >
                                {myUnav ? (
                                  <span className="text-[9.5px] font-bold text-rose-700">UNAVAIL</span>
                                ) : myBusy ? (
                                  <span className="text-[9px] font-semibold text-slate-500 leading-tight">
                                    Busy
                                    <br />
                                    {shortClassTag(myBusy.className)}
                                  </span>
                                ) : showLookahead && nextFac ? (
                                  isSmart ? (
                                    <>
                                      <span className="inline-flex items-center gap-0.5 text-[9.5px] font-bold text-emerald-800">
                                        <Star className="h-2.5 w-2.5 fill-emerald-700 text-emerald-700" />
                                        SMART
                                      </span>
                                      <span className="text-[8.5px] text-emerald-700">0 impact</span>
                                    </>
                                  ) : nextSt === 'lab_free' ? (
                                    <>
                                      <span className="text-[9px] font-semibold text-slate-600">
                                        {getFacultyInitials(nextFac.name)} free
                                      </span>
                                      <span className="text-[8.5px] font-bold text-amber-800">
                                        Lab pair
                                      </span>
                                    </>
                                  ) : nextSt === 'free' ? (
                                    <span className="text-[9px] font-medium text-slate-500">
                                      {getFacultyInitials(nextFac.name)} free
                                    </span>
                                  ) : (
                                    <span className="text-sm font-semibold text-slate-300">+</span>
                                  )
                                ) : (
                                  <span className="text-sm font-semibold text-slate-300">+</span>
                                )}
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Shape Key */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-[10.5px] font-bold text-slate-500 mr-1">Shape Key</span>
            {facCourses.map((w) => {
              const col = getDisplayColor(w);
              const placed = countPlacedHoursForWorkload(state, w.id);
              return (
                <button
                  key={w.id}
                  type="button"
                  style={getPatternTileStyle(col, w.shapeIdx || 0)}
                  onMouseEnter={() => setHoverWlId(w.id)}
                  onMouseLeave={() => setHoverWlId(null)}
                  onClick={() => {
                    onSetSelectedWorkload(w.id);
                    onSetSelectedClass(w.className);
                    setToolMode('assign');
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold"
                >
                  <ShapeIcon shapeIdx={w.shapeIdx || 0} color={col} size={10} />
                  <span>{w.abbrev}</span>
                  <span className="font-mono text-[10px] font-normal opacity-80 tabular-nums">
                    {placed}/{w.hours}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Hover Inspector */}
          <div
            className={`rounded-lg border px-3.5 py-2 text-xs ${
              inspectorTone === 'good'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : inspectorTone === 'warn'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
            }`}
          >
            {inspectorText}
          </div>
        </div>
      </section>

      {/* RIGHT COLUMN: Aligned Side Matrices & Smart Picks */}
      <div className="space-y-4 lg:col-span-2 xl:col-span-1">
        <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {([
            ['next', 'Next Faculty'],
            ['mine', 'My Individual'],
            ['split', 'Split Both'],
          ] as [SidePanelMode, string][]).map(([mode, lbl]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setSidePanelMode(mode)}
              className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                sidePanelMode === mode
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        {(sidePanelMode === 'mine' || sidePanelMode === 'split') && (
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div
              className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5"
              style={{ backgroundColor: `rgba(${actRgb.r},${actRgb.g},${actRgb.b},0.08)` }}
            >
              <h3 className="text-xs font-bold text-slate-900 truncate">
                {shortFacName(activeFac.name)} (Individual)
              </h3>
              <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                {activeHrs.placed}/{activeHrs.target}h
              </span>
            </div>
            <div className="p-2.5">{renderSideMatrix(activeFac.id, 'mine')}</div>
          </section>
        )}

        {nextFac && (sidePanelMode === 'next' || sidePanelMode === 'split') && (
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div
              className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5"
              style={{ backgroundColor: `${nextFac.color}14` }}
            >
              <h3 className="text-xs font-bold text-slate-900 truncate">
                Next: {shortFacName(nextFac.name)}
              </h3>
              <span className="font-mono text-[11px] font-semibold text-emerald-800 tabular-nums">
                {lookahead.focusFreeCount} free
              </span>
            </div>
            <div className="p-2.5 space-y-3">
              {renderSideMatrix(nextFac.id, 'next')}

              <div className="border-t border-slate-100 pt-2.5">
                <div className="mb-1.5 text-[10px] font-bold text-slate-500">
                  Capacity Gauge (Needs vs Free)
                </div>
                <div className="space-y-2">
                  {lookahead.perClass.length === 0 ? (
                    <div className="text-[11px] text-slate-500">No courses remaining.</div>
                  ) : (
                    lookahead.perClass.map((c) => {
                      const tight = c.freeSlots < c.remHrs;
                      const pct = c.remHrs
                        ? Math.min(100, Math.round((Math.min(c.freeSlots, c.remHrs) / c.remHrs) * 100))
                        : 100;
                      return (
                        <div key={c.className} className="grid grid-cols-[54px_1fr_auto] items-center gap-2 text-[11px]">
                          <strong className="text-slate-800 truncate">{shortClassTag(c.className)}</strong>
                          <div>
                            <div
                              className={`flex justify-between text-[10px] tabular-nums ${
                                tight ? 'font-semibold text-rose-700' : 'text-slate-500'
                              }`}
                            >
                              <span>Need {c.remHrs}h</span>
                              <span>{c.freeSlots} free</span>
                            </div>
                            <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className={`h-full rounded-full ${
                                  tight ? 'bg-rose-600' : 'bg-emerald-600'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                          <span className="font-mono text-[10px] text-slate-600 tabular-nums">
                            {c.remLabPairs > 0 ? `Lab ${c.freeLabPairs}/${c.remLabPairs}` : 'OK'}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
            <h3 className="text-xs font-bold text-slate-900">Quick Smart Picks</h3>
            <span className="font-mono text-[11px] text-emerald-700 font-semibold">
              {selectedWl?.abbrev || '—'}
            </span>
          </div>
          <div className="p-3">
            {smartPicks.length === 0 ? (
              <p className="text-xs text-slate-500">
                Select a subject with remaining hours to see zero-impact suggestions.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {smartPicks.map((sp) => (
                  <button
                    key={`${sp.day}-${sp.p}`}
                    type="button"
                    disabled={!selectedWl}
                    onClick={() => selectedWl && placeCourseAt(selectedWl, sp.day, sp.p)}
                    title={sp.reason}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      sp.zeroImpact
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                        : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {sp.zeroImpact && (
                      <Star className="h-2.5 w-2.5 fill-emerald-700 text-emerald-700" />
                    )}
                    {sp.day.slice(0, 3)} P{sp.p + 1}
                    {sp.block > 1 ? `–P${sp.p + sp.block}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
