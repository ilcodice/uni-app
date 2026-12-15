import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DONE_COLOR } from '@/constants/colors';
import { debugText, Entry, parseTimetable } from '@/lib/parseTimetable';
import { supabase } from '@/lib/supabase';

const FUNCTION_NAME = 'read-pdf';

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

function todayIso() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function formatDay(date: string) {
  return new Date(date + 'T12:00:00Z').toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function StundenplanScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<any[]>([]);
  const [preview, setPreview] = useState<Entry[] | null>(null);
  const [showPast, setShowPast] = useState(false);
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

      // استبدال التقويم القديم بالكامل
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

  // ----- القائمة -----
  const today = todayIso();
  const visible = showPast ? rows : rows.filter((r) => r.date >= today);
  const days: Record<string, any[]> = {};
  visible.forEach((r) => {
    (days[r.date] ??= []).push(r);
  });

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable onPress={() => router.replace('/')}>
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>
      <Text style={styles.title}>Stundenplan</Text>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      <Pressable style={styles.primary} onPress={pickPdf} disabled={busy}>
        <Text style={styles.primaryText}>{busy ? 'Liest PDF...' : 'PDF importieren'}</Text>
      </Pressable>

      {rows.length > 0 && (
        <Pressable onPress={() => setShowPast(!showPast)}>
          <Text style={styles.cancel}>
            {showPast ? 'Nur kommende Termine zeigen' : 'Vergangene Termine anzeigen'}
          </Text>
        </Pressable>
      )}

      {Object.keys(days).length === 0 && (
        <Text style={styles.empty}>
          {rows.length === 0 ? 'Noch kein Stundenplan importiert.' : 'Keine kommenden Termine.'}
        </Text>
      )}

      {Object.entries(days).map(([date, list]) => (
        <View key={date} style={{ gap: 8 }}>
          <Text style={styles.dayTitle}>{formatDay(date)}</Text>
          {list.map((r) => {
            const sub = r.subjects;
            const color = sub ? (sub.is_done ? DONE_COLOR : sub.modules?.color ?? '#6b7280') : '#6b7280';
            return (
              <View key={r.id} style={[styles.card, { borderLeftColor: color }]}>
                <Text style={styles.time}>
                  {r.start_time}–{r.end_time}
                </Text>
                <Text style={styles.cardTitle}>
                  {r.title}
                  {r.kind ? ` (${r.kind})` : ''}
                </Text>
                <Text style={styles.meta}>
                  {[r.room, r.lecturer].filter(Boolean).join(' · ')}
                </Text>
                {sub && <Text style={[styles.meta, { color }]}>{sub.name}</Text>}
              </View>
            );
          })}
        </View>
      ))}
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
  primary: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  cancel: { textAlign: 'center', color: '#666', fontWeight: '600' },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, backgroundColor: '#fff', padding: 10, borderRadius: 8 },
  count: { fontWeight: '700', color: '#3b82f6' },
  dayTitle: { fontSize: 16, fontWeight: '700', marginTop: 8 },
  card: { backgroundColor: '#fff', padding: 14, borderRadius: 10, borderLeftWidth: 6, gap: 2 },
  time: { fontWeight: '700' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  meta: { color: '#666' },
});