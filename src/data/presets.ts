import type { AppState, BellSlot, DayName, SolverOptions } from '../types';

export const STORAGE_KEY = 'schedulrank_v5_workspace';

export const ALL_DAYS: DayName[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const COURSE_TYPE_FOOTNOTE =
  '*Course Type: T – Theory; L – Laboratory; TWL – Theory with Laboratory Component; TWP – Theory with Project Component; LWP – Laboratory with Project Component; PW – Project Work, HM – Honor/Minor, PT – Placement Training; TS/TT – Technical Seminar/Technical Training; LH – Library, MH – Mentor Hour, S - Sports.';

export const TIER_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Tier 1: HOD / Prof',
  2: 'Tier 2: Assoc. Prof',
  3: 'Tier 3: Senior AP',
  4: 'Tier 4: Asst. Prof',
  5: 'Tier 5: External / Visiting',
};

export const FACULTY_PALETTE = [
  '#3730a3', // indigo-800
  '#047857', // emerald-700
  '#be123c', // rose-700
  '#b45309', // amber-700
  '#0369a1', // sky-700
  '#6d28d9', // violet-700
  '#c2410c', // orange-700
  '#0f766e', // teal-700
  '#4d7c0f', // lime-700
  '#334155', // slate-700
];

export const SUBJECT_PALETTE = [
  '#3730a3', '#0369a1', '#047857', '#b45309', '#be123c', '#6d28d9', '#0e7490',
  '#c2410c', '#15803d', '#1d4ed8', '#7e22ce', '#be185d', '#0f766e', '#a16207',
  '#b91c1c', '#4338ca', '#0284c7', '#166534', '#92400e', '#9f1239', '#5b21b6',
];

export const SHAPE_VARIANTS = [
  { idx: 0, name: 'Circle', sym: '●' },
  { idx: 1, name: 'Triangle', sym: '▲' },
  { idx: 2, name: 'Square', sym: '■' },
  { idx: 3, name: 'Diamond', sym: '◆' },
  { idx: 4, name: 'Star', sym: '★' },
  { idx: 5, name: 'Hexagon', sym: '⬢' },
  { idx: 6, name: 'Plus', sym: '✚' },
  { idx: 7, name: 'Ring', sym: '◎' },
];

export const COURSE_TYPES = ['T', 'L', 'TWL', 'TWP', 'LWP', 'LH', 'PW', 'MNC', 'PT', 'MH', 'S'];

export const DEFAULT_SOLVER_OPTIONS: SolverOptions = {
  preferAfternoonLabs: true,
  preferMorningTheory: false,
  avoidSameDayRepeat: true,
  avoidBackToBackTheory: true,
  respectFirstHourCap: true,
  respectMaxConsecutive: true,
  balanceDailyLoad: true,
  useRepairPass: true,
  maxAttempts: 12,
};

export function getBellPreset(name: '7p' | '6p' | '8p' | 'blank'): BellSlot[] {
  if (name === '6p') {
    return [
      { id: 's1', type: 'period', label: 'P1', start: '09:00', end: '09:50' },
      { id: 's2', type: 'period', label: 'P2', start: '09:50', end: '10:40' },
      { id: 'sb1', type: 'break', label: 'TEA BREAK', start: '10:40', end: '11:00' },
      { id: 's3', type: 'period', label: 'P3', start: '11:00', end: '11:50' },
      { id: 's4', type: 'period', label: 'P4', start: '11:50', end: '12:40' },
      { id: 'sb2', type: 'break', label: 'LUNCH BREAK', start: '12:40', end: '13:30' },
      { id: 's5', type: 'period', label: 'P5', start: '13:30', end: '14:20' },
      { id: 's6', type: 'period', label: 'P6', start: '14:20', end: '15:10' },
    ];
  }
  if (name === '8p') {
    return [
      { id: 's1', type: 'period', label: 'P1', start: '08:45', end: '09:35' },
      { id: 's2', type: 'period', label: 'P2', start: '09:35', end: '10:25' },
      { id: 'sb1', type: 'break', label: 'SHORT BREAK', start: '10:25', end: '10:40' },
      { id: 's3', type: 'period', label: 'P3', start: '10:40', end: '11:30' },
      { id: 's4', type: 'period', label: 'P4', start: '11:30', end: '12:20' },
      { id: 'sb2', type: 'break', label: 'LUNCH BREAK', start: '12:20', end: '13:10' },
      { id: 's5', type: 'period', label: 'P5', start: '13:10', end: '14:00' },
      { id: 's6', type: 'period', label: 'P6', start: '14:00', end: '14:50' },
      { id: 'sb3', type: 'break', label: 'TEA BREAK', start: '14:50', end: '15:05' },
      { id: 's7', type: 'period', label: 'P7', start: '15:05', end: '15:55' },
      { id: 's8', type: 'period', label: 'P8', start: '15:55', end: '16:45' },
    ];
  }
  if (name === 'blank') {
    return [
      { id: 's1', type: 'period', label: 'P1', start: '09:00', end: '10:00' },
      { id: 's2', type: 'period', label: 'P2', start: '10:00', end: '11:00' },
    ];
  }
  return [
    { id: 'sm', type: 'mentor', label: 'Mentor Mentee', start: '09:00', end: '09:10' },
    { id: 's1', type: 'period', label: 'P1', start: '09:10', end: '09:55' },
    { id: 's2', type: 'period', label: 'P2', start: '09:55', end: '10:40' },
    { id: 'sb1', type: 'break', label: 'MORNING BREAK', start: '10:40', end: '11:00' },
    { id: 's3', type: 'period', label: 'P3', start: '11:00', end: '11:45' },
    { id: 's4', type: 'period', label: 'P4', start: '11:45', end: '12:30' },
    { id: 'sb2', type: 'break', label: 'LUNCH BREAK', start: '12:30', end: '13:30' },
    { id: 's5', type: 'period', label: 'P5', start: '13:30', end: '14:15' },
    { id: 'sb3', type: 'break', label: 'POWER NAP', start: '14:15', end: '14:30' },
    { id: 's6', type: 'period', label: 'P6', start: '14:30', end: '15:15' },
    { id: 's7', type: 'period', label: 'P7', start: '15:15', end: '16:00' },
  ];
}

export function createBlankState(): AppState {
  return {
    meta: {
      institution: 'YOUR INSTITUTION NAME',
      department: 'DEPARTMENT NAME',
      academicYear: '2026 – 2027',
      wef: '',
      defaultHall: '',
    },
    classMeta: {},
    workingDays: {
      Monday: true,
      Tuesday: true,
      Wednesday: true,
      Thursday: true,
      Friday: true,
      Saturday: true,
    },
    saturdayMode: 'reserved',
    saturdayLabels: { first: 'Placement', rest: 'Activities' },
    slots: getBellPreset('7p'),
    faculty: [],
    workload: [],
    schedule: {},
    unavailable: {},
  };
}

export function createSampleCivilState(): AppState {
  const faculty: AppState['faculty'] = [
    {
      id: 'fac_bharatvaj',
      name: 'Mr. B. K. Bharatvaj Bhalaji',
      designation: 'Assistant Professor',
      color: '#3730a3',
      tier: 1,
      rank: 1,
      maxFirstHours: 2,
      maxConsecutive: 2,
      done: false,
    },
    {
      id: 'fac_prabhu',
      name: 'Mr. R. Prabhu',
      designation: 'Assistant Professor',
      color: '#047857',
      tier: 2,
      rank: 2,
      maxFirstHours: 2,
      maxConsecutive: 2,
      done: false,
    },
    {
      id: 'fac_mohan',
      name: 'Mr. C. Mohanasundaram',
      designation: 'Assistant Professor',
      color: '#be123c',
      tier: 3,
      rank: 3,
      maxFirstHours: 2,
      maxConsecutive: 2,
      done: false,
    },
    {
      id: 'fac_cse',
      name: 'CSE Dept.',
      designation: 'External Dept.',
      color: '#b45309',
      tier: 5,
      rank: 4,
      maxFirstHours: 2,
      maxConsecutive: 2,
      done: false,
    },
    {
      id: 'fac_sh',
      name: 'S&H Dept.',
      designation: 'External Dept.',
      color: '#0369a1',
      tier: 5,
      rank: 5,
      maxFirstHours: 2,
      maxConsecutive: 2,
      done: false,
    },
  ];

  const workload: AppState['workload'] = [
    // Mr. B. K. Bharatvaj Bhalaji (22 hrs)
    { id: 'w_som2', className: 'II / IV A', facultyId: 'fac_bharatvaj', code: 'CE25401', title: 'Strength of Materials II', abbrev: 'SOM-II', type: 'T', credit: 3, hours: 5, blockSize: 1, excludeClash: false, shapeIdx: 0, color: '#3730a3' },
    { id: 'w_sm', className: 'II / IV A', facultyId: 'fac_bharatvaj', code: 'CE25402', title: 'Soil Mechanics', abbrev: 'SM', type: 'T', credit: 3, hours: 4, blockSize: 1, excludeClash: false, shapeIdx: 1, color: '#0369a1' },
    { id: 'w_fmm', className: 'II / IV A', facultyId: 'fac_bharatvaj', code: 'CE25C07', title: 'Fluid Mechanics & Machinery Lab', abbrev: 'FMM Lab', type: 'L', credit: 2, hours: 2, blockSize: 2, excludeClash: false, shapeIdx: 2, color: '#6d28d9' },
    { id: 'w_sdc2', className: 'II / IV A', facultyId: 'fac_bharatvaj', code: 'CE25S02', title: 'Skill Development Course II', abbrev: 'SDC-II', type: 'TWL', credit: 2, hours: 2, blockSize: 2, excludeClash: false, shapeIdx: 3, color: '#be185d' },
    { id: 'w_eg', className: 'III / VI A', facultyId: 'fac_bharatvaj', code: 'AG3601', title: 'Engineering Geology', abbrev: 'EG', type: 'T', credit: 3, hours: 4, blockSize: 1, excludeClash: false, shapeIdx: 4, color: '#1d4ed8' },
    { id: 'w_anpce', className: 'III / VI A', facultyId: 'fac_bharatvaj', code: 'CCE331', title: 'Air & Noise Pollution Control Engg.', abbrev: 'ANPCE', type: 'T', credit: 3, hours: 4, blockSize: 1, excludeClash: false, shapeIdx: 5, color: '#0e7490' },
    { id: 'w_lh3', className: 'III / VI A', facultyId: 'fac_bharatvaj', code: '—', title: 'Library Hour', abbrev: 'LH', type: 'LH', credit: 0, hours: 1, blockSize: 1, excludeClash: false, shapeIdx: 6, color: '#334155' },

    // Mr. R. Prabhu (20 hrs)
    { id: 'w_drcc', className: 'II / IV A', facultyId: 'fac_prabhu', code: 'CE25404', title: 'Design of RCC Elements', abbrev: 'DRCC', type: 'T', credit: 3, hours: 5, blockSize: 1, excludeClash: false, shapeIdx: 0, color: '#047857' },
    { id: 'w_ct', className: 'II / IV A', facultyId: 'fac_prabhu', code: 'CE25C06', title: 'Concrete Technology', abbrev: 'CT', type: 'TWL', credit: 4, hours: 3, blockSize: 1, excludeClash: false, shapeIdx: 1, color: '#15803d' },
    { id: 'w_ctlab', className: 'II / IV A', facultyId: 'fac_prabhu', code: 'CE25C06L', title: 'Concrete Technology Lab', abbrev: 'CT (Lab)', type: 'L', credit: 0, hours: 2, blockSize: 2, excludeClash: false, shapeIdx: 2, color: '#0f766e' },
    { id: 'w_dsse', className: 'III / VI A', facultyId: 'fac_prabhu', code: 'CE3601', title: 'Design of Steel Structural Elements', abbrev: 'DSSE', type: 'T', credit: 3, hours: 5, blockSize: 1, excludeClash: false, shapeIdx: 3, color: '#166534' },
    { id: 'w_ders', className: 'III / VI A', facultyId: 'fac_prabhu', code: 'CE3006', title: 'Dynamics & Earthquake Resistant Struct.', abbrev: 'DERS', type: 'T', credit: 3, hours: 5, blockSize: 1, excludeClash: false, shapeIdx: 4, color: '#4d7c0f' },

    // Mr. C. Mohanasundaram (21 hrs)
    { id: 'w_wse', className: 'II / IV A', facultyId: 'fac_mohan', code: 'CE25C05', title: 'Water Supply Engineering', abbrev: 'WSE', type: 'T', credit: 3, hours: 4, blockSize: 1, excludeClash: false, shapeIdx: 0, color: '#be123c' },
    { id: 'w_he', className: 'II / IV A', facultyId: 'fac_mohan', code: 'CE25405', title: 'Highway Engineering', abbrev: 'HE', type: 'TWL', credit: 4, hours: 3, blockSize: 1, excludeClash: false, shapeIdx: 1, color: '#c2410c' },
    { id: 'w_helab', className: 'II / IV A', facultyId: 'fac_mohan', code: 'CE25405L', title: 'Highway Engineering Lab', abbrev: 'HE (Lab)', type: 'L', credit: 0, hours: 2, blockSize: 2, excludeClash: false, shapeIdx: 2, color: '#b91c1c' },
    { id: 'w_lh2', className: 'II / IV A', facultyId: 'fac_mohan', code: '—', title: 'Library Hour', abbrev: 'LH', type: 'LH', credit: 0, hours: 1, blockSize: 1, excludeClash: false, shapeIdx: 3, color: '#9f1239' },
    { id: 'w_sa2', className: 'III / VI A', facultyId: 'fac_mohan', code: 'CE3602', title: 'Structural Analysis II', abbrev: 'SA-II', type: 'T', credit: 3, hours: 5, blockSize: 1, excludeClash: false, shapeIdx: 4, color: '#7e22ce' },
    { id: 'w_pcs', className: 'III / VI A', facultyId: 'fac_mohan', code: 'CE3004', title: 'Prestressed Concrete Structures', abbrev: 'PCS', type: 'T', credit: 3, hours: 4, blockSize: 1, excludeClash: false, shapeIdx: 5, color: '#a21caf' },
    { id: 'w_bdd', className: 'III / VI A', facultyId: 'fac_mohan', code: 'CE3611', title: 'Building Drawing & Detailing Lab', abbrev: 'BDD Lab', type: 'L', credit: 2, hours: 2, blockSize: 2, excludeClash: false, shapeIdx: 6, color: '#92400e' },

    // External Departments
    { id: 'w_aiml', className: 'III / VI A', facultyId: 'fac_cse', code: 'OCS351', title: 'AI & Machine Learning', abbrev: 'AIML', type: 'TWL', credit: 3, hours: 3, blockSize: 1, excludeClash: false, shapeIdx: 0, color: '#b45309' },
    { id: 'w_aimllab', className: 'III / VI A', facultyId: 'fac_cse', code: 'OCS351L', title: 'AI & Machine Learning Lab', abbrev: 'AIML (Lab)', type: 'L', credit: 0, hours: 2, blockSize: 2, excludeClash: false, shapeIdx: 1, color: '#a16207' },
    { id: 'w_ecs', className: 'II / IV A', facultyId: 'fac_sh', code: 'EN25C04', title: 'English Comm. Skills Lab II', abbrev: 'ECS Lab', type: 'L', credit: 1, hours: 2, blockSize: 2, excludeClash: false, shapeIdx: 0, color: '#0369a1' },
  ];

  const initGrid = (): Record<DayName, (null)[]> => ({
    Monday: Array(7).fill(null),
    Tuesday: Array(7).fill(null),
    Wednesday: Array(7).fill(null),
    Thursday: Array(7).fill(null),
    Friday: Array(7).fill(null),
    Saturday: Array(7).fill(null),
  });

  const base: AppState = {
    meta: {
      institution: 'SASURIE COLLEGE OF ENGINEERING',
      department: 'CIVIL ENGINEERING',
      academicYear: '2026 – 2027 (EVEN)',
      wef: '28/12/2026',
      defaultHall: '219',
    },
    classMeta: {
      'II / IV A': { yearSem: 'II / IV', section: 'A', hallNo: '219', wef: '28/12/2026', chiefMentor: 'Mr. R. PRABHU / Asst. Prof.' },
      'III / VI A': { yearSem: 'III / VI', section: 'A', hallNo: '219', wef: '03/01/2027', chiefMentor: 'Mr. B. K. BHARATVAJ BHALAJI / Asst. Prof.' },
    },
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
    slots: getBellPreset('7p'),
    faculty,
    workload,
    schedule: {
      'II / IV A': initGrid(),
      'III / VI A': initGrid(),
    },
    unavailable: {},
  };

  const seed = (cls: string, day: DayName, p: number, wlId: string) => {
    const w = workload.find((x) => x.id === wlId);
    if (!w) return;
    base.schedule[cls][day][p] = {
      workloadId: w.id,
      facultyId: w.facultyId,
      abbrev: w.abbrev,
      className: cls,
      isPriorityLock: true,
    };
  };

  seed('II / IV A', 'Monday', 5, 'w_som2');
  seed('II / IV A', 'Tuesday', 0, 'w_som2');
  seed('II / IV A', 'Wednesday', 5, 'w_fmm');
  seed('II / IV A', 'Wednesday', 6, 'w_fmm');
  seed('II / IV A', 'Tuesday', 3, 'w_sm');
  seed('III / VI A', 'Monday', 1, 'w_eg');
  seed('III / VI A', 'Monday', 4, 'w_anpce');

  return base;
}
