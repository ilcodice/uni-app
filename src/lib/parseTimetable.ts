export type Entry = {
  title: string;
  module_nr: number | null;
  unit_nr: number | null;
  kind: string | null;
  course_code: string | null;
  date: string; // YYYY-MM-DD
  start_time: string;
  end_time: string;
  room: string | null;
  lecturer: string | null;
};

const DAYS: Record<string, number> = { So: 0, Mo: 1, Di: 2, Mi: 3, Do: 4, Fr: 5, Sa: 6 };
const STEP: Record<string, number> = { woch: 7, '14tägl': 14, vierwöch: 28, Block: 7 };

function parseDate(s: string) {
  const [d, m, y] = s.split('.').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function parseTimetable(pages: string[]): Entry[] {
  // الصفحة 1 هي الرسم (فيها الاسم)، فبنتجاهلها. القائمة بالصفحات بعدها.
  const body = (pages.length > 1 ? pages.slice(1) : pages)
    .join(' ')
    .replace(/Seite \d+ von \d+/g, ' ')
    .replace(/\s+/g, ' ');

  // تقسيم حسب الأرقام المتسلسلة: "1) ..." ثم "2) ..." إلخ
  const starts: { marker: number; content: number }[] = [];
  let pos = 0;
  for (let n = 1; ; n++) {
    const re = new RegExp(`(?:^|\\s)${n}\\)\\s+(?=[A-ZÄÖÜ])`, 'g');
    re.lastIndex = pos;
    const m = re.exec(body);
    if (!m) break;
    starts.push({ marker: m.index, content: m.index + m[0].length });
    pos = m.index + m[0].length;
  }

  const out: Entry[] = [];

  starts.forEach((s, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].marker : body.length;
    const chunk = body.slice(s.content, end).trim();

    const sched = chunk.match(
      /(?:von (\d{2}\.\d{2}\.\d{4}) bis (\d{2}\.\d{2}\.\d{4})|(\d{2}\.\d{2}\.\d{4})),\s*(Mo|Di|Mi|Do|Fr|Sa|So) \(([^)]+)\),\s*(\d{2}:\d{2})-(\d{2}:\d{2}) Uhr/
    );
    if (!sched) return;

    const title = chunk.split(' (')[0].trim();
    const um = chunk.match(/\(U(\d+) zu M(\d+)\b/);
    const kind = chunk.match(/\((V|S|Ü|PÜ|SL|SPC)\)/)?.[1] ?? null;
    const code = chunk.match(/\((S\d{4})\)/)?.[1] ?? null;
    const room = chunk.match(/Raum: (.*?);/)?.[1]?.trim() ?? null;
    const lecturer = chunk.match(/Dozent \(durchf\.\): (.*)$/)?.[1]?.trim() ?? null;

    const start = parseDate(sched[1] ?? sched[3]);
    const last = parseDate(sched[2] ?? sched[3]);
    const weekday = DAYS[sched[4]];
    const rep = sched[5];

    const dates: string[] = [];
    if (rep === 'Einzel') {
      dates.push(iso(start));
    } else {
      const step = STEP[rep] ?? 7;
      const d = new Date(start);
      while (d.getUTCDay() !== weekday && d <= last) d.setUTCDate(d.getUTCDate() + 1);
      while (d <= last) {
        dates.push(iso(d));
        d.setUTCDate(d.getUTCDate() + step);
      }
    }

    for (const date of dates) {
      out.push({
        title,
        module_nr: um ? Number(um[2]) : null,
        unit_nr: um ? Number(um[1]) : null,
        kind,
        course_code: code,
        date,
        start_time: sched[6],
        end_time: sched[7],
        room,
        lecturer,
      });
    }
  });

  out.sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  return out;
}

// للتشخيص: أول جزء من النص
export function debugText(pages: string[]) {
  return (pages[1] ?? pages[0] ?? '').replace(/\s+/g, ' ').slice(0, 300);
}