export type ProgrammeSchool = { name: string; code?: string; grades: Record<string, string[]> };

// Derived from the 2026–27 yearlong programme schedule supplied by Apni Shala.
export const programmeSchools2026: ProgrammeSchool[] = [
  { name: "Anand Nagar MPS", code: "ANM", grades: { "1":["A0"],"2":["A0"],"3":["A0"],"4":["A0"],"5":["A0"],"6":["A1","A2"],"7":["A1","A2"],"8":["A0"] } },
  { name: "Chembur Naka MPS", code: "CNM", grades: { "1":["A0"],"2":["A0"],"3":["A0"],"4":["A0"],"5":["A1","A2"],"6":["A0"],"7":["A0"],"8":["A0"] } },
  { name: "Ghatla Marathi MPS", code: "GMM", grades: { "1":["A0"],"2":["A0"],"3":["A0"],"4":["A1","A2"],"5":["A1","A2"],"6":["A1","A2"],"7":["A0"],"8":["A0"] } },
  { name: "Ghatla Marathi Secondary", code: "GMS", grades: { "9":["A1","A2","B1","B2"],"10":["A1","A2","B1","B2"] } },
  { name: "Gurunanak High School", code: "GNH", grades: { "2":["A0"],"4":["A0"],"5":["A0"],"6":["A0"],"7":["A0"],"8":["A0"] } },
  { name: "Kajupada MPS", code: "KJM", grades: { "2":["A1","A2","B1","B2"],"3":["A1","A2","B1","B2"],"4":["A1","A2","B1","B2"],"5":["A1","A2","B1","B2"],"6":["A1","A2","B1","B2"],"7":["A0","B0"],"8":["A0","B0"] } },
  { name: "Khari Marathi school no.6", code: "KH6", grades: { "2":["A0"],"3":["A0"],"4":["A0"],"5":["A0"],"6":["A0"],"7":["A0"] } },
  { name: "Mahul Marathi", code: "MHM", grades: { "2":["A0"],"4":["A0"],"6":["A0"] } },
  { name: "Maratha Mandir High School", code: "MMH", grades: { "5":["A0"],"6":["A0"],"9":["A0"],"10":["A0"] } },
  { name: "Mohili Hindi School", code: "MHS", grades: { "1":["A1","A2"],"2":["A1","A2","B1","B2"],"3":["A1","A2","B1","B2"],"4":["A1","A2","B1","B2"],"5":["A1","A2","B1","B2"],"6":["A1","A2","B1","B2"],"7":["A1","A2","B1","B2"],"8":["A0","B0"] } },
  { name: "Nehru Nagar MPS", code: "NNM", grades: { "1":["A1","A2","B1","B2"],"2":["A1","A2","B1","B2"],"3":["A1","A2","B1","B2"],"4":["A0","B0","C0"],"5":["A1","A2","B1","B2"],"6":["A1","A2","B1","B2"],"7":["A1","A2","B1","B2"],"8":["A1","A2","B1","B2"] } },
  { name: "Sungrace English", code: "SGE", grades: { "1":["A0"],"2":["A0"],"3":["A0"],"4":["A1","A2"],"5":["A0"],"6":["A0"],"7":["A1","A2"],"8":["A1","A2"] } },
  { name: "Tilak Nagar Sec", code: "TNS", grades: { "9":["A1","A2","B1","B2"] } },
  { name: "Udaan", code: "UDN", grades: { "5":["A0","B0"],"6":["A0","B0"] } },
];

export const programmeLeads2026 = ["Ami", "Amreen", "Prashant", "Rajeshwari", "Shital", "Shivani"];
export const sessionDays2026 = ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const sessionTimes2026 = ["07:30 to 08:30", "08:30 to 09:30", "09:00 to 10:00", "10:00 to 11:00", "10:30 to 11:30", "11:00 to 12:00", "11:30 to 12:30", "12:00 to 01:00", "01:00 to 02:00", "01:30 to 02:30", "02:00 to 03:00", "02:30 to 03:30", "03:30 to 04:30", "03:45 to 04:45", "04:45 to 05:45"];
export const schoolNames2026 = programmeSchools2026.map((school) => school.name);
export function gradesForSchool(name: string) { return Object.keys(programmeSchools2026.find((school) => school.name === name)?.grades ?? {}); }
export function divisionsForSchoolGrade(name: string, grade: string) { return programmeSchools2026.find((school) => school.name === name)?.grades[grade] ?? []; }
