import * as XLSX from 'xlsx';
import { COURSE_TYPE_FOOTNOTE } from '../data/presets';
import type { AppState, Faculty } from '../types';
import {
  auditSchedule,
  countFacultyHours,
  countPlacedHoursForWorkload,
  formatTime12,
  getActiveDays,
  getClassMeta,
  getClassNames,
  getPeriods,
  getSortedFaculty,
  isFacultyBusyAt,
  shortClassTag,
} from './scheduler';

function escHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadWordDocument(filename: string, innerBodyHtml: string): void {
  const css =
    '@page Section1{size:29.7cm 21.0cm;mso-page-orientation:landscape;margin:10mm 10mm 10mm 10mm;}' +
    'div.Section1{page:Section1;}' +
    "body{font-family:'Times New Roman',Calibri,Arial,sans-serif;color:#000;font-size:10pt;}" +
    '.print-header{text-align:center;margin-bottom:6px;}' +
    'h2{font-size:13.5pt;margin:0;font-weight:bold;text-transform:uppercase;}' +
    'p{font-size:10pt;font-weight:bold;margin:2px 0 6px;}' +
    'table{width:100%;border-collapse:collapse;margin-bottom:7px;font-size:9.2pt;color:#000;}' +
    'th,td{border:1px solid #000;padding:3px 5px;text-align:center;vertical-align:middle;}' +
    'table.meta-tbl td{text-align:left;padding:3px 6px;font-size:9.5pt;}' +
    'table.meta-tbl td.meta-k{font-weight:bold;width:19%;}' +
    'table.meta-tbl td.meta-c{text-align:center;font-weight:bold;width:2%;}' +
    'table.meta-tbl td.meta-v{width:29%;}' +
    'td.left{text-align:left;}' +
    '.official-vbreak{mso-rotate:90;layout-flow:vertical-ideographic;writing-mode:vertical-rl;font-size:8pt;font-weight:bold;text-align:center;}' +
    '.official-footnote{font-size:8.2pt;margin-top:3px;text-align:left;line-height:1.3;}' +
    '.sigs{margin-top:26px;font-weight:bold;font-size:10pt;width:100%;display:flex;justify-content:space-between;}';

  const docStr =
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
    `<head><meta charset="utf-8"><style>${css}</style></head>` +
    `<body><div class="Section1">${innerBodyHtml}</div></body></html>`;

  downloadBlob(new Blob(['\ufeff', docStr], { type: 'application/msword' }), filename);
}

function buildOfficialTimingGridString(
  state: AppState,
  renderCell: (day: ReturnType<typeof getActiveDays>[number], pIdx: number) => string
): string {
  const activeDays = getActiveDays(state);
  const hasMentor = state.slots.some((s) => s.type === 'mentor');
  const nonMentorSlots = state.slots.filter((s) => s.type !== 'mentor');
  const mentorSlot = state.slots.find((s) => s.type === 'mentor');
  const totalBreakSpan = 3 + activeDays.length;

  const r1 = `<tr><th rowspan="2" style="width:82px;">Timing / Day</th>${
    hasMentor ? '<th style="width:46px;"></th>' : ''
  }<th colspan="${nonMentorSlots.length}">Period</th></tr>`;

  let pNum = 0;
  const r2Cells = nonMentorSlots
    .map((s) => {
      if (s.type === 'break') {
        const timeStr = `${formatTime12(s.start)} – ${formatTime12(s.end)}`;
        return `<th rowspan="${totalBreakSpan}" style="width:30px;background:#f8fafc;"><div class="official-vbreak">${escHtml(
          s.label
        )}<br>${escHtml(timeStr)}</div></th>`;
      }
      pNum++;
      return `<th>${pNum}</th>`;
    })
    .join('');
  const r2 = `<tr>${hasMentor ? '<th></th>' : ''}${r2Cells}</tr>`;

  const r3Cells = nonMentorSlots
    .filter((s) => s.type === 'period')
    .map((s) => `<th style="font-size:9pt;font-weight:600;">${escHtml(formatTime12(s.start))}</th>`)
    .join('');
  const r3 = `<tr><th style="font-size:9.5pt;">Start Time</th>${
    hasMentor && mentorSlot ? `<th>${escHtml(formatTime12(mentorSlot.start))}</th>` : ''
  }${r3Cells}</tr>`;

  const r4Cells = nonMentorSlots
    .filter((s) => s.type === 'period')
    .map((s) => `<th style="font-size:9pt;font-weight:600;">${escHtml(formatTime12(s.end))}</th>`)
    .join('');
  const r4 = `<tr><th style="font-size:9.5pt;">End Time</th>${
    hasMentor && mentorSlot ? `<th>${escHtml(formatTime12(mentorSlot.end))}</th>` : ''
  }${r4Cells}</tr>`;

  const bodyRows = activeDays
    .map((d, dIdx) => {
      let tds = `<td style="font-weight:700;text-align:left;padding-left:6px;">${d}</td>`;
      if (hasMentor && mentorSlot && dIdx === 0) {
        const mLbl = /meeting/i.test(mentorSlot.label)
          ? mentorSlot.label
          : `${mentorSlot.label || 'Mentor Mentee'} Meeting`;
        tds += `<td rowspan="${activeDays.length}"><div class="official-vbreak">${escHtml(mLbl)}</div></td>`;
      }
      let pIdx = 0;
      nonMentorSlots.forEach((s) => {
        if (s.type === 'break') return;
        tds += renderCell(d, pIdx++);
      });
      return `<tr>${tds}</tr>`;
    })
    .join('');

  return `<table><thead>${r1}${r2}${r3}${r4}</thead><tbody>${bodyRows}</tbody></table>`;
}

export function exportClassWordDocs(
  state: AppState,
  classList: string[],
  padCourseRows13: boolean
): void {
  const html = classList
    .map((cls) => {
      const cm = getClassMeta(state, cls);
      const courses = state.workload.filter((w) => w.className === cls);
      const grid = buildOfficialTimingGridString(state, (d, p) => {
        if (d === 'Saturday' && state.saturdayMode === 'reserved') {
          return `<td style="font-weight:600;">${escHtml(
            p < 2 ? state.saturdayLabels.first : state.saturdayLabels.rest
          )}</td>`;
        }
        const c = state.schedule[cls]?.[d]?.[p];
        return c ? `<td style="font-weight:700;">${escHtml(c.abbrev)}</td>` : '<td></td>';
      });
      let totalHrs = 0;
      const rows = courses.map((w, i) => {
        const hrsVal = w.hours || countPlacedHoursForWorkload(state, w.id);
        totalHrs += hrsVal;
        const fac = state.faculty.find((f) => f.id === w.facultyId);
        return `<tr><td>${i + 1}</td><td>${escHtml(w.type)}</td><td>${escHtml(w.code || '—')}</td><td class="left">${escHtml(
          w.title
        )}</td><td><strong>${escHtml(w.abbrev)}</strong></td><td class="left">${escHtml(
          fac?.name || '—'
        )}</td><td>${w.credit || '—'}</td><td>${hrsVal}</td></tr>`;
      });
      if (padCourseRows13) {
        for (let n = courses.length + 1; n <= 13; n++) {
          rows.push(`<tr><td>${n}</td><td></td><td></td><td class="left"></td><td></td><td class="left"></td><td></td><td></td></tr>`);
        }
      }

      return `
        <div class="print-header"><h2>${escHtml(state.meta.institution)}</h2><p>DEPARTMENT OF ${escHtml(
        state.meta.department
      )} — CLASS TIME TABLE</p></div>
        <table class="meta-tbl">
          <tr><td class="meta-k">Department</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
            state.meta.department
          )}</td><td class="meta-k">Academic Year</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
        state.meta.academicYear
      )}</td></tr>
          <tr><td class="meta-k">Year/Semester</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
            cm.yearSem
          )}</td><td class="meta-k">Section</td><td class="meta-c">:</td><td class="meta-v">${escHtml(cm.section)}</td></tr>
          <tr><td class="meta-k">Hall No.</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
            cm.hallNo
          )}</td><td class="meta-k">W. e .f</td><td class="meta-c">:</td><td class="meta-v">${escHtml(cm.wef)}</td></tr>
          <tr><td class="meta-k">Chief Mentor&amp; Designation</td><td class="meta-c">:</td><td colspan="4">${escHtml(
            cm.chiefMentor
          )}</td></tr>
        </table>
        ${grid}
        <table><thead><tr><th>S.No</th><th>Type*</th><th>Code</th><th>Course Title</th><th>Abbrev</th><th>Faculty Name</th><th>Credit</th><th>Hours</th></tr></thead>
        <tbody>${rows.join('')}<tr style="font-weight:700;"><td colspan="7" style="text-align:right;padding-right:8px;">TOTAL HOURS</td><td>${totalHrs}</td></tr></tbody></table>
        <div class="official-footnote">${COURSE_TYPE_FOOTNOTE}</div>
        <div class="sigs"><span>Time Table Coordinator</span><span>HOD</span><span>Principal</span></div>`;
    })
    .join('<br style="page-break-before:always;" />');

  const fname =
    classList.length === 1
      ? `CLASS_TIME_TABLE_${classList[0].replace(/[^A-Za-z0-9]+/g, '_')}.doc`
      : 'CLASS_TIME_TABLE_ALL.doc';
  downloadWordDocument(fname, html);
}

export function exportFacultyWordDocs(state: AppState, facultyList: Faculty[]): void {
  const html = facultyList
    .map((fac) => {
      const facCourses = state.workload.filter((w) => w.facultyId === fac.id);
      const hrs = countFacultyHours(state, fac.id);
      const classesHandled = Array.from(new Set(facCourses.map((w) => w.className))).join(', ') || '—';
      const grid = buildOfficialTimingGridString(state, (d, p) => {
        const hit = isFacultyBusyAt(state, fac.id, d, p, null);
        if (!hit) return '<td></td>';
        return `<td style="font-weight:700;">${escHtml(hit.abbrev)}<br><span style="font-size:8.5pt;font-weight:500;">(${escHtml(
          shortClassTag(hit.className)
        )})</span></td>`;
      });
      let totalHrs = 0;
      const rows = facCourses
        .map((w, i) => {
          const placed = w.excludeClash ? 0 : countPlacedHoursForWorkload(state, w.id);
          if (!w.excludeClash) totalHrs += placed;
          return `<tr><td>${i + 1}</td><td>${escHtml(w.type)}</td><td>${escHtml(w.className)}</td><td>${escHtml(
            w.code || '—'
          )}</td><td class="left">${escHtml(w.title)}</td><td><strong>${escHtml(
            w.abbrev
          )}</strong></td><td>${w.credit || '—'}</td><td>${w.excludeClash ? '—' : placed}</td></tr>`;
        })
        .join('');
      return `
        <div class="print-header"><h2>${escHtml(state.meta.institution)}</h2><p>DEPARTMENT OF ${escHtml(
        state.meta.department
      )} — INDIVIDUAL FACULTY TIME TABLE</p></div>
        <table class="meta-tbl">
          <tr><td class="meta-k">Department</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
            state.meta.department
          )}</td><td class="meta-k">Academic Year</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
        state.meta.academicYear
      )}</td></tr>
          <tr><td class="meta-k">Faculty Name</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
            fac.name
          )}</td><td class="meta-k">Designation</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
        fac.designation || `Tier ${fac.tier}`
      )}</td></tr>
          <tr><td class="meta-k">Work Load / Week</td><td class="meta-c">:</td><td class="meta-v">${
            hrs.placed
          } Hours / Week</td><td class="meta-k">W.E.F.</td><td class="meta-c">:</td><td class="meta-v">${escHtml(
        state.meta.wef
      )}</td></tr>
          <tr><td class="meta-k">Classes Handled</td><td class="meta-c">:</td><td colspan="4">${escHtml(
            classesHandled
          )}</td></tr>
        </table>
        ${grid}
        <table><thead><tr><th>S.No.</th><th>Type*</th><th>Year/Sem.</th><th>Code</th><th>Course Title</th><th>Abbrev.</th><th>Credit</th><th>Hours</th></tr></thead>
        <tbody>${rows}<tr style="font-weight:700;"><td colspan="7" style="text-align:right;padding-right:8px;">TOTAL HOURS</td><td>${totalHrs}</td></tr></tbody></table>
        <div class="official-footnote">${COURSE_TYPE_FOOTNOTE}</div>
        <div class="sigs"><span>Faculty Signature</span><span>HOD</span><span>Principal</span></div>`;
    })
    .join('<br style="page-break-before:always;" />');

  downloadWordDocument('FACULTY_TIME_TABLES.doc', html);
}

/**
 * Exports a genuine multi-sheet Excel (.xlsx) workbook with Class sheets,
 * Faculty Summary, Workload Allocation, and Audit & Daily Load sheet.
 */
export function exportMasterExcelWorkbook(state: AppState): void {
  const wb = XLSX.utils.book_new();
  const periods = getPeriods(state.slots);
  const activeDays = getActiveDays(state);
  const classes = getClassNames(state);

  const sanitizeSheetName = (name: string) =>
    name.replace(/[\\/?*[\]:]/g, '-').slice(0, 31) || 'Sheet';

  // Class sheets
  for (const cls of classes) {
    const cm = getClassMeta(state, cls);
    const aoa: (string | number)[][] = [
      [state.meta.institution],
      [`DEPARTMENT OF ${state.meta.department} — CLASS TIME TABLE (${cls})`],
      ['Academic Year', state.meta.academicYear, 'Hall No.', cm.hallNo, 'W.E.F.', cm.wef],
      ['Chief Mentor', cm.chiefMentor],
      [],
      ['Day', ...periods.map((p) => `${p.label} (${p.start}-${p.end})`)],
    ];
    for (const d of activeDays) {
      const row = periods.map((_, p) => {
        if (d === 'Saturday' && state.saturdayMode === 'reserved') {
          return p < 2 ? state.saturdayLabels.first : state.saturdayLabels.rest;
        }
        return state.schedule[cls]?.[d]?.[p]?.abbrev || '';
      });
      aoa.push([d, ...row]);
    }
    aoa.push([]);
    aoa.push(['S.No', 'Type', 'Code', 'Course Title', 'Abbrev', 'Faculty', 'Credit', 'Hours']);
    const courses = state.workload.filter((w) => w.className === cls);
    courses.forEach((w, i) => {
      const fac = state.faculty.find((f) => f.id === w.facultyId);
      aoa.push([i + 1, w.type, w.code, w.title, w.abbrev, fac?.name || '—', w.credit, w.hours]);
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(`Class ${cls}`));
  }

  // Master Faculty Sheet
  const facAoa: (string | number)[][] = [
    ['Faculty Name', 'Class / Day', ...periods.map((p) => p.label)],
  ];
  for (const fac of getSortedFaculty(state.faculty)) {
    for (const d of activeDays) {
      const row = periods.map((_, p) => {
        const hit = isFacultyBusyAt(state, fac.id, d, p, null);
        return hit ? `${hit.abbrev} (${shortClassTag(hit.className)})` : '';
      });
      facAoa.push([fac.name, d, ...row]);
    }
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(facAoa), 'Faculty Timetables');

  // Workload sheet
  const wlAoa: (string | number)[][] = [
    ['Faculty Name', 'Class', 'Code', 'Course Title', 'Abbrev', 'Type', 'Credit', 'Hours', 'BlockSize'],
    ...state.workload.map((w) => {
      const fac = state.faculty.find((f) => f.id === w.facultyId);
      return [fac?.name || '', w.className, w.code, w.title, w.abbrev, w.type, w.credit, w.hours, w.blockSize];
    }),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(wlAoa), 'Workload');

  // Audit sheet
  const audit = auditSchedule(state);
  const auditAoa: (string | number)[][] = [
    ['Faculty', 'Tier', 'Placed', 'Target', '1st Hours', 'Max Consec', ...activeDays.map((d) => d.slice(0, 3))],
    ...audit.facultyStats.map((fs) => [
      fs.faculty.name,
      fs.faculty.tier,
      fs.placed,
      fs.target,
      fs.firstHours,
      fs.maxConsecSeen,
      ...activeDays.map((d) => fs.dailyCounts[d] ?? 0),
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(auditAoa), 'Audit & Load');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadBlob(
    new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'SchedulRank_Master_Timetable.xlsx'
  );
}

export function exportSampleWorkloadExcel(): void {
  const rows = [
    ['Faculty Name', 'Class', 'Code', 'Course Title', 'Abbrev', 'Type', 'Credit', 'Hours', 'BlockSize'],
    ['Mr. B. K. Bharatvaj Bhalaji', 'II / IV A', 'CE25401', 'Strength of Materials II', 'SOM-II', 'T', 3, 5, 1],
    ['Mr. B. K. Bharatvaj Bhalaji', 'II / IV A', 'CE25C07', 'Fluid Mechanics Lab', 'FMM Lab', 'L', 2, 2, 2],
    ['Mr. R. Prabhu', 'II / IV A', 'CE25404', 'Design of RCC Elements', 'DRCC', 'T', 3, 5, 1],
    ['Mr. C. Mohanasundaram', 'III / VI A', 'CE3602', 'Structural Analysis II', 'SA-II', 'T', 3, 5, 1],
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Workload');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  downloadBlob(
    new Blob([out], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'SchedulRank_Sample_Workload.xlsx'
  );
}

export function exportMasterCsv(state: AppState): void {
  const periods = getPeriods(state.slots);
  const lines = [['Class', 'Day', ...periods.map((p) => p.label)].join(',')];
  for (const cls of getClassNames(state)) {
    for (const d of getActiveDays(state)) {
      const row = periods.map((_, p) => {
        const c = state.schedule[cls]?.[d]?.[p];
        return c ? `"${c.abbrev}"` : '';
      });
      lines.push([`"${cls}"`, d, ...row].join(','));
    }
  }
  downloadBlob(new Blob([lines.join('\n')], { type: 'text/csv' }), 'SchedulRank_Master_Timetable.csv');
}

export function exportProjectJson(state: AppState): void {
  downloadBlob(
    new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }),
    'SchedulRank_Project.json'
  );
}
