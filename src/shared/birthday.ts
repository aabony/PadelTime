// A birthday as other players see it: the day and month, and the star sign that goes with
// them. The year never leaves the server.

export interface Birthday {
  /** 1 to 12. */
  month: number;
  day: number;
  sign: string;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The last day of each month's first sign; the day after belongs to the next one. */
const TURNS: [number, string][] = [
  [19, "Capricorn"],
  [18, "Aquarius"],
  [20, "Pisces"],
  [19, "Aries"],
  [20, "Taurus"],
  [20, "Gemini"],
  [22, "Cancer"],
  [22, "Leo"],
  [22, "Virgo"],
  [22, "Libra"],
  [21, "Scorpio"],
  [21, "Sagittarius"],
];

export function zodiac(month: number, day: number): string {
  const [last, sign] = TURNS[month - 1];
  return day <= last ? sign : TURNS[month % 12][1];
}

/** From the stored "YYYY-MM-DD"; null when there's none. */
export function birthdayOf(dob: string | null | undefined): Birthday | null {
  const m = /^\d{4}-(\d\d)-(\d\d)$/.exec(dob ?? "");
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { month, day, sign: zodiac(month, day) } : null;
}

/** "May 4" */
export const birthdayText = (b: Pick<Birthday, "month" | "day">): string => `${MONTHS[b.month - 1]} ${b.day}`;
