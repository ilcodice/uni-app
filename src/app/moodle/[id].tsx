import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DONE_COLOR } from '@/constants/colors';
import { supabase } from '@/lib/supabase';

type Module = { id: string; name: string; color: string; is_done: boolean; semester_id: string };
type Subject = { id: string; name: string; position: number; is_done: boolean };

export default function ModuleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [module, setModule] = useState<Module | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [mod, subs] = await Promise.all([
      supabase.from('modules').select('*').eq('id', id).single(),
      supabase
        .from('subjects')
        .select('*')
        .eq('module_id', id)
        .order('position', { ascending: true }),
    ]);
    if (mod.error) setError(mod.error.message);
    else setModule(mod.data);
    setSubjects(subs.data ?? []);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function addSubject() {
    if (!name.trim()) return;
    setError('');
    const { error } = await supabase
      .from('subjects')
      .insert({ name: name.trim(), module_id: id, position: subjects.length });
    if (error) {
      setError(error.message);
      return;
    }
    setName('');
    load();
  }

  async function toggleDone(s: Subject) {
    const { error } = await supabase
      .from('subjects')
      .update({ is_done: !s.is_done })
      .eq('id', s.id);
    if (error) setError(error.message);
    else load();
  }

  const moduleColor = module?.is_done ? DONE_COLOR : module?.color ?? '#3b82f6';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable
        onPress={() => (module ? router.replace(`/semester/${module.semester_id}`) : router.replace('/'))}
      >
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>

      <View style={[styles.header, { backgroundColor: moduleColor }]}>
        <Text style={styles.headerTitle}>{module?.name ?? '...'}</Text>
      </View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {subjects.map((s) => {
        // المواد كلها بنفس لون المودل، ورمادي إذا خلصت
        const shown = s.is_done ? DONE_COLOR : module?.color ?? '#3b82f6';
        return (
          <View key={s.id} style={[styles.card, { backgroundColor: shown }]}>
            <View style={styles.row}>
              <Text style={styles.cardTitle}>{s.name}</Text>
              <Pressable style={styles.pill} onPress={() => toggleDone(s)}>
                <Text style={styles.pillText}>{s.is_done ? 'Aus' : 'An'}</Text>
              </Pressable>
            </View>
            <View style={styles.row}>
              <Pressable
                style={styles.pillWide}
                onPress={() => router.push(`/subject/${s.id}?section=pruefung`)}
              >
                <Text style={styles.pillText}>Prüfung</Text>
              </Pressable>
              <Pressable
                style={styles.pillWide}
                onPress={() => router.push(`/subject/${s.id}?section=teilnahme`)}
              >
                <Text style={styles.pillText}>Teilnahmeleistung</Text>
              </Pressable>
            </View>
          </View>
        );
      })}

      {subjects.length === 0 && <Text style={styles.empty}>Noch keine Fächer.</Text>}

      <View style={styles.form}>
        <Text style={styles.formTitle}>Neues Fach</Text>
        <TextInput
          style={styles.input}
          placeholder="z.B. u1"
          value={name}
          onChangeText={setName}
        />
        <Pressable style={styles.addButton} onPress={addSubject}>
          <Text style={styles.addText}>Hinzufügen</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, maxWidth: 600, width: '100%', alignSelf: 'center' },
  back: { color: '#3b82f6', fontWeight: '600', fontSize: 16 },
  header: { padding: 20, borderRadius: 12 },
  headerTitle: { color: '#fff', fontSize: 24, fontWeight: '700' },
  error: { color: '#c0392b' },
  card: { padding: 16, borderRadius: 12, gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: '600', flexShrink: 1 },
  pill: { backgroundColor: 'rgba(255,255,255,0.3)', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20 },
  pillWide: { flex: 1, backgroundColor: 'rgba(255,255,255,0.3)', paddingVertical: 8, borderRadius: 20, alignItems: 'center' },
  pillText: { color: '#fff', fontWeight: '700' },
  empty: { textAlign: 'center', color: '#888', marginVertical: 10 },
  form: { backgroundColor: '#fff', padding: 16, borderRadius: 12, gap: 12, marginTop: 12 },
  formTitle: { fontSize: 18, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16 },
  addButton: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  addText: { color: '#fff', fontWeight: '600', fontSize: 16 },
});