import { ALL_DAYS } from '../data/presets';
import type {
  AppState,
  AuditIssue,
  AuditReport,
  BellSlot,
  ClassMeta,
  DayName,
  Faculty,
  LookaheadResult,
  ScheduleCell,
  SequenceInfo,
  SmartPick,
  SolverOptions,
  SolverReport,
  UnplacedDiagnostic,
  WorkloadItem,
} from '../types';

export function timeToMins(t: string): number {
  const parts = String(t || '09:00').split(':').map(Number);
  return (parts[0] || 0) * 60 + (parts[1] || 0);
}

export function minsToTime(mins: number): string {
  const clamped = ((mins % 1440) + 1440) % 1440;
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

export function formatTime12(t24: string): string {
  const [hRaw, mRaw] = String(t24 || '09:00').split(':').map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 9;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ap}`;
}

export function parseTimeTo24(str: string): string | null {
  const m = String(str || '').trim().match(/(\d{1,2})\s*[:.]\s*(\d{2})\s*(AM|PM)?/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  if (!ap && h >= 1 && h <= 6) h += 12;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = String(hex || '#3730a3').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return { r: 55, g: 48, b: 163 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function getFacultyInitials(name?: string): string {
  const clean = String(name || 'FA')
    .replace(/^(Mr\.|Ms\.|Mrs\.|Dr\.|Prof\.)\s*/i, '')
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const filtered = parts.filter((p) => p.length > 2 || !p.endsWith('.'));
    if (filtered.length >= 2) {
      return (filtered[0][0] + filtered[filtered.length - 1][0]).toUpperCase();
    }
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function shortFacName(name?: string): string {
  return String(name || '—').replace(/^(Mr\.|Ms\.|Mrs\.|Dr\.|Prof\.)\s*/i, '').trim();
}

export function shortClassTag(cls?: string): string {
  return String(cls || '')
    .replace(/\s*\/\s*[IVX]+/i, '')
    .replace(/\s+/g, '-')
    .trim();
}

export function generateAbbrev(title: string, code = ''): string {
  const words = String(title || '')
    .replace(/[^A-Za-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(and|the|for|with|engineering)$/i.test(w));
  if (words.length >= 2) return words.map((w) => w[0].toUpperCase()).join('').slice(0, 7);
  return String(code || title || 'SUB').slice(0, 7).toUpperCase();
}

export function getPeriods(slots: BellSlot[]): BellSlot[] {
  return slots.filter((s) => s.type === 'period');
}

export function getActiveDays(state: AppState): DayName[] {
  return ALL_DAYS.filter(
    (d) => state.workingDays[d] && !(d === 'Saturday' && state.saturdayMode === 'off')
  );
}

export function getTeachDays(state: AppState): DayName[] {
  return ALL_DAYS.filter(
    (d) => state.workingDays[d] && !(d === 'Saturday' && state.saturdayMode !== 'regular')
  );
}

export function getSortedFaculty(faculty: Faculty[]): Faculty[] {
  return [...faculty].sort(
    (a, b) => a.tier - b.tier || a.rank - b.rank || a.name.localeCompare(b.name)
  );
}

export function getFacultyOrderIndex(faculty: Faculty[], facId: string): number {
  return getSortedFaculty(faculty).findIndex((f) => f.id === facId);
}

export function getClassNames(state: AppState): string[] {
  const set = new Set<string>();
  state.workload.forEach((w) => {
    if (w.className) set.add(w.className);
  });
  Object.keys(state.schedule || {}).forEach((c) => set.add(c));
  return Array.from(set);
}

export function getClassMeta(state: AppState, clsName: string): ClassMeta {
  if (state.classMeta?.[clsName]) return state.classMeta[clsName];
  const m = String(clsName || '').match(/^(.+?)\s+([A-Z])$/);
  return {
    yearSem: m ? m[1].trim() : clsName,
    section: m ? m[2] : 'A',
    hallNo: state.meta.defaultHall || '',
    wef: state.meta.wef || '',
    chiefMentor: '',
  };
}

export function ensureScheduleStructure(state: AppState): AppState {
  const numP = getPeriods(state.slots).length;
  const classes = getClassNames(state);
  const schedule: AppState['schedule'] = {};

  for (const cls of classes) {
    const existingCls = state.schedule?.[cls];
    const nextCls: Record<DayName, (ScheduleCell | null)[]> = {} as Record<
      DayName,
      (ScheduleCell | null)[]
    >;
    for (const d of ALL_DAYS) {
      const src = Array.isArray(existingCls?.[d]) ? [...existingCls[d]] : [];
      while (src.length < numP) src.push(null);
      if (src.length > numP) src.length = numP;
      nextCls[d] = src;
    }
    schedule[cls] = nextCls;
  }

  return { ...state, schedule };
}

export function countPlacedHoursForWorkload(state: AppState, wlId: string): number {
  const wl = state.workload.find((w) => w.id === wlId);
  if (!wl || !state.schedule[wl.className]) return 0;
  let count = 0;
  for (const d of getTeachDays(state)) {
    const row = state.schedule[wl.className][d] || [];
    for (const cell of row) {
      if (cell && cell.workloadId === wlId) count++;
    }
  }
  return count;
}

export function countFacultyHours(
  state: AppState,
  facId: string
): { target: number; placed: number } {
  let target = 0;
  let placed = 0;
  for (const w of state.workload) {
    if (w.facultyId === facId && !w.excludeClash) {
      target += Number(w.hours) || 0;
      placed += countPlacedHoursForWorkload(state, w.id);
    }
  }
  return { target, placed };
}

export function computeSequenceMap(state: AppState): SequenceInfo {
  const map = new Map<string, { seq: number; total: number }>();
  const counters = new Map<string, number>();
  const teachDays = getTeachDays(state);
  const numP = getPeriods(state.slots).length;
  const wlMap = new Map(state.workload.map((w) => [w.id, w]));

  for (const cls of getClassNames(state)) {
    for (const d of teachDays) {
      const row = state.schedule[cls]?.[d] || [];
      for (let p = 0; p < numP; p++) {
        const cell = row[p];
        if (!cell?.workloadId) continue;
        const n = (counters.get(cell.workloadId) || 0) + 1;
        counters.set(cell.workloadId, n);
        const wl = wlMap.get(cell.workloadId);
        map.set(`${cls}|${d}|${p}`, { seq: n, total: wl ? Number(wl.hours) || 0 : n });
      }
    }
  }
  return { map, counters };
}

export function isFacultyUnavailable(
  state: AppState,
  facId: string,
  day: DayName,
  pIdx: number
): boolean {
  return Boolean(state.unavailable?.[facId]?.[`${day}|${pIdx}`]);
}

export function isFacultyBusyAt(
  state: AppState,
  facId: string,
  day: DayName,
  pIdx: number,
  excludeClass: string | null = null,
  cachedClasses?: string[],
  excludedWlIds?: Set<string>
): { className: string; abbrev: string; workloadId: string } | null {
  if (!facId) return null;
  const classes = cachedClasses ?? getClassNames(state);
  const excl =
    excludedWlIds ??
    new Set(state.workload.filter((w) => w.excludeClash).map((w) => w.id));
  for (let i = 0; i < classes.length; i++) {
    const cls = classes[i];
    if (cls === excludeClass) continue;
    const cell = state.schedule[cls]?.[day]?.[pIdx];
    if (cell && cell.facultyId === facId && !excl.has(cell.workloadId)) {
      return { className: cls, abbrev: cell.abbrev, workloadId: cell.workloadId };
    }
  }
  return null;
}

export function doesBlockCrossBreak(
  slots: BellSlot[],
  startP: number,
  blockSize: number
): boolean {
  if (blockSize <= 1) return false;
  let pIdx = -1;
  const pPositions: number[] = [];
  slots.forEach((s, idx) => {
    if (s.type === 'period') {
      pIdx++;
      pPositions[pIdx] = idx;
    }
  });
  for (let k = 0; k < blockSize - 1; k++) {
    const curSlotIdx = pPositions[startP + k];
    const nextSlotIdx = pPositions[startP + k + 1];
    if (curSlotIdx === undefined || nextSlotIdx === undefined) return true;
    for (let i = curSlotIdx + 1; i < nextSlotIdx; i++) {
      if (slots[i].type === 'break') return true;
    }
  }
  return false;
}

export function getBreakAfterPeriodSet(slots: BellSlot[]): Set<number> {
  const afterSet = new Set<number>();
  let pIdx = -1;
  slots.forEach((s) => {
    if (s.type === 'period') pIdx++;
    else if (s.type === 'break' && pIdx >= 0) afterSet.add(pIdx);
  });
  return afterSet;
}

export function getComparisonFaculty(
  faculty: Faculty[],
  activeFacId: string | null,
  compareFacultyId: string
): Faculty | null {
  const sorted = getSortedFaculty(faculty);
  if (compareFacultyId && compareFacultyId !== '__AUTO__') {
    const found = sorted.find((f) => f.id === compareFacultyId && f.id !== activeFacId);
    if (found) return found;
  }
  const idx = sorted.findIndex((f) => f.id === activeFacId);
  if (idx >= 0 && idx + 1 < sorted.length) return sorted[idx + 1];
  return sorted.find((f) => f.id !== activeFacId) || null;
}

export function analyzeFacultyLookahead(
  state: AppState,
  targetFacId: string | null,
  focusClass: string
): LookaheadResult {
  const teachDays = getTeachDays(state);
  const numP = getPeriods(state.slots).length;
  const result: LookaheadResult = {
    facId: targetFacId,
    perClass: [],
    focusCellStatus: {},
    focusFreeCount: 0,
    focusLabPairs: 0,
    needsLabInFocus: false,
  };
  if (!targetFacId) return result;

  const targetCourses = state.workload.filter(
    (w) => w.facultyId === targetFacId && !w.excludeClash
  );
  const classSet = Array.from(new Set(targetCourses.map((w) => w.className)));

  for (const cls of classSet) {
    const clsCourses = targetCourses.filter((w) => w.className === cls);
    let remHrs = 0;
    let remLabPairs = 0;
    for (const w of clsCourses) {
      const rem = Math.max(0, (Number(w.hours) || 0) - countPlacedHoursForWorkload(state, w.id));
      remHrs += rem;
      if ((Number(w.blockSize) || 1) >= 2 && rem >= 2) {
        remLabPairs += Math.floor(rem / 2);
      }
    }

    let freeSlots = 0;
    let freeLabPairs = 0;
    for (const d of teachDays) {
      const freeFlags = Array<boolean>(numP).fill(false);
      for (let p = 0; p < numP; p++) {
        const cell = state.schedule[cls]?.[d]?.[p];
        const unav = isFacultyUnavailable(state, targetFacId, d, p);
        const busyOther = isFacultyBusyAt(state, targetFacId, d, p, cls);
        const isFree = !cell && !unav && !busyOther;
        freeFlags[p] = isFree;
        if (isFree) freeSlots++;

        if (cls === focusClass) {
          let st: LookaheadResult['focusCellStatus'][string] = 'taken';
          if (cell && cell.facultyId === targetFacId) st = 'scheduled';
          else if (unav) st = 'unavail';
          else if (busyOther) st = 'busy_other';
          else if (!cell) st = 'free';
          result.focusCellStatus[`${d}|${p}`] = st;
        }
      }
      for (let p = 0; p < numP - 1; p++) {
        if (freeFlags[p] && freeFlags[p + 1] && !doesBlockCrossBreak(state.slots, p, 2)) {
          freeLabPairs++;
          if (cls === focusClass && remLabPairs > 0) {
            result.focusCellStatus[`${d}|${p}`] = 'lab_free';
            result.focusCellStatus[`${d}|${p + 1}`] = 'lab_free';
          }
        }
      }
    }

    result.perClass.push({ className: cls, remHrs, freeSlots, remLabPairs, freeLabPairs });
    if (cls === focusClass) {
      result.focusFreeCount = freeSlots;
      result.focusLabPairs = freeLabPairs;
      result.needsLabInFocus = remLabPairs > 0;
    }
  }
  return result;
}

export function getSmartPickSuggestions(
  state: AppState,
  activeFacId: string | null,
  focusClass: string,
  selectedWl: WorkloadItem | null,
  lookahead: LookaheadResult
): SmartPick[] {
  if (!activeFacId || !focusClass || !selectedWl) return [];
  const teachDays = getTeachDays(state);
  const numP = getPeriods(state.slots).length;
  const block = Math.max(1, Number(selectedWl.blockSize) || 1);
  const picks: SmartPick[] = [];

  for (const d of teachDays) {
    const dayRow = state.schedule[focusClass]?.[d] || [];
    const sameSubjCount = dayRow.filter((c) => c && c.workloadId === selectedWl.id).length;

    for (let p = 0; p <= numP - block; p++) {
      if (block > 1 && doesBlockCrossBreak(state.slots, p, block)) continue;
      let ok = true;
      let zeroImpact = true;
      let hurtsLab = false;
      for (let k = 0; k < block; k++) {
        const cell = dayRow[p + k];
        if (
          cell ||
          isFacultyUnavailable(state, activeFacId, d, p + k) ||
          isFacultyBusyAt(state, activeFacId, d, p + k, focusClass)
        ) {
          ok = false;
          break;
        }
        const nextSt = lookahead.focusCellStatus[`${d}|${p + k}`];
        if (nextSt === 'free' || nextSt === 'lab_free') zeroImpact = false;
        if (nextSt === 'lab_free') hurtsLab = true;
      }
      if (!ok) continue;

      let score = zeroImpact ? 100 : hurtsLab ? 15 : 55;
      if (sameSubjCount > 0) score -= sameSubjCount * 28;
      if (block >= 2 && p >= Math.floor(numP / 2)) score += 25;
      if (block === 1 && p === 0) score -= 5;
      const reason = zeroImpact
        ? 'Zero impact on next faculty'
        : hurtsLab
          ? 'Uses next faculty lab pair'
          : sameSubjCount === 0
            ? 'Fresh day for subject'
            : 'Same-day repeat';
      picks.push({ day: d, p, block, zeroImpact, score, reason });
    }
  }
  return picks.sort((a, b) => b.score - a.score).slice(0, 6);
}

/**
 * Checks whether placing `wl` of length `block` starting at `(day, startP)` in `wl.className` is valid.
 */
export function checkPlacementError(
  state: AppState,
  wl: WorkloadItem,
  day: DayName,
  startP: number,
  blockOverride?: number
): string | null {
  const numP = getPeriods(state.slots).length;
  const block = Math.max(1, blockOverride ?? (Number(wl.blockSize) || 1));
  if (startP < 0 || startP + block > numP) {
    return `${block}-hour block extends past the end of the day.`;
  }
  if (block > 1 && doesBlockCrossBreak(state.slots, startP, block)) {
    return `${block}-hour block cannot cross a break.`;
  }
  for (let k = 0; k < block; k++) {
    const cell = state.schedule[wl.className]?.[day]?.[startP + k];
    if (cell) return `Period P${startP + k + 1} is already occupied by ${cell.abbrev}.`;
    if (isFacultyUnavailable(state, wl.facultyId, day, startP + k)) {
      return `Faculty is marked unavailable at ${day.slice(0, 3)} P${startP + k + 1}.`;
    }
    const busy = isFacultyBusyAt(state, wl.facultyId, day, startP + k, wl.className);
    if (busy) {
      return `Clash: already teaching ${busy.abbrev} in ${busy.className} at P${startP + k + 1}.`;
    }
  }
  return null;
}

/**
 * Deep clone helper for schedule grids only (fast!).
 */
function cloneSchedule(
  schedule: AppState['schedule']
): AppState['schedule'] {
  const out: AppState['schedule'] = {};
  for (const cls of Object.keys(schedule)) {
    const clsOut = {} as Record<DayName, (ScheduleCell | null)[]>;
    for (const d of ALL_DAYS) {
      clsOut[d] = (schedule[cls][d] || []).map((c) => (c ? { ...c } : null));
    }
    out[cls] = clsOut;
  }
  return out;
}

/**
 * Moves or swaps a placed cell in the same class grid with full clash & lock safety.
 */
export function moveOrSwapCell(
  state: AppState,
  className: string,
  from: { day: DayName; p: number },
  to: { day: DayName; p: number },
  adminOverride: boolean
): { nextState?: AppState; error?: string; message?: string } {
  if (from.day === to.day && from.p === to.p) return {};
  const src = state.schedule[className]?.[from.day]?.[from.p];
  const dst = state.schedule[className]?.[to.day]?.[to.p];
  if (!src) return { error: 'No subject in source slot.' };

  if (dst && dst.isPriorityLock && !adminOverride) {
    // Allow swapping if both belong to same faculty
    if (dst.facultyId !== src.facultyId) {
      return { error: 'Target slot is priority-locked. Enable Admin Override to swap.' };
    }
  }

  const nextSchedule = cloneSchedule(state.schedule);
  // Temporarily clear both to check cross-class clashes cleanly
  nextSchedule[className][from.day][from.p] = null;
  nextSchedule[className][to.day][to.p] = null;
  const tempState: AppState = { ...state, schedule: nextSchedule };

  if (isFacultyUnavailable(tempState, src.facultyId, to.day, to.p)) {
    return { error: `Faculty unavailable at ${to.day.slice(0, 3)} P${to.p + 1}.` };
  }
  const srcBusy = isFacultyBusyAt(tempState, src.facultyId, to.day, to.p, className);
  if (srcBusy) {
    return { error: `Clash: ${src.abbrev} faculty teaches ${srcBusy.abbrev} in ${srcBusy.className} at ${to.day.slice(0, 3)} P${to.p + 1}.` };
  }

  if (dst) {
    if (isFacultyUnavailable(tempState, dst.facultyId, from.day, from.p)) {
      return { error: `Swap blocked: ${dst.abbrev} faculty unavailable at ${from.day.slice(0, 3)} P${from.p + 1}.` };
    }
    const dstBusy = isFacultyBusyAt(tempState, dst.facultyId, from.day, from.p, className);
    if (dstBusy) {
      return { error: `Swap blocked: ${dst.abbrev} faculty teaches ${dstBusy.abbrev} in ${dstBusy.className} at ${from.day.slice(0, 3)} P${from.p + 1}.` };
    }
  }

  nextSchedule[className][to.day][to.p] = { ...src };
  if (dst) nextSchedule[className][from.day][from.p] = { ...dst };

  return {
    nextState: { ...state, schedule: nextSchedule },
    message: dst
      ? `Swapped ${src.abbrev} ↔ ${dst.abbrev}`
      : `Moved ${src.abbrev} to ${to.day.slice(0, 3)} P${to.p + 1}`,
  };
}

/**
 * Deterministic PRNG (Mulberry32) so multi-restart solver is fast & reproducible.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Counts how many valid placement candidates a workload item currently has.
 * Used for Minimum Remaining Values (MRV) ordering.
 */
function countValidStarts(
  state: AppState,
  wl: WorkloadItem,
  curBlk: number,
  teachDays: DayName[],
  numP: number,
  breakMatrix: boolean[][],
  cachedClasses: string[],
  excludedWlIds: Set<string>
): number {
  let count = 0;
  for (let di = 0; di < teachDays.length; di++) {
    const d = teachDays[di];
    const row = state.schedule[wl.className]?.[d] || [];
    for (let p = 0; p <= numP - curBlk; p++) {
      if (breakMatrix[curBlk]?.[p]) continue;
      let ok = true;
      for (let k = 0; k < curBlk; k++) {
        if (row[p + k]) {
          ok = false;
          break;
        }
        if (isFacultyUnavailable(state, wl.facultyId, d, p + k)) {
          ok = false;
          break;
        }
        if (isFacultyBusyAt(state, wl.facultyId, d, p + k, wl.className, cachedClasses, excludedWlIds)) {
          ok = false;
          break;
        }
      }
      if (ok) count++;
    }
  }
  return count;
}

function buildBreakMatrix(slots: BellSlot[], numP: number): boolean[][] {
  const mat: boolean[][] = [];
  for (let blk = 1; blk <= 4; blk++) {
    mat[blk] = [];
    for (let p = 0; p <= numP - blk; p++) {
      mat[blk][p] = blk > 1 ? doesBlockCrossBreak(slots, p, blk) : false;
    }
  }
  return mat;
}

function scoreCandidate(
  state: AppState,
  wl: WorkloadItem,
  fac: Faculty | undefined,
  teachDays: DayName[],
  dIdx: number,
  p: number,
  curBlk: number,
  numP: number,
  options: SolverOptions,
  jitter: number,
  cachedClasses: string[],
  excludedWlIds: Set<string>
): number {
  const d = teachDays[dIdx];
  const row = state.schedule[wl.className]?.[d] || [];
  let score = 100 + jitter;

  let sameDayCount = 0;
  for (let i = 0; i < row.length; i++) {
    if (row[i]?.workloadId === wl.id) sameDayCount++;
  }
  if (options.avoidSameDayRepeat) {
    score -= sameDayCount * (curBlk >= 2 ? 45 : 38);
  }

  if (options.avoidBackToBackTheory && curBlk === 1) {
    if (p > 0 && row[p - 1]?.workloadId === wl.id) score -= 22;
    if (p + 1 < numP && row[p + 1]?.workloadId === wl.id) score -= 22;
  }

  if (curBlk >= 2 && options.preferAfternoonLabs) {
    score += p >= Math.floor(numP / 2) ? 32 : -12;
  } else if (curBlk === 1 && options.preferMorningTheory) {
    score += p < Math.ceil(numP / 2) ? 14 : -4;
  }

  if (options.respectFirstHourCap && p === 0 && fac) {
    let firstHrs = 0;
    for (let ti = 0; ti < teachDays.length; ti++) {
      if (isFacultyBusyAt(state, fac.id, teachDays[ti], 0, null, cachedClasses, excludedWlIds)) {
        firstHrs++;
      }
    }
    if (firstHrs >= (fac.maxFirstHours || 2)) score -= 42;
    if (dIdx > 0 && state.schedule[wl.className]?.[teachDays[dIdx - 1]]?.[0]?.workloadId === wl.id) {
      score -= 24;
    }
  }

  if (options.respectMaxConsecutive && fac) {
    let consec = curBlk;
    for (let l = p - 1; l >= 0 && isFacultyBusyAt(state, fac.id, d, l, null, cachedClasses, excludedWlIds); l--) consec++;
    for (let r = p + curBlk; r < numP && isFacultyBusyAt(state, fac.id, d, r, null, cachedClasses, excludedWlIds); r++) consec++;
    if (consec > (fac.maxConsecutive || 2)) score -= 28;
  }

  if (options.balanceDailyLoad) {
    let facDayLoad = 0;
    for (let pi = 0; pi < numP; pi++) {
      if (isFacultyBusyAt(state, wl.facultyId, d, pi, null, cachedClasses, excludedWlIds)) facDayLoad++;
    }
    score -= facDayLoad * 5;
  }

  return score;
}

/**
 * Multi-pass MRV + Local Swap-Repair + Multi-Restart Auto-Builder.
 * Never modifies any cell with `isPriorityLock === true`.
 */
export function runAutoBuilder(
  inputState: AppState,
  options: SolverOptions,
  optionsOverride?: { onlyFacultyId?: string; onlyWorkloadId?: string; lockPlaced?: boolean }
): { nextState: AppState; report: SolverReport } {
  const startMs = Date.now();
  const baseState = ensureScheduleStructure(inputState);
  const teachDays = getTeachDays(baseState);
  const numP = getPeriods(baseState.slots).length;
  const breakMatrix = buildBreakMatrix(baseState.slots, numP);
  const cachedClasses = getClassNames(baseState);
  const excludedWlIds = new Set(baseState.workload.filter((w) => w.excludeClash).map((w) => w.id));
  const facMap = new Map(baseState.faculty.map((f) => [f.id, f]));
  const wlMap = new Map(baseState.workload.map((w) => [w.id, w]));

  const isPartial = Boolean(optionsOverride?.onlyFacultyId || optionsOverride?.onlyWorkloadId);
  const lockNew = Boolean(optionsOverride?.lockPlaced);

  // Count existing locked hours
  let preservedLocks = 0;
  for (const cls of cachedClasses) {
    for (const d of teachDays) {
      for (const c of baseState.schedule[cls][d] || []) {
        if (c?.isPriorityLock) preservedLocks++;
      }
    }
  }

  const attempts = isPartial ? 1 : Math.max(1, Math.min(24, options.maxAttempts || 12));
  let bestSchedule = baseState.schedule;
  let bestUnplaced: UnplacedDiagnostic[] = [];
  let bestPlaced = 0;
  let bestRepaired = 0;
  let bestScore = -Infinity;
  let attemptsRun = 0;

  for (let attempt = 0; attempt < attempts; attempt++) {
    attemptsRun++;
    const rng = mulberry32(1337 + attempt * 7919);
    const schedule = cloneSchedule(baseState.schedule);

    // Clear previous non-locked auto-built cells when running full rebuild
    if (!isPartial) {
      for (const cls of cachedClasses) {
        for (const d of teachDays) {
          for (let p = 0; p < numP; p++) {
            const c = schedule[cls][d][p];
            if (c && !c.isPriorityLock) schedule[cls][d][p] = null;
          }
        }
      }
    }

    const workState: AppState = { ...baseState, schedule };

    // Build remaining placement chunks (labs stay together as blockSize chunks)
    const chunks: { wl: WorkloadItem; size: number; facOrder: number }[] = [];
    for (const w of baseState.workload) {
      if (w.excludeClash || (Number(w.hours) || 0) <= 0) continue;
      if (optionsOverride?.onlyFacultyId && w.facultyId !== optionsOverride.onlyFacultyId) continue;
      if (optionsOverride?.onlyWorkloadId && w.id !== optionsOverride.onlyWorkloadId) continue;

      let rem = Math.max(0, (Number(w.hours) || 0) - countPlacedHoursForWorkload(workState, w.id));
      const blk = Math.max(1, Math.min(4, Number(w.blockSize) || 1));
      const facOrder = getFacultyOrderIndex(baseState.faculty, w.facultyId);
      while (rem > 0) {
        const sz = Math.min(blk, rem);
        chunks.push({ wl: w, size: sz, facOrder });
        rem -= sz;
      }
    }

    let placedCount = 0;
    let repairedCount = 0;
    let softScore = 0;
    const unplacedChunks: { wl: WorkloadItem; size: number }[] = [];

    // Dynamic MRV scheduling: at each step pick the most constrained chunk
    const remaining = [...chunks];
    while (remaining.length > 0) {
      let pickIdx = 0;
      let bestKey = -Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const ch = remaining[i];
        const validStarts = countValidStarts(
          workState,
          ch.wl,
          ch.size,
          teachDays,
          numP,
          breakMatrix,
          cachedClasses,
          excludedWlIds
        );
        const urgency =
          (ch.size >= 2 ? 10000 : 0) +
          (validStarts <= 0 ? 50000 : 1000 - validStarts * 15) +
          (100 - ch.facOrder * 8) +
          (attempt > 0 ? rng() * 6 : 0);
        if (urgency > bestKey) {
          bestKey = urgency;
          pickIdx = i;
        }
      }

      const task = remaining.splice(pickIdx, 1)[0];
      const fac = facMap.get(task.wl.facultyId);
      let bestMove: { d: DayName; p: number; score: number } | null = null;

      for (let dIdx = 0; dIdx < teachDays.length; dIdx++) {
        const d = teachDays[dIdx];
        const row = schedule[task.wl.className]?.[d] || [];
        for (let p = 0; p <= numP - task.size; p++) {
          if (breakMatrix[task.size]?.[p]) continue;
          let valid = true;
          for (let k = 0; k < task.size; k++) {
            if (row[p + k]) {
              valid = false;
              break;
            }
            if (isFacultyUnavailable(workState, task.wl.facultyId, d, p + k)) {
              valid = false;
              break;
            }
            if (
              isFacultyBusyAt(
                workState,
                task.wl.facultyId,
                d,
                p + k,
                task.wl.className,
                cachedClasses,
                excludedWlIds
              )
            ) {
              valid = false;
              break;
            }
          }
          if (!valid) continue;

          const jitter = attempt > 0 ? rng() * 14 : 0;
          const sc = scoreCandidate(
            workState,
            task.wl,
            fac,
            teachDays,
            dIdx,
            p,
            task.size,
            numP,
            options,
            jitter,
            cachedClasses,
            excludedWlIds
          );
          if (!bestMove || sc > bestMove.score) {
            bestMove = { d, p, score: sc };
          }
        }
      }

      if (bestMove) {
        for (let k = 0; k < task.size; k++) {
          schedule[task.wl.className][bestMove.d][bestMove.p + k] = {
            workloadId: task.wl.id,
            facultyId: task.wl.facultyId,
            abbrev: task.wl.abbrev,
            className: task.wl.className,
            isPriorityLock: lockNew,
          };
        }
        placedCount += task.size;
        softScore += bestMove.score;
      } else {
        unplacedChunks.push({ wl: task.wl, size: task.size });
      }
    }

    // 1-step Ejection / Swap Repair Pass for any unplaced chunks
    const stillUnplaced: UnplacedDiagnostic[] = [];
    for (const up of unplacedChunks) {
      let repaired = false;
      if (options.useRepairPass && !isPartial) {
        for (const d of teachDays) {
          if (repaired) break;
          for (let p = 0; p <= numP - up.size; p++) {
            if (repaired || breakMatrix[up.size]?.[p]) continue;

            let facBlocked = false;
            const blockers: { cls: string; d: DayName; p: number; cell: ScheduleCell }[] = [];
            for (let k = 0; k < up.size; k++) {
              if (isFacultyUnavailable(workState, up.wl.facultyId, d, p + k)) {
                facBlocked = true;
                break;
              }
              const occ = schedule[up.wl.className][d][p + k];
              if (occ) {
                if (occ.isPriorityLock) {
                  facBlocked = true;
                  break;
                }
                blockers.push({ cls: up.wl.className, d, p: p + k, cell: occ });
              }
              const busy = isFacultyBusyAt(
                workState,
                up.wl.facultyId,
                d,
                p + k,
                up.wl.className,
                cachedClasses,
                excludedWlIds
              );
              if (busy) {
                const bCell = schedule[busy.className][d][p + k];
                if (!bCell || bCell.isPriorityLock) {
                  facBlocked = true;
                  break;
                }
                blockers.push({ cls: busy.className, d, p: p + k, cell: bCell });
              }
            }

            // Only attempt clean 1-blocker relocation (safe & fast)
            if (facBlocked || blockers.length !== 1) continue;
            const blk = blockers[0];
            const blkWl = wlMap.get(blk.cell.workloadId);
            if (!blkWl || (Number(blkWl.blockSize) || 1) > 1) continue;

            // Remove blocker temporarily and try relocating it anywhere free
            schedule[blk.cls][blk.d][blk.p] = null;
            for (let k = 0; k < up.size; k++) {
              schedule[up.wl.className][d][p + k] = {
                workloadId: up.wl.id,
                facultyId: up.wl.facultyId,
                abbrev: up.wl.abbrev,
                className: up.wl.className,
                isPriorityLock: false,
              };
            }

            let foundReloc: { d: DayName; p: number } | null = null;
            for (const rd of teachDays) {
              if (foundReloc) break;
              for (let rp = 0; rp < numP; rp++) {
                if (schedule[blk.cls][rd][rp]) continue;
                if (isFacultyUnavailable(workState, blkWl.facultyId, rd, rp)) continue;
                if (isFacultyBusyAt(workState, blkWl.facultyId, rd, rp, blk.cls)) continue;
                foundReloc = { d: rd, p: rp };
                break;
              }
            }

            if (foundReloc) {
              schedule[blk.cls][foundReloc.d][foundReloc.p] = { ...blk.cell };
              placedCount += up.size;
              repairedCount += up.size;
              repaired = true;
            } else {
              // Rollback cleanly
              for (let k = 0; k < up.size; k++) {
                schedule[up.wl.className][d][p + k] = null;
              }
              schedule[blk.cls][blk.d][blk.p] = blk.cell;
            }
          }
        }
      }

      if (!repaired) {
        const fac = facMap.get(up.wl.facultyId);
        // Explain why it couldn't fit
        const freeInClass = teachDays.reduce(
          (sum, d) => sum + (schedule[up.wl.className]?.[d] || []).filter((c) => !c).length,
          0
        );
        let reason = 'No clash-free slot left in both class and faculty schedules.';
        if (freeInClass < up.size) {
          reason = `Class ${up.wl.className} only has ${freeInClass} empty period(s) left.`;
        } else if (up.size >= 2) {
          reason = `No contiguous ${up.size}-period block available without crossing a break or clashing.`;
        }
        const existingDiag = stillUnplaced.find((x) => x.workloadId === up.wl.id);
        if (existingDiag) {
          existingDiag.missing += up.size;
        } else {
          stillUnplaced.push({
            workloadId: up.wl.id,
            abbrev: up.wl.abbrev,
            title: up.wl.title,
            className: up.wl.className,
            facultyName: fac?.name || 'Unassigned',
            missing: up.size,
            reason,
          });
        }
      }
    }

    const totalMissing = stillUnplaced.reduce((s, u) => s + u.missing, 0);
    const bestMissing = bestUnplaced.reduce((s, u) => s + u.missing, 0);
    const isBetter =
      attempt === 0 ||
      totalMissing < bestMissing ||
      (totalMissing === bestMissing && softScore > bestScore);

    if (isBetter) {
      bestSchedule = schedule;
      bestUnplaced = stillUnplaced;
      bestPlaced = placedCount;
      bestRepaired = repairedCount;
      bestScore = softScore;
    }

    // Early stop if 0 unplaced after at least 3 tries for a polished soft score
    if (totalMissing === 0 && attempt >= 2) break;
  }

  return {
    nextState: { ...baseState, schedule: bestSchedule },
    report: {
      newlyPlaced: bestPlaced,
      repairedCount: bestRepaired,
      preservedLocks,
      attemptsRun,
      durationMs: Math.max(1, Date.now() - startMs),
      softScore: Math.round(bestScore),
      unplaced: bestUnplaced,
    },
  };
}

/**
 * Full schedule audit: detects clashes, unavailable violations, break splits,
 * overloaded days, 1st-hour caps, consecutive limits, and incomplete hours.
 */
export function auditSchedule(state: AppState): AuditReport {
  const teachDays = getTeachDays(state);
  const numP = getPeriods(state.slots).length;
  const classes = getClassNames(state);
  const wlMap = new Map(state.workload.map((w) => [w.id, w]));
  const facMap = new Map(state.faculty.map((f) => [f.id, f]));

  let totalRequired = 0;
  let totalPlaced = 0;
  let lockedHours = 0;
  let autoHours = 0;
  let clashCount = 0;
  const issues: AuditIssue[] = [];

  for (const w of state.workload) {
    if (!w.excludeClash) {
      totalRequired += Number(w.hours) || 0;
      const placed = countPlacedHoursForWorkload(state, w.id);
      if (placed < (Number(w.hours) || 0)) {
        issues.push({
          severity: 'warning',
          category: 'incomplete',
          message: `${w.abbrev} (${w.className}): ${placed}/${w.hours} hrs placed (${w.hours - placed} missing).`,
          className: w.className,
          facultyId: w.facultyId,
        });
      }
    }
  }

  // Detect faculty double-bookings & unavailable violations
  for (const d of teachDays) {
    for (let p = 0; p < numP; p++) {
      const seenFac = new Map<string, { cls: string; abbrev: string }[]>();
      for (const cls of classes) {
        const cell = state.schedule[cls]?.[d]?.[p];
        if (!cell) continue;
        totalPlaced++;
        if (cell.isPriorityLock) lockedHours++;
        else autoHours++;

        const wl = wlMap.get(cell.workloadId);
        if (wl?.excludeClash) continue;

        if (isFacultyUnavailable(state, cell.facultyId, d, p)) {
          issues.push({
            severity: 'error',
            category: 'unavailable',
            message: `${facMap.get(cell.facultyId)?.name || 'Faculty'} is scheduled during marked unavailable slot (${d.slice(0, 3)} P${p + 1}, ${cell.abbrev}).`,
            facultyId: cell.facultyId,
            className: cls,
            day: d,
            periodIdx: p,
          });
        }

        const list = seenFac.get(cell.facultyId) || [];
        list.push({ cls, abbrev: cell.abbrev });
        seenFac.set(cell.facultyId, list);
      }

      for (const [facId, hits] of seenFac.entries()) {
        if (hits.length > 1) {
          clashCount++;
          const desc = hits.map((h) => `${h.abbrev} (${h.cls})`).join(' & ');
          issues.push({
            severity: 'error',
            category: 'clash',
            message: `Clash on ${d.slice(0, 3)} P${p + 1}: ${facMap.get(facId)?.name || 'Faculty'} double-booked in ${desc}.`,
            facultyId: facId,
            day: d,
            periodIdx: p,
          });
        }
      }
    }
  }

  const facultyStats = getSortedFaculty(state.faculty).map((f) => {
    const hrs = countFacultyHours(state, f.id);
    const firstHours = teachDays.filter((d) => isFacultyBusyAt(state, f.id, d, 0, null)).length;
    const dailyCounts = {} as Record<DayName, number>;
    let maxConsecSeen = 0;

    for (const d of teachDays) {
      let cnt = 0;
      let run = 0;
      for (let p = 0; p < numP; p++) {
        if (isFacultyBusyAt(state, f.id, d, p, null)) {
          cnt++;
          run++;
          if (run > maxConsecSeen) maxConsecSeen = run;
        } else {
          run = 0;
        }
      }
      dailyCounts[d] = cnt;
    }

    if (firstHours > f.maxFirstHours) {
      issues.push({
        severity: 'warning',
        category: 'first-hour',
        message: `${shortFacName(f.name)} has ${firstHours} first-hour classes (cap: ${f.maxFirstHours}).`,
        facultyId: f.id,
      });
    }
    if (maxConsecSeen > f.maxConsecutive) {
      issues.push({
        severity: 'warning',
        category: 'consecutive',
        message: `${shortFacName(f.name)} reaches ${maxConsecSeen} consecutive periods (cap: ${f.maxConsecutive}).`,
        facultyId: f.id,
      });
    }

    return {
      faculty: f,
      target: hrs.target,
      placed: hrs.placed,
      firstHours,
      maxConsecSeen,
      dailyCounts,
    };
  });

  return {
    totalRequired,
    totalPlaced,
    lockedHours,
    autoHours,
    clashCount,
    issues,
    facultyStats,
  };
}
