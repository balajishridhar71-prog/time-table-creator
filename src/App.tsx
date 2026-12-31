import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Palette,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { Modal } from './components/Modal';
import { Step1Setup } from './components/Step1Setup';
import { Step2Workload } from './components/Step2Workload';
import { Step3Picker } from './components/Step3Picker';
import { Step4AutoBuilder } from './components/Step4AutoBuilder';
import { Step5Master } from './components/Step5Master';
import {
  createBlankState,
  createSampleCivilState,
  DEFAULT_SOLVER_OPTIONS,
  FACULTY_PALETTE,
  STORAGE_KEY,
  SUBJECT_PALETTE,
} from './data/presets';
import type {
  AppState,
  ColorMode,
  MasterViewMode,
  RichDoc,
  SolverOptions,
  SolverReport,
  StepNum,
  ToastItem,
} from './types';
import { exportProjectJson } from './utils/exporters';
import {
  ensureScheduleStructure,
  getClassNames,
  getSortedFaculty,
  runAutoBuilder,
} from './utils/scheduler';

const STEP_NAV: { step: StepNum; label: string }[] = [
  { step: 1, label: 'Setup' },
  { step: 2, label: 'Workload' },
  { step: 3, label: 'Slot Picker' },
  { step: 4, label: 'Auto-Builder' },
  { step: 5, label: 'Master View' },
];

function loadInitialState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed && Array.isArray(parsed.slots) && Array.isArray(parsed.faculty)) {
        return ensureScheduleStructure(parsed);
      }
    }
  } catch {
    // Fall back to sample seed dataset
  }
  return ensureScheduleStructure(createSampleCivilState());
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadInitialState());
  const [undoStack, setUndoStack] = useState<AppState[]>([]);
  const [redoStack, setRedoStack] = useState<AppState[]>([]);

  const [step, setStep] = useState<StepNum>(3);
  const [activeFacultyId, setActiveFacultyId] = useState<string | null>(
    () => state.faculty[0]?.id || null
  );
  const [selectedClassTab, setSelectedClassTab] = useState<string>(
    () => getClassNames(state)[0] || ''
  );
  const [selectedWorkloadId, setSelectedWorkloadId] = useState<string | null>(null);
  const [colorMode, setColorMode] = useState<ColorMode>('faculty');
  const [showSeqBadges, setShowSeqBadges] = useState(true);
  const [exactDoc, setExactDoc] = useState<RichDoc | null>(null);
  const [solverOptions, setSolverOptions] = useState<SolverOptions>(DEFAULT_SOLVER_OPTIONS);
  const [lastReport, setLastReport] = useState<SolverReport | null>(null);
  const [masterViewMode, setMasterViewMode] = useState<MasterViewMode>('class');

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    text: string;
    onYes: () => void;
  }>({ open: false, title: '', text: '', onYes: () => {} });

  const addToast = useCallback(
    (message: string, type: ToastItem['type'] = 'info') => {
      const id = ++toastSeq.current;
      setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 2800);
    },
    []
  );

  // Persist workspace to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Close Project menu when clicking outside
  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const mutate = useCallback(
    (fn: (draft: AppState) => AppState, toastMsg?: string) => {
      setState((prev) => {
        const next = ensureScheduleStructure(fn(prev));
        setUndoStack((st) => [...st.slice(-39), prev]);
        setRedoStack([]);
        return next;
      });
      if (toastMsg) addToast(toastMsg, 'success');
    },
    [addToast]
  );

  const undo = useCallback(() => {
    setUndoStack((st) => {
      if (!st.length) return st;
      const previous = st[st.length - 1];
      setState((current) => {
        setRedoStack((rs) => [...rs, current]);
        return ensureScheduleStructure(previous);
      });
      addToast('Undid last action', 'info');
      return st.slice(0, -1);
    });
  }, [addToast]);

  const redo = useCallback(() => {
    setRedoStack((rs) => {
      if (!rs.length) return rs;
      const restored = rs[rs.length - 1];
      setState((current) => {
        setUndoStack((st) => [...st, current]);
        return ensureScheduleStructure(restored);
      });
      addToast('Redid action', 'info');
      return rs.slice(0, -1);
    });
  }, [addToast]);

  // Global keyboard shortcuts (Undo/Redo + Alt+1..5)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (!isTyping) {
          e.preventDefault();
          undo();
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        if (!isTyping) {
          e.preventDefault();
          redo();
        }
      } else if (e.altKey && ['1', '2', '3', '4', '5'].includes(e.key)) {
        e.preventDefault();
        setStep(Number(e.key) as StepNum);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const openConfirm = useCallback((title: string, text: string, onYes: () => void) => {
    setConfirmState({ open: true, title, text, onYes });
  }, []);

  const handleRunAutoBuilder = () => {
    const res = runAutoBuilder(state, solverOptions);
    mutate(() => res.nextState);
    setLastReport(res.report);
    if (res.report.unplaced.length === 0) {
      addToast(
        `Auto-Builder placed ${res.report.newlyPlaced}h with 0 clashes (${res.report.durationMs}ms)`,
        'success'
      );
    } else {
      addToast(
        `Placed ${res.report.newlyPlaced}h (${res.report.unplaced.length} constrained subject(s))`,
        'warning'
      );
    }
  };

  const handleAutoHarmonize = () => {
    mutate((prev) => {
      const sorted = getSortedFaculty(prev.faculty);
      const facColorMap = new Map<string, string>();
      sorted.forEach((f, idx) => {
        facColorMap.set(f.id, FACULTY_PALETTE[idx % FACULTY_PALETTE.length]);
      });
      const facCounters = new Map<string, number>();
      return {
        ...prev,
        faculty: prev.faculty.map((f) => ({
          ...f,
          color: facColorMap.get(f.id) || f.color,
        })),
        workload: prev.workload.map((w, idx) => {
          const shapeIdx = (facCounters.get(w.facultyId) || 0) % 8;
          facCounters.set(w.facultyId, shapeIdx + 1);
          return {
            ...w,
            shapeIdx,
            color: SUBJECT_PALETTE[idx % SUBJECT_PALETTE.length],
          };
        }),
      };
    }, 'Harmonized faculty colors and subject shapes');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result)) as AppState;
              if (!parsed || !Array.isArray(parsed.slots) || !Array.isArray(parsed.faculty)) {
                throw new Error('Invalid project file');
              }
              mutate(() => parsed, `Loaded "${file.name}"`);
              setActiveFacultyId(parsed.faculty[0]?.id || null);
              setSelectedClassTab(getClassNames(parsed)[0] || '');
              setLastReport(null);
            } catch {
              addToast('Invalid SchedulRank JSON file', 'error');
            }
          };
          reader.readAsText(file);
        }}
      />

      {/* Clean Single-Row Sticky Top Bar (3 zones) */}
      <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1720px] items-center justify-between gap-6 px-4 sm:px-6 h-14">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setStep(3);
            }}
            className="text-base font-extrabold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
          >
            SchedulRank
          </a>

          {/* Zone 2: 5 Single-Line Step Nav Links (Desktop) */}
          <nav
            aria-label="Timetable creation steps"
            className="hidden md:flex items-center gap-4 lg:gap-6 shrink-0"
          >
            {STEP_NAV.map((item) => {
              const active = step === item.step;
              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setStep(item.step)}
                  aria-current={active ? 'step' : undefined}
                  className={`relative py-4 text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-indigo-700' : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  <span className="font-mono text-[11px] opacity-60 mr-1">{item.step}.</span>
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-indigo-600 rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Undo/Redo + Project Menu + Primary Action */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={undo}
              disabled={undoStack.length === 0}
              aria-label="Undo last action"
              title="Undo (Ctrl+Z)"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={redoStack.length === 0}
              aria-label="Redo action"
              title="Redo (Ctrl+Y)"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
            >
              <Redo2 className="h-4 w-4" />
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Project <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      handleAutoHarmonize();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Palette className="h-3.5 w-3.5 text-slate-500" /> Auto-Harmonize Colors
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      exportProjectJson(state);
                      addToast('Saved project JSON', 'success');
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500" /> Save Project (.json)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      jsonInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Upload className="h-3.5 w-3.5 text-slate-500" /> Load Project (.json)
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      openConfirm(
                        'Load Sample Civil Dataset',
                        'Replace the current workspace with the Civil Engineering 2026–2027 (EVEN) sample dataset?',
                        () => {
                          const sample = createSampleCivilState();
                          mutate(() => sample, 'Loaded Sample Civil dataset');
                          setActiveFacultyId(sample.faculty[0]?.id || null);
                          setSelectedClassTab('II / IV A');
                          setLastReport(null);
                        }
                      );
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-slate-500" /> Load Sample Civil
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      openConfirm(
                        'Clear Workspace Cache',
                        'Clear all saved courses, faculty, and schedules to start with a blank workspace?',
                        () => {
                          try {
                            localStorage.removeItem(STORAGE_KEY);
                          } catch {
                            // Ignore
                          }
                          setUndoStack([]);
                          setRedoStack([]);
                          setState(createBlankState());
                          setActiveFacultyId(null);
                          setSelectedClassTab('');
                          setSelectedWorkloadId(null);
                          setExactDoc(null);
                          setLastReport(null);
                          setStep(2);
                          addToast('Cleared workspace cache', 'success');
                        }
                      );
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Clear Cache
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                handleRunAutoBuilder();
                setStep(4);
              }}
              className="hidden sm:inline-flex rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Auto-Build
            </button>
          </div>
        </div>
        {/* Mobile step navigation strip */}
        <nav
          aria-label="Timetable creation steps (mobile)"
          className="md:hidden flex items-center gap-4 overflow-x-auto border-t border-slate-100 px-4 no-scrollbar"
        >
          {STEP_NAV.map((item) => {
            const active = step === item.step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => setStep(item.step)}
                aria-current={active ? 'step' : undefined}
                className={`relative py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'text-indigo-700' : 'text-slate-600'
                }`}
              >
                <span className="font-mono text-[10px] opacity-60 mr-0.5">{item.step}.</span>
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-indigo-600 rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main id="top" className="mx-auto max-w-[1720px] px-4 sm:px-6 py-4 pb-14">
        <div className="no-print mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs text-slate-500">
            {state.meta.department} · {state.meta.academicYear}
          </p>
        </div>

        {step === 1 && (
          <Step1Setup
            state={state}
            onMutate={mutate}
            onConfirm={openConfirm}
            onNext={() => setStep(2)}
          />
        )}

        {step === 2 && (
          <Step2Workload
            state={state}
            colorMode={colorMode}
            exactDoc={exactDoc}
            onSetExactDoc={setExactDoc}
            onMutate={mutate}
            onConfirm={openConfirm}
            onToast={addToast}
            onNext={() => setStep(3)}
            onOpenExactInStep5={() => {
              setMasterViewMode('exact-doc');
              setStep(5);
            }}
          />
        )}

        {step === 3 && (
          <Step3Picker
            state={state}
            activeFacultyId={activeFacultyId}
            selectedClassTab={selectedClassTab}
            selectedWorkloadId={selectedWorkloadId}
            colorMode={colorMode}
            showSeqBadges={showSeqBadges}
            onSetActiveFaculty={setActiveFacultyId}
            onSetSelectedClass={setSelectedClassTab}
            onSetSelectedWorkload={setSelectedWorkloadId}
            onToggleColorMode={() =>
              setColorMode((m) => (m === 'faculty' ? 'unique' : 'faculty'))
            }
            onToggleSeqBadges={() => setShowSeqBadges((v) => !v)}
            onMutate={mutate}
            onToast={addToast}
            onGoStep4={() => setStep(4)}
            onGoStep2={() => setStep(2)}
          />
        )}

        {step === 4 && (
          <Step4AutoBuilder
            state={state}
            solverOptions={solverOptions}
            lastReport={lastReport}
            onChangeOptions={setSolverOptions}
            onRunAutoBuilder={handleRunAutoBuilder}
            onClearAutoOnly={() => {
              mutate((prev) => {
                const nextSched = { ...prev.schedule };
                for (const cls of getClassNames(prev)) {
                  const clsObj = { ...nextSched[cls] };
                  for (const d of Object.keys(clsObj) as (keyof typeof clsObj)[]) {
                    clsObj[d] = (clsObj[d] || []).map((c) => (c?.isPriorityLock ? c : null));
                  }
                  nextSched[cls] = clsObj;
                }
                return { ...prev, schedule: nextSched };
              }, 'Cleared auto-built slots (kept Priority Locks)');
              setLastReport(null);
            }}
            onClearAll={() =>
              openConfirm(
                'Reset Entire Schedule Grid',
                'Clear both Priority Locks and Auto-Built slots across all classes?',
                () => {
                  mutate((prev) => {
                    const nextSched = { ...prev.schedule };
                    for (const cls of getClassNames(prev)) {
                      const clsObj = { ...nextSched[cls] };
                      for (const d of Object.keys(clsObj) as (keyof typeof clsObj)[]) {
                        clsObj[d] = (clsObj[d] || []).map(() => null);
                      }
                      nextSched[cls] = clsObj;
                    }
                    return { ...prev, schedule: nextSched };
                  }, 'Reset entire schedule grid');
                  setLastReport(null);
                }
              )
            }
            onJumpToCourse={(cls, facId, wlId) => {
              setSelectedClassTab(cls);
              setActiveFacultyId(facId);
              setSelectedWorkloadId(wlId);
              setStep(3);
            }}
            onGoStep5={() => setStep(5)}
          />
        )}

        {step === 5 && (
          <Step5Master
            state={state}
            colorMode={colorMode}
            showSeqBadges={showSeqBadges}
            exactDoc={exactDoc}
            masterViewMode={masterViewMode}
            onChangeViewMode={setMasterViewMode}
            onToggleSeqBadges={() => setShowSeqBadges((v) => !v)}
            onSetExactDoc={setExactDoc}
            onMutate={mutate}
            onToast={addToast}
          />
        )}
      </main>

      {/* Confirm Dialog */}
      <Modal
        open={confirmState.open}
        title={confirmState.title}
        onClose={() => setConfirmState((s) => ({ ...s, open: false }))}
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmState((s) => ({ ...s, open: false }))}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                const fn = confirmState.onYes;
                setConfirmState((s) => ({ ...s, open: false }));
                fn();
              }}
              className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Confirm
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600">{confirmState.text}</p>
      </Modal>

      {/* Toast Stack */}
      <div
        className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-xs"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white shadow-lg border ${
              t.type === 'success'
                ? 'border-emerald-500/70'
                : t.type === 'error'
                  ? 'border-rose-500/70'
                  : t.type === 'warning'
                    ? 'border-amber-500/70'
                    : 'border-slate-700'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
