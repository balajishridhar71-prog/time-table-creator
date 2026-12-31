import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleCivilState, DEFAULT_SOLVER_OPTIONS } from '../data/presets';
import {
  auditSchedule,
  checkPlacementError,
  computeSequenceMap,
  countPlacedHoursForWorkload,
  doesBlockCrossBreak,
  formatTime12,
  getPeriods,
  getSortedFaculty,
  moveOrSwapCell,
  parseTimeTo24,
  runAutoBuilder,
} from './scheduler';
import { autoMapColumns, detectHeaderRow, parseCsvRfc4180 } from './parsers';

test('time parsing and 12h formatting', () => {
  assert.equal(formatTime12('09:10'), '09:10 AM');
  assert.equal(formatTime12('13:30'), '01:30 PM');
  assert.equal(formatTime12('12:00'), '12:00 PM');
  assert.equal(parseTimeTo24('1:45 PM'), '13:45');
  assert.equal(parseTimeTo24('09:05 AM'), '09:05');
  assert.equal(parseTimeTo24('2:15'), '14:15');
});

test('doesBlockCrossBreak prevents labs splitting across morning/lunch/nap breaks', () => {
  const s = createSampleCivilState();
  // In 7p preset: P1(0), P2(1) | BREAK | P3(2), P4(3) | LUNCH | P5(4) | NAP | P6(5), P7(6)
  assert.equal(doesBlockCrossBreak(s.slots, 0, 2), false); // P1-P2
  assert.equal(doesBlockCrossBreak(s.slots, 1, 2), true);  // P2-P3 crosses morning break
  assert.equal(doesBlockCrossBreak(s.slots, 2, 2), false); // P3-P4
  assert.equal(doesBlockCrossBreak(s.slots, 3, 2), true);  // P4-P5 crosses lunch
  assert.equal(doesBlockCrossBreak(s.slots, 4, 2), true);  // P5-P6 crosses power nap
  assert.equal(doesBlockCrossBreak(s.slots, 5, 2), false); // P6-P7
});

test('computeSequenceMap numbers repeated subjects chronologically', () => {
  const s = createSampleCivilState();
  const seq = computeSequenceMap(s);
  assert.deepEqual(seq.map.get('II / IV A|Monday|5'), { seq: 1, total: 5 });
  assert.deepEqual(seq.map.get('II / IV A|Tuesday|0'), { seq: 2, total: 5 });
  assert.deepEqual(seq.map.get('II / IV A|Wednesday|5'), { seq: 1, total: 2 });
  assert.deepEqual(seq.map.get('II / IV A|Wednesday|6'), { seq: 2, total: 2 });
});

test('checkPlacementError detects cross-class faculty clash and break crossing', () => {
  const s = createSampleCivilState();
  const som2 = s.workload.find((w) => w.id === 'w_som2')!;
  // Faculty Mr. Bharatvaj teaches EG in III / VI A on Monday P2 (index 1)
  const clashErr = checkPlacementError(s, som2, 'Monday', 1, 1);
  assert.ok(clashErr && clashErr.includes('Clash'));

  const fmm = s.workload.find((w) => w.id === 'w_fmm')!;
  const breakErr = checkPlacementError(s, fmm, 'Tuesday', 1, 2);
  assert.ok(breakErr && breakErr.includes('break'));
});

test('moveOrSwapCell moves safely and prevents cross-class clashes', () => {
  const s = createSampleCivilState();
  // Move SOM-II from Mon P6 (index 5) to Mon P1 (index 0) -> should succeed
  const okMove = moveOrSwapCell(
    s,
    'II / IV A',
    { day: 'Monday', p: 5 },
    { day: 'Monday', p: 0 },
    false
  );
  assert.ok(okMove.nextState);
  assert.equal(okMove.nextState!.schedule['II / IV A'].Monday[5], null);
  assert.equal(okMove.nextState!.schedule['II / IV A'].Monday[0]?.abbrev, 'SOM-II');

  // Move SOM-II from Mon P6 (index 5) to Mon P2 (index 1) -> blocked by EG in III / VI A
  const badMove = moveOrSwapCell(
    s,
    'II / IV A',
    { day: 'Monday', p: 5 },
    { day: 'Monday', p: 1 },
    false
  );
  assert.ok(badMove.error && badMove.error.includes('Clash'));
});

test('Auto-Builder preserves all priority locks, places all Sample Civil hours with 0 clashes', () => {
  const s = createSampleCivilState();
  const beforeAudit = auditSchedule(s);
  assert.equal(beforeAudit.lockedHours, 7);

  const { nextState, report } = runAutoBuilder(s, DEFAULT_SOLVER_OPTIONS);
  assert.equal(report.preservedLocks, 7);
  assert.equal(report.unplaced.length, 0, `Expected 0 unplaced, got: ${JSON.stringify(report.unplaced)}`);

  // Verify every original priority lock is still intact
  assert.equal(nextState.schedule['II / IV A'].Monday[5]?.workloadId, 'w_som2');
  assert.equal(nextState.schedule['II / IV A'].Monday[5]?.isPriorityLock, true);
  assert.equal(nextState.schedule['II / IV A'].Wednesday[5]?.workloadId, 'w_fmm');
  assert.equal(nextState.schedule['II / IV A'].Wednesday[6]?.workloadId, 'w_fmm');

  const afterAudit = auditSchedule(nextState);
  assert.equal(afterAudit.clashCount, 0);
  assert.equal(afterAudit.totalPlaced, afterAudit.totalRequired);
  assert.equal(getPeriods(nextState.slots).length, 7);

  for (const wl of nextState.workload) {
    assert.equal(countPlacedHoursForWorkload(nextState, wl.id), wl.hours);
  }
});

test('getSortedFaculty orders by tier then rank', () => {
  const s = createSampleCivilState();
  const sorted = getSortedFaculty(s.faculty);
  assert.equal(sorted[0].id, 'fac_bharatvaj');
  assert.equal(sorted[sorted.length - 1].tier, 5);
});

test('CSV parser, header detector, and column auto-mapper work accurately', () => {
  const csv = [
    'Department of Civil Engineering',
    'Faculty Name,Class,Code,Course Title,Abbrev,Type,Credit,Hours',
    'Dr. A. Kumar,"II / IV A",CE101,Structural Mechanics,SM,T,3,5',
  ].join('\n');
  const rows = parseCsvRfc4180(csv);
  const hdrIdx = detectHeaderRow(rows);
  assert.equal(hdrIdx, 1);
  const map = autoMapColumns(rows[hdrIdx], rows.slice(hdrIdx + 1));
  assert.equal(map.faculty, 0);
  assert.equal(map.className, 1);
  assert.equal(map.code, 2);
  assert.equal(map.title, 3);
  assert.equal(map.abbrev, 4);
  assert.equal(map.type, 5);
  assert.equal(map.credit, 6);
  assert.equal(map.hours, 7);
});
