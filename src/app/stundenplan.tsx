import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DONE_COLOR } from '@/constants/colors';
import { debugText, Entry, parseTimetable } from '@/lib/parseTimetable';
import { supabase } from '@/lib/supabase';

const FUNCTION_NAME = 'read-pdf';
const ACCENT = '#10b981';
const DAY_NAMES = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const RED = '#f83e3e';       // خلفية الكرت
const RED_LIGHT = '#f87c7c'; // خلفية صناديق الكتابة

function fileToBase64(uri: string): Promise<string> {
  return fetch(uri)
    .then((r) => r.blob())
    .then(
      (blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve((reader.result as string).split(',')[1]);
          reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden'));
          reader.readAsDataURL(blob);
        })
    );
}

const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function mondayOf(d: Date) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wd = (x.getDay() + 6) % 7; // Montag = 0
  x.setDate(x.getDate() - wd);
  return x;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function formatDay(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function shortDate(d: Date) {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
}

export default function StundenplanScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<any[]>([]);
  const [preview, setPreview] = useState<Entry[] | null>(null);
  const [weekStart, setWeekStart] = useState<Date>(() => mondayOf(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('timetable')
      .select('*, subjects(name, is_done, modules(color))')
      .order('date', { ascending: true })
      .order('start_time', { ascending: true });
    if (error) setError(error.message);
    else setRows(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function shiftWeek(n: number) {
    setWeekStart((w) => addDays(w, 7 * n));
  }

  // سحب بالإصبع: لفوق = الأسبوع الجاي، لتحت = الأسبوع اللي قبل
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) =>
        Math.abs(g.dy) > 25 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -60) shiftWeek(1);
        else if (g.dy > 60) shiftWeek(-1);
      },
    })
  ).current;

  async function pickPdf() {
    setError('');
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;

    setBusy(true);
    try {
      const pdfBase64 = await fileToBase64(picked.assets[0].uri);
      const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, {
        body: { pdfBase64 },
      });
      if (error) {
        let msg = error.message;
        try {
          const b = await (error as any).context?.json();
          if (b?.error) msg = b.error;
        } catch {}
        throw new Error(msg);
      }
      const pages: string[] = data?.pages ?? [];
      const entries = parseTimetable(pages);
      if (entries.length === 0) {
        throw new Error('Keine Termine erkannt. Textanfang: ' + debugText(pages));
      }
      setPreview(entries);
    } catch (e: any) {
      setError('Import fehlgeschlagen: ' + (e?.message ?? 'Unbekannter Fehler'));
    }
    setBusy(false);
  }

  async function confirm() {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const mods = await supabase.from('modules').select('id, name');
      const subs = await supabase.from('subjects').select('id, name, module_id, is_done');

      const cache: Record<string, string | null> = {};
      function findSubject(mod: number | null, unit: number | null) {
        if (mod == null || unit == null) return null;
        const key = `${mod}-${unit}`;
        if (key in cache) return cache[key];
        const modIds = (mods.data ?? [])
          .filter((m) => m.name.startsWith(`Modul ${mod}:`))
          .map((m) => m.id);
        const cands = (subs.data ?? []).filter(
          (s) => modIds.includes(s.module_id) && s.name.startsWith(`Unit ${unit}:`)
        );
        const best = cands.find((s) => !s.is_done) ?? cands[0];
        cache[key] = best?.id ?? null;
        return cache[key];
      }

      const payload = preview.map((e) => ({
        ...e,
        subject_id: findSubject(e.module_nr, e.unit_nr),
      }));

      const del = await supabase
        .from('timetable')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (del.error) throw del.error;

      for (let i = 0; i < payload.length; i += 200) {
        const ins = await supabase.from('timetable').insert(payload.slice(i, i + 200));
        if (ins.error) throw ins.error;
      }
      setPreview(null);
      load();
    } catch (e: any) {
      setError('Speichern fehlgeschlagen: ' + (e?.message ?? 'Unbekannter Fehler'));
    }
    setBusy(false);
  }

  // ----- معاينة -----
  if (preview) {
    const courses: Record<string, number> = {};
    preview.forEach((e) => {
      const k = `${e.title}${e.unit_nr ? ` (U${e.unit_nr} / M${e.module_nr})` : ''}`;
      courses[k] = (courses[k] ?? 0) + 1;
    });
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Vorschau</Text>
        <Text style={styles.hint}>
          {preview.length} Termine, vom {preview[0].date} bis {preview[preview.length - 1].date}.
          Dein bisheriger Stundenplan wird ersetzt.
        </Text>
        {Object.entries(courses).map(([k, n]) => (
          <View key={k} style={styles.previewRow}>
            <Text style={{ flexShrink: 1 }}>{k}</Text>
            <Text style={styles.count}>{n}×</Text>
          </View>
        ))}
        {error !== '' && <Text style={styles.error}>{error}</Text>}
        <Pressable style={styles.primary} onPress={confirm} disabled={busy}>
          <Text style={styles.primaryText}>{busy ? 'Speichert...' : 'Bestätigen und speichern'}</Text>
        </Pressable>
        <Pressable onPress={() => setPreview(null)} disabled={busy}>
          <Text style={styles.cancel}>Verwerfen</Text>
        </Pressable>
      </ScrollView>
    );
  }

  // ----- الأسبوع -----
  const todayIso = toIso(new Date());
  const thisWeek = toIso(mondayOf(new Date()));
  const isCurrentWeek = toIso(weekStart) === thisWeek;
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekIsos = weekDays.map(toIso);

  const byDay: Record<string, any[]> = {};
  rows.forEach((r) => {
    if (weekIsos.includes(r.date)) (byDay[r.date] ??= []).push(r);
  });
  const hasLessons = new Set(Object.keys(byDay));
  const activeDays = weekIsos.filter((d) => byDay[d]);

  return (
    <ScrollView contentContainerStyle={styles.container} {...swipe.panHandlers}>
      <Pressable onPress={() => router.replace('/')}>
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>
      <Text style={styles.title}>Stundenplan</Text>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {/* شريط الأسبوع */}
      <View style={[styles.weekBar, isCurrentWeek && styles.weekBarActive]}>
        <View style={styles.weekHeader}>
          <Pressable style={styles.arrow} onPress={() => shiftWeek(-1)}>
            <Text style={styles.arrowText}>‹</Text>
          </Pressable>
          <View style={{ alignItems: 'center' }}>
            <Text style={styles.weekTitle}>
              {shortDate(weekDays[0])} – {shortDate(weekDays[6])}
              {weekDays[6].getFullYear()}
            </Text>
            {isCurrentWeek && <Text style={styles.weekBadge}>Diese Woche</Text>}
          </View>
          <Pressable style={styles.arrow} onPress={() => shiftWeek(1)}>
            <Text style={styles.arrowText}>›</Text>
          </Pressable>
        </View>

        <View style={styles.daysRow}>
          {weekDays.map((d, i) => {
            const iso = weekIsos[i];
            const isToday = iso === todayIso;
            return (
              <View key={iso} style={styles.dayCell}>
                <Text style={styles.dayName}>{DAY_NAMES[i]}</Text>
                <View style={[styles.dayCircle, isToday && styles.dayCircleToday]}>
                  <Text style={[styles.dayNum, isToday && { color: '#fff' }]}>{d.getDate()}</Text>
                </View>
                <View style={[styles.dot, hasLessons.has(iso) && styles.dotOn]} />
              </View>
            );
          })}
        </View>

        {!isCurrentWeek && (
          <Pressable onPress={() => setWeekStart(mondayOf(new Date()))}>
            <Text style={styles.todayBtn}>Heute</Text>
          </Pressable>
        )}
      </View>

      <Text style={styles.swipeHint}>
        {Platform.OS === 'web'
          ? 'Mit ‹ › die Woche wechseln'
          : 'Nach oben wischen = nächste Woche'}
      </Text>

      {activeDays.length === 0 && (
        <Text style={styles.empty}>
          {rows.length === 0 ? 'Noch kein Stundenplan importiert.' : 'Keine Termine in dieser Woche.'}
        </Text>
      )}

      {activeDays.map((date) => (
        <View key={date} style={{ gap: 8 }}>
          <Text style={[styles.dayTitle, date === todayIso && { color: ACCENT }]}>
            {formatDay(date)}
            {date === todayIso ? '  · Heute' : ''}
          </Text>
{byDay[date].map((r) => {
  const sub = r.subjects;
  const bg = sub?.is_done ? DONE_COLOR : RED;
  const box = sub?.is_done ? '#b8bec7' : RED_LIGHT;
  return (
    <View key={r.id} style={[styles.lessonCard, { backgroundColor: bg }]}>
      <View style={[styles.timeBox, { backgroundColor: box }]}>
        <Text style={styles.timeStart}>{r.start_time}</Text>
        <View style={styles.timeLine} />
        <Text style={styles.timeEnd}>{r.end_time}</Text>
      </View>

      <View style={styles.lessonBody}>
        <View style={[styles.titleBox, { backgroundColor: box }]}>
          <Text style={styles.lessonTitle} numberOfLines={3}>
            {r.title}
          </Text>
        </View>

        {(r.room || r.lecturer) && (
          <View style={styles.metaRow}>
            {r.room && (
              <View style={[styles.metaBox, { backgroundColor: box }]}>
                <Text style={styles.metaText}>📍 {r.room}</Text>
              </View>
            )}
            {r.lecturer && (
              <View style={[styles.metaBox, { backgroundColor: box }]}>
                <Text style={styles.metaText}>👤 {r.lecturer}</Text>
              </View>
            )}
          </View>
        )}

        <View style={styles.chips}>
          {r.kind && (
            <View style={[styles.chip, { backgroundColor: box }]}>
              <Text style={styles.chipText}>{r.kind}</Text>
            </View>
          )}
          {sub && (
            <View style={[styles.chip, { backgroundColor: box }]}>
              <Text style={styles.chipText} numberOfLines={1}>
                {sub.name}
              </Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
})}
        </View>
      ))}

      <Pressable style={styles.primary} onPress={pickPdf} disabled={busy}>
        <Text style={styles.primaryText}>{busy ? 'Liest PDF...' : 'PDF importieren'}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, maxWidth: 700, width: '100%', alignSelf: 'center' },
  back: { color: '#3b82f6', fontWeight: '600', fontSize: 16 },
  title: { fontSize: 28, fontWeight: '700' },
  hint: { color: '#555', fontSize: 15 },
  error: { color: '#c0392b' },
  empty: { textAlign: 'center', color: '#888', marginVertical: 20 },
  primary: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 12 },
  primaryText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  cancel: { textAlign: 'center', color: '#666', fontWeight: '600' },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, backgroundColor: '#fff', padding: 10, borderRadius: 8 },
  count: { fontWeight: '700', color: '#3b82f6' },
lessonCard: {
  flexDirection: 'row',
  borderRadius: 18,
  padding: 12,
  gap: 12,
  borderWidth: 2,
  borderColor: 'rgba(255,255,255,0.35)',
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.2,
  shadowRadius: 10,
  elevation: 5,
},
timeBox: {
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 62,
  paddingVertical: 10,
  paddingHorizontal: 8,
  borderRadius: 12,
},
timeStart: { color: '#fff', fontWeight: '800', fontSize: 16 },
timeLine: { width: 2, height: 14, backgroundColor: 'rgba(255,255,255,0.6)', marginVertical: 4, borderRadius: 1 },
timeEnd: { color: '#fff', fontWeight: '600', fontSize: 14 },
lessonBody: { flex: 1, gap: 8 },
titleBox: {
  paddingVertical: 8,
  paddingHorizontal: 12,
  borderRadius: 12,
},
lessonTitle: { color: '#fff', fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },
metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
metaBox: {
  paddingVertical: 5,
  paddingHorizontal: 10,
  borderRadius: 10,
},
metaText: { color: '#fff', fontSize: 13, fontWeight: '600' },
chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
chip: {
  paddingVertical: 4,
  paddingHorizontal: 10,
  borderRadius: 12,
  maxWidth: '100%',
},
chipText: { color: '#fff', fontSize: 12, fontWeight: '700' },

  weekBar: { backgroundColor: '#fff', borderRadius: 16, padding: 14, gap: 10, borderWidth: 2, borderColor: 'transparent' },
  weekBarActive: { borderColor: ACCENT, backgroundColor: '#ecfdf5' },
  weekHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  arrow: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#f3f4f6', alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 26, fontWeight: '700', color: '#374151', marginTop: -3 },
  weekTitle: { fontSize: 17, fontWeight: '700' },
  weekBadge: { color: ACCENT, fontWeight: '700', fontSize: 13 },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCell: { alignItems: 'center', flex: 1, gap: 4 },
  dayName: { color: '#6b7280', fontSize: 12, fontWeight: '600' },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  dayCircleToday: { backgroundColor: ACCENT },
  dayNum: { fontWeight: '700', fontSize: 15 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'transparent' },
  dotOn: { backgroundColor: '#3b82f6' },
  todayBtn: { textAlign: 'center', color: '#3b82f6', fontWeight: '700' },
  swipeHint: { textAlign: 'center', color: '#9ca3af', fontSize: 12 },

  dayTitle: { fontSize: 16, fontWeight: '700', marginTop: 8 },
  card: { backgroundColor: '#fff', padding: 14, borderRadius: 10, borderLeftWidth: 6, gap: 2 },
  time: { fontWeight: '700' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  meta: { color: '#666' },
});