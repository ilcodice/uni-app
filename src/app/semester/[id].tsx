import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DONE_COLOR, PALETTE } from '@/constants/colors';
import { supabase } from '@/lib/supabase';
import EditDeleteModal from '@/components/EditDeleteModal';
import { deleteStorageFiles } from '@/lib/deleteFiles';


type Semester = { id: string; name: string; color: string; is_done: boolean };
type Module = {
  id: string;
  name: string;
  color: string;
  position: number;
  is_done: boolean;
  semester_id: string;
};

export default function SemesterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [editing, setEditing] = useState<Semester | null>(null);

async function renameSemester(newName: string) {
  if (!editing) return;
  const { error } = await supabase.from('semesters').update({ name: newName }).eq('id', editing.id);
  if (error) setError(error.message);
  setEditing(null);
  load();
}

async function deleteSemester() {
  if (!editing) return;
  await deleteStorageFiles('semester', editing.id);
  const { error } = await supabase.from('semesters').delete().eq('id', editing.id);
  if (error) setError(error.message);
  setEditing(null);
  load();
}

  const [semester, setSemester] = useState<Semester | null>(null);
  const [allSemesters, setAllSemesters] = useState<Semester[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[0]);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [error, setError] = useState('');


async function renameModule(newName: string) {
  if (!editing) return;
  const { error } = await supabase.from('modules').update({ name: newName }).eq('id', editing.id);
  if (error) setError(error.message);
  setEditing(null);
  load();
}

async function deleteModule() {
  if (!editing) return;
  await deleteStorageFiles('module', editing.id);
  const { error } = await supabase.from('modules').delete().eq('id', editing.id);
  if (error) setError(error.message);
  setEditing(null);
  load();
}

  const load = useCallback(async () => {
    const [sem, all, mods] = await Promise.all([
      supabase.from('semesters').select('*').eq('id', id).single(),
      supabase.from('semesters').select('*').order('position', { ascending: true }),
      supabase
        .from('modules')
        .select('*')
        .eq('semester_id', id)
        .order('position', { ascending: true }),
    ]);
    if (sem.error) setError(sem.error.message);
    else setSemester(sem.data);
    setAllSemesters(all.data ?? []);
    setModules(mods.data ?? []);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function addModule() {
    if (!name.trim()) return;
    setError('');
    const { error } = await supabase
      .from('modules')
      .insert({ name: name.trim(), color, semester_id: id, position: modules.length });
    if (error) {
      setError(error.message);
      return;
    }
    setName('');
    load();
  }

  async function toggleDone(m: Module) {
  const newValue = !m.is_done;
  setError('');

  // 1) المودل نفسه
  const mod = await supabase.from('modules').update({ is_done: newValue }).eq('id', m.id);
  if (mod.error) {
    setError(mod.error.message);
    return;
  }

  // 2) كل مواده
  const subs = await supabase
    .from('subjects')
    .update({ is_done: newValue })
    .eq('module_id', m.id);
  if (subs.error) {
    setError(subs.error.message);
    return;
  }

  load();
}

  // نقل المودل لفصل تاني: بس بنغيّر semester_id
  async function moveModule(m: Module, targetSemesterId: string) {
    const { error } = await supabase
      .from('modules')
      .update({ semester_id: targetSemesterId })
      .eq('id', m.id);
    if (error) setError(error.message);
    setMovingId(null);
    load();
  }

  const headerColor = semester?.is_done ? DONE_COLOR : semester?.color ?? '#3b82f6';
  const otherSemesters = allSemesters.filter((s) => s.id !== id);

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable onPress={() => router.replace('/')}>
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>

      <View style={[styles.header, { backgroundColor: headerColor }]}>
        <Text style={styles.headerTitle}>{semester?.name ?? '...'}</Text>
      </View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {modules.map((m) => {
        const shown = m.is_done ? DONE_COLOR : m.color;
        return (
          <View key={m.id} style={{ gap: 8 }}>
            <Pressable
  style={[styles.modCard, { backgroundColor: shown }]}
  onPress={() => router.push(`/moodle/${m.id}`)}
>
  <View style={styles.modTitleBox}>
    <Text style={styles.modTitle}>{m.name}</Text>
  </View>
  <View style={styles.modActions}>
    <Pressable style={styles.modPill} onPress={() => setEditing(m)}>
      <Text style={styles.modPillText}>✎</Text>
    </Pressable>
    <Pressable
      style={[styles.modPill, { flex: 1 }]}
      onPress={() => setMovingId(movingId === m.id ? null : m.id)}
    >
      <Text style={styles.modPillText}>Verschieben</Text>
    </Pressable>
    <Pressable style={styles.modPill} onPress={() => toggleDone(m)}>
      <Text style={styles.modPillText}>{m.is_done ? 'Aus' : 'An'}</Text>
    </Pressable>
  </View>
</Pressable>

            {movingId === m.id && (
              <View style={styles.moveBox}>
                <Text style={styles.moveTitle}>In welches Semester verschieben?</Text>
                {otherSemesters.length === 0 && (
                  <Text style={styles.empty}>Erstelle zuerst ein weiteres Semester.</Text>
                )}
                {otherSemesters.map((s) => (
                  <Pressable
                    key={s.id}
                    style={[styles.moveOption, { borderColor: s.color }]}
                    onPress={() => moveModule(m, s.id)}
                  >
                    <Text>{s.name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        );
      })}

      {modules.length === 0 && <Text style={styles.empty}>Noch keine Module.</Text>}

      <View style={styles.form}>
        <Text style={styles.formTitle}>Neues Modul</Text>
        <TextInput
          style={styles.input}
          placeholder="z.B. Modul 1"
          value={name}
          onChangeText={setName}
        />
        <View style={styles.colors}>
          {PALETTE.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              style={[styles.colorDot, { backgroundColor: c }, color === c && styles.colorSelected]}
            />
          ))}
        </View>
        <Pressable style={styles.addButton} onPress={addModule}>
          <Text style={styles.addText}>Hinzufügen</Text>
        </Pressable>
      </View>
      <EditDeleteModal
  visible={editing !== null}
  title="Modul bearbeiten"
  initialName={editing?.name ?? ''}
  warning="Das Modul wird mit allen Fächern und Dateien dauerhaft gelöscht."
  onSave={renameModule}
  onDelete={deleteModule}
  onClose={() => setEditing(null)}
/>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, maxWidth: 600, width: '100%', alignSelf: 'center' },
  back: { color: '#3b82f6', fontWeight: '600', fontSize: 16 },
  header: { padding: 20, borderRadius: 12 },
  headerTitle: { color: '#fff', fontSize: 24, fontWeight: '700' },
  error: { color: '#c0392b' },
  card: { padding: 18, borderRadius: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: '600', flexShrink: 1 },
  actions: { flexDirection: 'row', gap: 8 },
  pill: { backgroundColor: 'rgba(255,255,255,0.3)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 20 },
  pillText: { color: '#fff', fontWeight: '700' },
  moveBox: { backgroundColor: '#fff', padding: 14, borderRadius: 12, gap: 8 },
  moveTitle: { fontWeight: '600' },
  moveOption: { borderWidth: 2, borderRadius: 8, padding: 12 },
  empty: { textAlign: 'center', color: '#888', marginVertical: 10 },
  form: { backgroundColor: '#fff', padding: 16, borderRadius: 12, gap: 12, marginTop: 12 },
  formTitle: { fontSize: 18, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorDot: { width: 32, height: 32, borderRadius: 16 },
  colorSelected: { borderWidth: 3, borderColor: '#111' },
  addButton: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  addText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  modCard: {
  padding: 12,
  borderRadius: 18,
  gap: 10,
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.2,
  shadowRadius: 10,
  elevation: 5,
},
modTitleBox: {
  backgroundColor: 'rgba(255,255,255,0.22)',
  paddingVertical: 12,
  paddingHorizontal: 16,
  borderRadius: 12,
},
modTitle: { color: '#fff', fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },
modActions: { flexDirection: 'row', gap: 8 },
modPill: {
  backgroundColor: 'rgba(255,255,255,0.22)',
  paddingVertical: 11,
  paddingHorizontal: 14,
  borderRadius: 12,
  minWidth: 46,
  alignItems: 'center',
},
modPillText: { color: '#fff', fontWeight: '700' },
});