import { ArrowRight, Play, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { ALL_DAYS } from '../data/presets';
import type { AppState, SolverOptions, SolverReport } from '../types';
import { auditSchedule, getClassNames } from '../utils/scheduler';

interface Step4AutoBuilderProps {
  state: AppState;
  solverOptions: SolverOptions;
  lastReport: SolverReport | null;
  onChangeOptions: (next: SolverOptions) => void;
  onRunAutoBuilder: () => void;
  onClearAutoOnly: () => void;
  onClearAll: () => void;
  onJumpToCourse: (className: string, facultyId: string, workloadId: string) => void;
  onGoStep5: () => void;
}

export function Step4AutoBuilder({
  state,
  solverOptions,
  lastReport,
  onChangeOptions,
  onRunAutoBuilder,
  onClearAutoOnly,
  onClearAll,
  onJumpToCourse,
  onGoStep5,
}: Step4AutoBuilderProps) {
  const audit = auditSchedule(state);
  const remaining = Math.max(0, audit.totalRequired - audit.totalPlaced);
  const classes = getClassNames(state);
  const pctDone = audit.totalRequired
    ? Math.min(100, Math.round((audit.totalPlaced / audit.totalRequired) * 100))
    : 0;

  const toggle = (key: keyof SolverOptions) => {
    onChangeOptions({ ...solverOptions, [key]: !solverOptions[key] });
  };

  return (
    <div className="space-y-4">
      {/* 4-column Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">Total Required</div>
          <div className="mt-1 text-2xl font-bold font-mono text-slate-900 tabular-nums">
            {audit.totalRequired}h
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {classes.length} classes · {pctDone}% scheduled
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">Priority Locked</div>
          <div className="mt-1 text-2xl font-bold font-mono text-indigo-700 tabular-nums">
            {audit.lockedHours}h
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Pinned from Step 3</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">Auto-Scheduled</div>
          <div className="mt-1 text-2xl font-bold font-mono text-emerald-700 tabular-nums">
            {audit.autoHours}h
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {audit.clashCount} faculty clash{audit.clashCount === 1 ? '' : 'es'}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="text-xs font-medium text-slate-500">Remaining Open</div>
          <div
            className={`mt-1 text-2xl font-bold font-mono tabular-nums ${
              remaining > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {remaining}h
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {remaining === 0 ? 'All hours placed' : 'Ready to auto-build'}
          </div>
        </div>
      </div>

      {/* Solver Report Banner */}
      {lastReport && (
        <div
          className={`rounded-xl border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
            lastReport.unplaced.length
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-emerald-200 bg-emerald-50 text-emerald-950'
          }`}
        >
          <div>
            <div className="text-sm font-bold">
              {lastReport.unplaced.length
                ? `Auto-Build finished with ${lastReport.unplaced.length} constrained subject(s)`
                : 'Auto-Build complete — zero clashes'}
            </div>
            <div className="mt-0.5 text-xs opacity-90 tabular-nums">
              Placed {lastReport.newlyPlaced}h · Preserved {lastReport.preservedLocks} locked hrs
              {lastReport.repairedCount > 0 ? ` · Repaired ${lastReport.repairedCount}h via swap` : ''} ·{' '}
              {lastReport.attemptsRun} pass(es) in {lastReport.durationMs}ms
            </div>
          </div>
          <button
            type="button"
            onClick={onGoStep5}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            View Master Timetables <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Unplaced Diagnostics */}
      {lastReport && lastReport.unplaced.length > 0 && (
        <section className="rounded-xl border border-rose-200 bg-white overflow-hidden">
          <div className="border-b border-rose-100 bg-rose-50/70 px-5 py-3">
            <h3 className="text-sm font-bold text-rose-950">
              Unplaced Hours ({lastReport.unplaced.reduce((s, u) => s + u.missing, 0)}h remaining)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">Class</th>
                  <th className="px-4 py-2.5 font-semibold">Subject</th>
                  <th className="px-4 py-2.5 font-semibold">Faculty</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Missing</th>
                  <th className="px-4 py-2.5 font-semibold">Diagnostic</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {lastReport.unplaced.map((u) => {
                  const wl = state.workload.find((w) => w.id === u.workloadId);
                  return (
                    <tr key={u.workloadId} className="border-b border-slate-100">
                      <td className="px-4 py-2.5 font-medium text-slate-700">{u.className}</td>
                      <td className="px-4 py-2.5 font-bold text-slate-900">{u.abbrev}</td>
                      <td className="px-4 py-2.5 text-slate-600">{u.facultyName}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-700 tabular-nums">
                        {u.missing}h
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{u.reason}</td>
                      <td className="px-4 py-2.5 text-right">
                        {wl && (
                          <button
                            type="button"
                            onClick={() => onJumpToCourse(wl.className, wl.facultyId, wl.id)}
                            className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap"
                          >
                            Edit in Step 3 →
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Main Auto-Builder Card */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Conflict-Free Auto-Builder</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Multi-pass MRV solver with local swap repair. Preserves 100% of Step 3 Priority Locks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRunAutoBuilder}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" /> Run Auto-Builder
            </button>
            <button
              type="button"
              onClick={onClearAutoOnly}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Clear Auto-Built
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" /> Reset Grid
            </button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <div className="mb-3 flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
              Scheduling Preferences
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
              {(
                [
                  ['preferAfternoonLabs', 'Prefer afternoon slots for labs'],
                  ['preferMorningTheory', 'Prefer morning slots for theory'],
                  ['avoidSameDayRepeat', 'Spread theory across distinct days'],
                  ['avoidBackToBackTheory', 'Avoid back-to-back same subject'],
                  ['respectFirstHourCap', 'Honor max 1st-hour caps'],
                  ['respectMaxConsecutive', 'Honor max consecutive periods'],
                  ['balanceDailyLoad', 'Balance faculty daily workload'],
                  ['useRepairPass', 'Enable 1-step swap repair pass'],
                ] as [keyof SolverOptions, string][]
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 cursor-pointer hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(solverOptions[key])}
                    onChange={() => toggle(key)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <label htmlFor="solver-attempts" className="text-xs font-medium text-slate-700">
                Optimization Restarts
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="solver-attempts"
                  type="range"
                  min={1}
                  max={24}
                  value={solverOptions.maxAttempts}
                  onChange={(e) =>
                    onChangeOptions({ ...solverOptions, maxAttempts: Number(e.target.value) })
                  }
                  className="w-32 accent-indigo-600"
                />
                <span className="w-8 text-right font-mono text-xs font-bold text-slate-900 tabular-nums">
                  {solverOptions.maxAttempts}
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="mb-3 text-xs font-bold text-slate-800">Constraint Summary</div>
            <ul className="space-y-2 text-xs text-slate-600 leading-relaxed">
              <li className="border-b border-slate-100 pb-2">
                <strong className="text-slate-900">Lock Protection:</strong> All{' '}
                {audit.lockedHours} slot(s) picked in Step 3 stay pinned in place.
              </li>
              <li className="border-b border-slate-100 pb-2">
                <strong className="text-slate-900">Break Integrity:</strong> Multi-hour lab blocks never
                split across morning break, lunch, or power nap.
              </li>
              <li className="border-b border-slate-100 pb-2">
                <strong className="text-slate-900">MRV + Swap Repair:</strong> Tightest subjects and lab
                blocks are scheduled first. If a theory slot blocks a remaining class, the repair pass
                cleanly relocates that non-locked slot.
              </li>
              <li>
                <strong className="text-slate-900">Live Validation:</strong> Active schedule spans{' '}
                {ALL_DAYS.filter((d) => state.workingDays[d]).length} working days with{' '}
                {audit.issues.filter((i) => i.severity === 'error').length} hard conflict(s) and{' '}
                {audit.issues.filter((i) => i.severity === 'warning').length} advisory notice(s).
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
