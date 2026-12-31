import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2, Wand2 } from 'lucide-react';
import { ALL_DAYS, getBellPreset } from '../data/presets';
import type { AppState, BellSlot, SaturdayMode, SlotType } from '../types';
import { getPeriods, getTeachDays, minsToTime, timeToMins } from '../utils/scheduler';

interface Step1SetupProps {
  state: AppState;
  onMutate: (fn: (draft: AppState) => AppState, toastMsg?: string) => void;
  onConfirm: (title: string, text: string, onYes: () => void) => void;
  onNext: () => void;
}

export function Step1Setup({ state, onMutate, onConfirm, onNext }: Step1SetupProps) {
  const periods = getPeriods(state.slots);
  const teachDays = getTeachDays(state);
  const totalMins = state.slots.reduce(
    (s, sl) => s + Math.max(5, timeToMins(sl.end) - timeToMins(sl.start)),
    0
  );
  const weeklyClassSlots = periods.length * teachDays.length;

  const updateMeta = (key: keyof AppState['meta'], value: string) => {
    onMutate((prev) => ({ ...prev, meta: { ...prev.meta, [key]: value } }));
  };

  const updateSlot = (idx: number, patch: Partial<BellSlot>) => {
    onMutate((prev) => {
      const slots = prev.slots.map((s, i) => (i === idx ? { ...s, ...patch } : s));
      return { ...prev, slots };
    });
  };

  const moveSlot = (idx: number, dir: -1 | 1) => {
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= state.slots.length) return;
    onMutate((prev) => {
      const slots = [...prev.slots];
      [slots[idx], slots[swapIdx]] = [slots[swapIdx], slots[idx]];
      return { ...prev, slots };
    });
  };

  const deleteSlot = (idx: number) => {
    onMutate(
      (prev) => ({ ...prev, slots: prev.slots.filter((_, i) => i !== idx) }),
      'Removed bell slot'
    );
  };

  const addSlot = (type: SlotType) => {
    onMutate((prev) => {
      const last = prev.slots[prev.slots.length - 1];
      const start = last ? last.end : '09:00';
      const dur = type === 'break' ? 20 : type === 'mentor' ? 10 : 45;
      const end = minsToTime(timeToMins(start) + dur);
      const label =
        type === 'break'
          ? 'BREAK'
          : type === 'mentor'
            ? 'Mentor Mentee'
            : `P${getPeriods(prev.slots).length + 1}`;
      return {
        ...prev,
        slots: [...prev.slots, { id: `sl_${Date.now()}`, type, label, start, end }],
      };
    }, `Added ${type}`);
  };

  const syncSequentialTimes = () => {
    onMutate((prev) => {
      if (!prev.slots.length) return prev;
      const next: BellSlot[] = [];
      let cursor = timeToMins(prev.slots[0].start);
      for (const sl of prev.slots) {
        const dur = Math.max(5, timeToMins(sl.end) - timeToMins(sl.start));
        next.push({ ...sl, start: minsToTime(cursor), end: minsToTime(cursor + dur) });
        cursor += dur;
      }
      return { ...prev, slots: next };
    }, 'Synced sequential start & end times');
  };

  const hasTimingWarnings = state.slots.some((sl, idx) => {
    const dur = timeToMins(sl.end) - timeToMins(sl.start);
    const prevEnd = idx > 0 ? timeToMins(state.slots[idx - 1].end) : -1;
    return dur <= 0 || (idx > 0 && timeToMins(sl.start) < prevEnd);
  });

  return (
    <div className="space-y-4">
      {/* Institution Metadata */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Institution Setup &amp; Working Days</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {periods.length} periods/day · {teachDays.length} teaching days · {weeklyClassSlots} weekly slots/class
            </p>
          </div>
          <button
            type="button"
            onClick={onNext}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            Continue to Workload →
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Institution Name</span>
              <input
                type="text"
                value={state.meta.institution}
                onChange={(e) => updateMeta('institution', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Department</span>
              <input
                type="text"
                value={state.meta.department}
                onChange={(e) => updateMeta('department', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Academic Year / Sem</span>
              <input
                type="text"
                value={state.meta.academicYear}
                onChange={(e) => updateMeta('academicYear', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-600"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">W.E.F. Date</span>
              <input
                type="text"
                value={state.meta.wef}
                onChange={(e) => updateMeta('wef', e.target.value)}
                placeholder="DD/MM/YYYY"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-indigo-600"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600">Default Hall No.</span>
              <input
                type="text"
                value={state.meta.defaultHall}
                onChange={(e) => updateMeta('defaultHall', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-indigo-600"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-slate-700">Working Days</span>
              {ALL_DAYS.map((day) => (
                <label
                  key={day}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={state.workingDays[day]}
                    onChange={(e) =>
                      onMutate((prev) => ({
                        ...prev,
                        workingDays: { ...prev.workingDays, [day]: e.target.checked },
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  {day.slice(0, 3)}
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700 whitespace-nowrap">Saturday Mode</span>
                <select
                  value={state.saturdayMode}
                  onChange={(e) =>
                    onMutate((prev) => ({
                      ...prev,
                      saturdayMode: e.target.value as SaturdayMode,
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="reserved">Reserved (Placement / Activities)</option>
                  <option value="regular">Regular Teaching Day</option>
                  <option value="off">Holiday / Off</option>
                </select>
              </label>

              {state.saturdayMode === 'reserved' && (
                <div className="flex items-center gap-2 text-xs">
                  <input
                    type="text"
                    aria-label="Saturday first two periods label"
                    value={state.saturdayLabels.first}
                    onChange={(e) =>
                      onMutate((prev) => ({
                        ...prev,
                        saturdayLabels: { ...prev.saturdayLabels, first: e.target.value },
                      }))
                    }
                    placeholder="P1–P2 label"
                    className="w-28 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label="Saturday remaining periods label"
                    value={state.saturdayLabels.rest}
                    onChange={(e) =>
                      onMutate((prev) => ({
                        ...prev,
                        saturdayLabels: { ...prev.saturdayLabels, rest: e.target.value },
                      }))
                    }
                    placeholder="Rest label"
                    className="w-28 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Bell Schedule Builder */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Bell Schedule Builder</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {periods.length} teaching periods · {Math.round(totalMins)} total minutes in day
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onMutate((p) => ({ ...p, slots: getBellPreset('7p') }), 'Applied 7-Period preset')
              }
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              7-Period Engg
            </button>
            <button
              type="button"
              onClick={() =>
                onMutate((p) => ({ ...p, slots: getBellPreset('6p') }), 'Applied 6-Period preset')
              }
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              6-Period
            </button>
            <button
              type="button"
              onClick={() =>
                onMutate((p) => ({ ...p, slots: getBellPreset('8p') }), 'Applied 8-Period preset')
              }
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              8-Period
            </button>
            <button
              type="button"
              onClick={syncSequentialTimes}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              title="Snap each slot's start time to the previous slot's end time"
            >
              <Wand2 className="h-3.5 w-3.5" /> Snap Times
            </button>
            <button
              type="button"
              onClick={() =>
                onConfirm(
                  'Reset Timings & Working Days',
                  'Reset all period timings, breaks, mentor session, working days, and Saturday mode back to default (7-Period Engineering)? Your faculty and workload stay untouched.',
                  () =>
                    onMutate(
                      (p) => ({
                        ...p,
                        slots: getBellPreset('7p'),
                        workingDays: {
                          Monday: true,
                          Tuesday: true,
                          Wednesday: true,
                          Thursday: true,
                          Friday: true,
                          Saturday: true,
                        },
                        saturdayMode: 'reserved',
                        saturdayLabels: { first: 'Placement', rest: 'SAS VIBES' },
                      }),
                      'Reset timings to default'
                    )
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={() => addSlot('period')}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Period
            </button>
            <button
              type="button"
              onClick={() => addSlot('break')}
              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Break
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {hasTimingWarnings && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              One or more slots have overlapping or non-positive durations. Click <strong>Snap Times</strong> to realign them sequentially.
            </div>
          )}

          {/* Proportional Day Timeline */}
          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-500">Live Proportional Day Timeline</div>
            <div className="flex min-h-[54px] w-full overflow-hidden rounded-lg border border-slate-300 bg-slate-50">
              {state.slots.map((sl) => {
                const dur = Math.max(5, timeToMins(sl.end) - timeToMins(sl.start));
                const pct = (dur / Math.max(1, totalMins)) * 100;
                const cls =
                  sl.type === 'period'
                    ? 'bg-indigo-50 text-indigo-900'
                    : sl.type === 'break'
                      ? 'bg-amber-100/80 text-amber-900'
                      : 'bg-slate-200/80 text-slate-700';
                const shortLabel =
                  dur < 22
                    ? sl.type === 'mentor'
                      ? 'MM'
                      : /nap/i.test(sl.label)
                        ? 'Nap'
                        : 'Brk'
                    : sl.label;
                return (
                  <div
                    key={sl.id}
                    style={{ width: `${pct}%` }}
                    title={`${sl.label} (${sl.start}–${sl.end}, ${dur}m)`}
                    className={`flex min-w-[34px] flex-col items-center justify-center border-r border-white/70 px-1 py-1.5 text-center last:border-r-0 ${cls}`}
                  >
                    <span className="max-w-full truncate text-[10px] font-bold">{shortLabel}</span>
                    <span className="font-mono text-[9.5px] opacity-80 tabular-nums">{dur}m</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                  <th className="px-3 py-2.5 font-semibold w-10">#</th>
                  <th className="px-3 py-2.5 font-semibold w-40">Slot Type</th>
                  <th className="px-3 py-2.5 font-semibold">Label</th>
                  <th className="px-3 py-2.5 font-semibold w-32">Start</th>
                  <th className="px-3 py-2.5 font-semibold w-32">End</th>
                  <th className="px-3 py-2.5 font-semibold w-24 text-right">Duration</th>
                  <th className="px-3 py-2.5 font-semibold w-28 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {state.slots.map((sl, idx) => {
                  const dur = timeToMins(sl.end) - timeToMins(sl.start);
                  const prevEnd = idx > 0 ? timeToMins(state.slots[idx - 1].end) : -1;
                  const overlap = idx > 0 && timeToMins(sl.start) < prevEnd;
                  return (
                    <tr
                      key={sl.id}
                      className={`border-b border-slate-100 hover:bg-slate-50/80 ${
                        dur <= 0 || overlap ? 'bg-rose-50/50' : ''
                      }`}
                    >
                      <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Slot ${idx + 1} type`}
                          value={sl.type}
                          onChange={(e) => updateSlot(idx, { type: e.target.value as SlotType })}
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="period">Period</option>
                          <option value="break">Break</option>
                          <option value="mentor">Mentor / Assembly</option>
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          aria-label={`Slot ${idx + 1} label`}
                          value={sl.label}
                          onChange={(e) => updateSlot(idx, { label: e.target.value })}
                          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="time"
                          aria-label={`Slot ${idx + 1} start time`}
                          value={sl.start}
                          onChange={(e) => updateSlot(idx, { start: e.target.value })}
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="time"
                          aria-label={`Slot ${idx + 1} end time`}
                          value={sl.end}
                          onChange={(e) => updateSlot(idx, { end: e.target.value })}
                          className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        <span
                          className={
                            dur <= 0 || overlap
                              ? 'font-semibold text-rose-700'
                              : sl.type === 'break'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                          }
                        >
                          {dur} min
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => moveSlot(idx, -1)}
                          disabled={idx === 0}
                          aria-label={`Move slot ${idx + 1} up`}
                          className="inline-flex rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSlot(idx, 1)}
                          disabled={idx === state.slots.length - 1}
                          aria-label={`Move slot ${idx + 1} down`}
                          className="inline-flex rounded p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSlot(idx)}
                          aria-label={`Delete slot ${sl.label}`}
                          className="inline-flex rounded p-1 text-rose-600 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
