export const academicQuarters = [
  { number: 1, label: "June–September", months: ["June", "July", "August", "September"] },
  { number: 2, label: "October–December", months: ["October", "November", "December"] },
  { number: 3, label: "January–March", months: ["January", "February", "March"] },
  { number: 4, label: "April–May", months: ["April", "May"] },
] as const;

export function academicQuarterForMonth(month: number) {
  return month >= 6 && month <= 9 ? 1 : month >= 10 && month <= 12 ? 2 : month >= 1 && month <= 3 ? 3 : 4;
}

export function academicQuarterDateRange(academicYear: string, quarter: number): [string, string] {
  const startYear = Number(academicYear.slice(0, 4)) || new Date().getFullYear();
  const ranges: Record<number, [number, number, number, number]> = {
    1: [startYear, 6, startYear, 9],
    2: [startYear, 10, startYear, 12],
    3: [startYear + 1, 1, startYear + 1, 3],
    4: [startYear + 1, 4, startYear + 1, 5],
  };
  const [startCalendarYear, startMonth, endCalendarYear, endMonth] = ranges[quarter] ?? ranges[1];
  const start = `${startCalendarYear}-${String(startMonth).padStart(2, "0")}-01`;
  const end = `${endCalendarYear}-${String(endMonth).padStart(2, "0")}-${new Date(endCalendarYear, endMonth, 0).getDate()}`;
  return [start, end];
}

export function academicMonthCalendarYear(academicYear: string, month: number) {
  const startYear = Number(academicYear.slice(0, 4)) || new Date().getFullYear();
  return month >= 6 ? startYear : startYear + 1;
}
