import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { DONE_COLOR } from '@/constants/colors';
import { supabase } from '@/lib/supabase';

type Subject = { id: string; name: string; module_id: string; is_done: boolean };

const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const fmt = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

export default function UnitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [subject, setSubject] = useState<Subject | null>(null);
  const [color, setColor] = useState('#3b82f6');
  const [lessons, setLessons] = useState<{ date: string; start_time: string; end_time: string }[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const sub = await supabase.from('subjects').select('*').eq('id', id).single();
    if (sub.error) {
      setError(sub.error.message);
      return;
    }
    setSubject(sub.data);

    const mod = await supabase
      .from('modules')
      .select('color, name')
      .eq('id', sub.data.module_id)
      .single();
    if (mod.data) setColor(mod.data.color);

    // رقم المودل ورقم الـ Unit من الأسماء: "Modul 1: ..." و "Unit 4: ..."
    const modNr = mod.data?.name.match(/^Modul\s+(\d+)/)?.[1];
    const unitNr = sub.data.name.match(/^Unit\s+(\d+)/)?.[1];

    let q = supabase
      .from('timetable')
      .select('date, start_time, end_time')
      .order('date', { ascending: true })
      .order('start_time', { ascending: true });

    if (modNr && unitNr) {
      q = q.eq('module_nr', Number(modNr)).eq('unit_nr', Number(unitNr));
    } else {
      q = q.eq('subject_id', id); // احتياط للمواد اللي أسماءها مش بالصيغة العادية
    }

    const tt = await q;
    if (tt.error) setError(tt.error.message);
    setLessons(tt.data ?? []);
    setLoaded(true);
  }, [id]);

  // يتحدث كل مرة بترجع للصفحة
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // نفس اليوم بحصتين = بلوك واحد
  const dates = Array.from(new Set(lessons.map((l) => l.date)));
  const timeOf = (d: string) => {
    const l = lessons.find((x) => x.date === d);
    return l ? `${l.start_time}–${l.end_time}` : '';
  };

  const bg = subject?.is_done ? DONE_COLOR : color;
  const today = todayIso();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable
        onPress={() => (subject ? router.replace(`/moodle/${subject.module_id}`) : router.replace('/'))}
      >
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>

      <View style={[styles.header, { backgroundColor: bg }]}>
        <View style={styles.box}>
          <Text style={styles.headerTitle}>{subject?.name ?? '...'}</Text>
        </View>
      </View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {dates.map((d, i) => (
        <Pressable
          key={d}
          style={[styles.card, { backgroundColor: bg }, d < today && { opacity: 0.6 }]}
          onPress={() => router.push(`/block/${id}?date=${d}&n=${i + 1}`)}
        >
          <View style={styles.box}>
            <Text style={styles.cardTitle}>
              Block {i + 1}: {fmt(d)}
            </Text>
            <Text style={styles.cardTime}>{timeOf(d)}</Text>
          </View>
        </Pressable>
      ))}

      {loaded && dates.length === 0 && (
        <Text style={styles.empty}>
          Keine Termine im Stundenplan für diese Unit gefunden.
        </Text>
      )}
    </ScrollView>
  );
}

const SOFT = 'rgba(255,255,255,0.22)';

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, maxWidth: 600, width: '100%', alignSelf: 'center' },
  back: { color: '#3b82f6', fontWeight: '600', fontSize: 16 },
  header: { padding: 12, borderRadius: 18 },
  box: { backgroundColor: SOFT, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 12 },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: '700' },
  error: { color: '#c0392b' },
  empty: { textAlign: 'center', color: '#888', marginVertical: 20 },
  card: {
    padding: 12,
    borderRadius: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 5,
  },
  cardTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  cardTime: { color: '#fff', fontSize: 13, fontWeight: '600', marginTop: 2 },
});