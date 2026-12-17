import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DONE_COLOR } from '@/constants/colors';
import { supabase } from '@/lib/supabase';
import EditDeleteModal from '@/components/EditDeleteModal';
import { deleteStorageFiles } from '@/lib/deleteFiles';

type Module = { id: string; name: string; color: string; is_done: boolean; semester_id: string };
type Subject = { id: string; name: string; position: number; is_done: boolean };

export default function ModuleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [module, setModule] = useState<Module | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Subject | null>(null);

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

  async function renameSubject(newName: string) {
    if (!editing) return;
    const { error } = await supabase.from('subjects').update({ name: newName }).eq('id', editing.id);
    if (error) setError(error.message);
    setEditing(null);
    load();
  }

  async function deleteSubject() {
    if (!editing) return;
    await deleteStorageFiles('subject', editing.id);
    const { error } = await supabase.from('subjects').delete().eq('id', editing.id);
    if (error) setError(error.message);
    setEditing(null);
    load();
  }

  const moduleColor = module?.is_done ? DONE_COLOR : module?.color ?? '#3b82f6';

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable
        onPress={() =>
          module ? router.replace(`/semester/${module.semester_id}`) : router.replace('/')
        }
      >
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>

      <View style={[styles.header, { backgroundColor: moduleColor }]}>
        <Text style={styles.headerTitle}>{module?.name ?? '...'}</Text>
      </View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {subjects.map((s) => {
        // لون المودل، ورمادي إذا خلصت المادة
        const bg = s.is_done ? DONE_COLOR : module?.color ?? '#3b82f6';
        return (
          <View key={s.id} style={[styles.subjectCard, { backgroundColor: bg }]}>
            <View style={styles.subjectTitleBox}>
              <Text style={styles.subjectTitle}>{s.name}</Text>
            </View>

            <View style={styles.subjectActions}>
              <Pressable style={styles.subjectPill} onPress={() => setEditing(s)}>
                <Text style={styles.subjectPillText}>✎</Text>
              </Pressable>
              <Pressable
                style={[styles.subjectPill, { flex: 1 }]}
                onPress={() => router.push(`/subject/${s.id}?section=pruefung`)}
              >
                <Text style={styles.subjectPillText}>📝 Prüfung</Text>
              </Pressable>
              <Pressable
                style={[styles.subjectPill, { flex: 1.4 }]}
                onPress={() => router.push(`/subject/${s.id}?section=teilnahme`)}
              >
                <Text style={styles.subjectPillText}>🙋 Teilnahmeleistung</Text>
              </Pressable>
              <Pressable style={styles.subjectPill} onPress={() => toggleDone(s)}>
                <Text style={styles.subjectPillText}>{s.is_done ? 'Aus' : 'An'}</Text>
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

      <EditDeleteModal
        visible={editing !== null}
        title="Fach bearbeiten"
        initialName={editing?.name ?? ''}
        warning="Das Fach wird mit allen Einträgen und Dateien dauerhaft gelöscht."
        onSave={renameSubject}
        onDelete={deleteSubject}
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
  empty: { textAlign: 'center', color: '#888', marginVertical: 10 },
  form: { backgroundColor: '#fff', padding: 16, borderRadius: 12, gap: 12, marginTop: 12 },
  formTitle: { fontSize: 18, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16 },
  addButton: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  addText: { color: '#fff', fontWeight: '600', fontSize: 16 },

  subjectCard: {
    padding: 12,
    borderRadius: 18,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 5,
  },
  subjectTitleBox: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  subjectTitle: { color: '#fff', fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },
  subjectActions: { flexDirection: 'row', gap: 8 },
  subjectPill: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    minWidth: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectPillText: { color: '#fff', fontWeight: '700', fontSize: 13, textAlign: 'center' },
});