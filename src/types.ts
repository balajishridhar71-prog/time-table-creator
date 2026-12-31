export type DayName =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday';

export type SlotType = 'period' | 'break' | 'mentor';

export interface BellSlot {
  id: string;
  type: SlotType;
  label: string;
  start: string; // HH:MM 24h
  end: string;   // HH:MM 24h
}

export interface ClassMeta {
  yearSem: string;
  section: string;
  hallNo: string;
  wef: string;
  chiefMentor: string;
}

export interface Faculty {
  id: string;
  name: string;
  designation?: string;
  color: string;
  tier: 1 | 2 | 3 | 4 | 5;
  rank: number;
  maxFirstHours: number;
  maxConsecutive: number;
  done: boolean;
}

export interface WorkloadItem {
  id: string;
  className: string;
  facultyId: string;
  code: string;
  title: string;
  abbrev: string;
  type: string;
  credit: number;
  hours: number;
  blockSize: number;
  excludeClash: boolean;
  shapeIdx: number;
  color: string;
}

export interface ScheduleCell {
  workloadId: string;
  facultyId: string;
  abbrev: string;
  className: string;
  isPriorityLock: boolean;
}

export type SaturdayMode = 'reserved' | 'regular' | 'off';

export interface AppState {
  meta: {
    institution: string;
    department: string;
    academicYear: string;
    wef: string;
    defaultHall: string;
  };
  classMeta: Record<string, ClassMeta>;
  workingDays: Record<DayName, boolean>;
  saturdayMode: SaturdayMode;
  saturdayLabels: {
    first: string;
    rest: string;
  };
  slots: BellSlot[];
  faculty: Faculty[];
  workload: WorkloadItem[];
  schedule: Record<string, Record<DayName, (ScheduleCell | null)[]>>;
  unavailable: Record<string, Record<string, boolean>>;
}

export interface SolverOptions {
  preferAfternoonLabs: boolean;
  preferMorningTheory: boolean;
  avoidSameDayRepeat: boolean;
  avoidBackToBackTheory: boolean;
  respectFirstHourCap: boolean;
  respectMaxConsecutive: boolean;
  balanceDailyLoad: boolean;
  useRepairPass: boolean;
  maxAttempts: number;
}

export interface UnplacedDiagnostic {
  workloadId: string;
  abbrev: string;
  title: string;
  className: string;
  facultyName: string;
  missing: number;
  reason: string;
}

export interface SolverReport {
  newlyPlaced: number;
  repairedCount: number;
  preservedLocks: number;
  attemptsRun: number;
  durationMs: number;
  softScore: number;
  unplaced: UnplacedDiagnostic[];
}

export interface AuditIssue {
  severity: 'error' | 'warning';
  category: 'clash' | 'unavailable' | 'first-hour' | 'consecutive' | 'incomplete' | 'break-cross';
  message: string;
  facultyId?: string;
  className?: string;
  day?: DayName;
  periodIdx?: number;
}

export interface AuditReport {
  totalRequired: number;
  totalPlaced: number;
  lockedHours: number;
  autoHours: number;
  clashCount: number;
  issues: AuditIssue[];
  facultyStats: {
    faculty: Faculty;
    target: number;
    placed: number;
    firstHours: number;
    maxConsecSeen: number;
    dailyCounts: Record<DayName, number>;
  }[];
}

export interface SequenceEntry {
  seq: number;
  total: number;
}

export interface SequenceInfo {
  map: Map<string, SequenceEntry>;
  counters: Map<string, number>;
}

export interface LookaheadClassInfo {
  className: string;
  remHrs: number;
  freeSlots: number;
  remLabPairs: number;
  freeLabPairs: number;
}

export interface LookaheadResult {
  facId: string | null;
  perClass: LookaheadClassInfo[];
  focusCellStatus: Record<string, 'free' | 'lab_free' | 'scheduled' | 'unavail' | 'busy_other' | 'taken'>;
  focusFreeCount: number;
  focusLabPairs: number;
  needsLabInFocus: boolean;
}

export interface SmartPick {
  day: DayName;
  p: number;
  block: number;
  zeroImpact: boolean;
  score: number;
  reason: string;
}

export interface RichCell {
  text: string;
  colspan: number;
  rowspan: number;
  colIdx?: number;
}

export interface RichBlockPara {
  kind: 'para';
  text: string;
}

export interface RichBlockTable {
  kind: 'table';
  title: string;
  rows: RichCell[][];
}

export type RichBlock = RichBlockPara | RichBlockTable;

export interface RichDoc {
  fileName: string;
  kind: 'word' | 'excel';
  blocks: RichBlock[];
}

export interface ColumnMapping {
  faculty: number;
  className: number;
  code: number;
  title: number;
  abbrev: number;
  type: number;
  credit: number;
  hours: number;
  blockSize: number;
}

export interface UploadMapperState {
  fileName: string;
  sheets: Record<string, string[][]>;
  sheetNames: string[];
  selectedSheet: string;
  importAllSheets: boolean;
  headerRowIdx: number;
  carryDown: boolean;
  mode: 'replace' | 'update' | 'append';
  mapping: ColumnMapping;
}

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export type StepNum = 1 | 2 | 3 | 4 | 5;
export type ColorMode = 'faculty' | 'unique';
export type ToolMode = 'assign' | 'unavail' | 'erase';
export type SidePanelMode = 'next' | 'mine' | 'split';
export type MasterViewMode = 'class' | 'faculty' | 'exact-doc' | 'audit';
