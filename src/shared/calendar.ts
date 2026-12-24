// "Add to my calendar": one night as an .ics file, which phones and desktop calendars open by themselves.

export interface CalendarNight {
  id: string;
  name: string;
  venue: string | null;
  startsAt: number;
  durationMin: number | null;
  url: string;
}

const DEFAULT_DURATION_MIN = 90;

/** 2026-12-31T20:36:00Z as "20261231T203600Z". */
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Backslashes, commas, semicolons and line breaks mean something in an .ics file. */
const text = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n|\r/g, "\\n").replace(/([,;])/g, "\\$1");

/** Lines are at most 75 bytes; longer ones carry on after a line break and a space. */
function fold(line: string): string {
  const size = (s: string) => new TextEncoder().encode(s).length;
  const out: string[] = [];
  let part = "";
  for (const ch of line) {
    if (size(part + ch) > 74) {
      out.push(part);
      part = "";
    }
    part += ch;
  }
  return [...out, part].join("\r\n ");
}

export function nightIcs(n: CalendarNight, now = Date.now()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BH Padel//EN",
    "BEGIN:VEVENT",
    `UID:${n.id}@bhpadel.app`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(n.startsAt)}`,
    `DTEND:${stamp(n.startsAt + (n.durationMin || DEFAULT_DURATION_MIN) * 60_000)}`,
    `SUMMARY:${text(n.name)}`,
    ...(n.venue ? [`LOCATION:${text(n.venue)}`] : []),
    `DESCRIPTION:${text(`Your night: ${n.url}`)}`,
    `URL:${n.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
