import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';import { DONE_COLOR, PALETTE } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import EditDeleteModal from '@/components/EditDeleteModal';
import { deleteStorageFiles } from '@/lib/deleteFiles';
import template from '@/data/soziale-arbeit-spo21.json';
import { importTemplate } from '@/lib/importTemplate';


type Semester = {
  id: string;
  name: string;
  color: string;
  position: number;
  is_done: boolean;
};

export default function SemestersScreen() {
  const { session } = useAuth();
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
  // حذف ملفات التخزين التابعة (قبل حذف الصفوف)
  await deleteStorageFiles('semester', editing.id);
  const { error } = await supabase.from('semesters').delete().eq('id', editing.id);
  if (error) setError(error.message);
  setEditing(null);
  load();
}
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[0]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('semesters')
      .select('*')
      .order('position', { ascending: true });
    if (error) setError(error.message);
    else setSemesters(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const [importing, setImporting] = useState(false);

async function useTemplate() {
  setImporting(true);
  setError('');
  try {
    await importTemplate(template);
    await load();
  } catch (e: any) {
    setError('Vorlage konnte nicht geladen werden: ' + (e?.message ?? 'Unbekannter Fehler'));
  }
  setImporting(false);
}

  async function addSemester() {
    if (!name.trim()) return;
    setError('');
    const { error } = await supabase
      .from('semesters')
      .insert({ name: name.trim(), color, position: semesters.length });
    if (error) {
      setError(error.message);
      return;
    }
    setName('');
    load();
  }

  async function toggleDone(s: Semester) {
  const newValue = !s.is_done;
  setError('');

  // 1) الفصل نفسه
  const sem = await supabase.from('semesters').update({ is_done: newValue }).eq('id', s.id);
  if (sem.error) {
    setError(sem.error.message);
    return;
  }

  // 2) كل مودلات الفصل
  const mods = await supabase
    .from('modules')
    .update({ is_done: newValue })
    .eq('semester_id', s.id)
    .select('id');
  if (mods.error) {
    setError(mods.error.message);
    return;
  }

  // 3) كل مواد هالمودلات
  const moduleIds = (mods.data ?? []).map((m) => m.id);
  if (moduleIds.length > 0) {
    const subs = await supabase
      .from('subjects')
      .update({ is_done: newValue })
      .in('module_id', moduleIds);
    if (subs.error) {
      setError(subs.error.message);
      return;
    }
  }

  load();
}

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.headerCard}>
  <View style={styles.headerRow}>
    <View style={styles.headerBox}>
      <Text style={styles.headerTitle}>Semester</Text>
    </View>
    <Pressable style={styles.headerPill} onPress={() => router.push('/stundenplan')}>
      <Text style={styles.headerPillText}>📅</Text>
    </Pressable>
    <Pressable style={styles.headerPill} onPress={() => supabase.auth.signOut()}>
      <Text style={styles.headerPillText}>Abmelden</Text>
    </Pressable>
  </View>
  <View style={styles.headerBox}>
    <Text style={styles.headerEmail} numberOfLines={1}>
      {session?.user.email}
    </Text>
  </View>
  <View style={styles.headerRow}>
  <Pressable
    style={[styles.headerPill, styles.linkPill]}
    onPress={() => Linking.openURL('https://webmail.ash-berlin.eu/?_task=mail&_mbox=INBOX')}
  >
    <Text style={styles.headerPillText}>✉️ Webmail</Text>
  </Pressable>
  <Pressable
    style={[styles.headerPill, styles.linkPill]}
    onPress={() => Linking.openURL('https://moodle.ash-berlin.eu/login/index.php')}
  >
    <Text style={styles.headerPillText}>🎓 Moodle</Text>
  </Pressable>

  <Pressable
    style={[styles.headerPill, styles.linkPill]}
    onPress={() => Linking.openURL('https://www.ash-berlin.eu/qisserver/rds?state=user&type=0&category=menu.browse&breadCrumbSource=portal&startpage=portal.vm&chco=y')}
  >
    <Text style={styles.headerPillText}>LSF</Text>
  </Pressable>
</View>
</View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {semesters.map((s) => {
  const shown = s.is_done ? DONE_COLOR : s.color;
  return (
    <Pressable
      key={s.id}
      style={[styles.semCard, { backgroundColor: shown }]}
      onPress={() => router.push(`/semester/${s.id}`)}
    >
      <View style={styles.semTitleBox}>
        <Text style={styles.semTitle} numberOfLines={2}>
          {s.name}
        </Text>
      </View>
      <View style={styles.semActions}>
        <Pressable style={styles.semPill} onPress={() => setEditing(s)}>
          <Text style={styles.semPillText}>✎</Text>
        </Pressable>
        <Pressable style={styles.semPill} onPress={() => toggleDone(s)}>
          <Text style={styles.semPillText}>{s.is_done ? 'Aus' : 'An'}</Text>
        </Pressable>
      </View>
      
    </Pressable>
  );
})}

      {semesters.length === 0 && (
        <Text style={styles.empty}>Noch keine Semester. Erstelle dein erstes!</Text>
      )}
      <Pressable style={styles.aiButton} onPress={() => router.push('/ki-plan')}>
  <Text style={styles.aiText}>✨ KI-Plan erstellen</Text>
</Pressable>
{semesters.length === 0 && (
  <Pressable
    style={[styles.aiButton, { backgroundColor: '#f59e0b' }]}
    onPress={useTemplate}
    disabled={importing}
  >
    <Text style={styles.aiText}>
      {importing ? 'Bitte warten...' : '📚 Vorlage: Soziale Arbeit B.A. (SPO 2021)'}
    </Text>
  </Pressable>
)}

      <View style={styles.form}>
        <Text style={styles.formTitle}>Neues Semester</Text>
        <TextInput
          style={styles.input}
          placeholder="z.B. Semester 1"
          value={name}
          onChangeText={setName}
        />
        <View style={styles.colors}>
          {PALETTE.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              style={[
                styles.colorDot,
                { backgroundColor: c },
                color === c && styles.colorSelected,
              ]}
            />
          ))}
        </View>
        <Pressable style={styles.addButton} onPress={addSemester}>
          <Text style={styles.addText}>Hinzufügen</Text>
        </Pressable>
      </View>
      <EditDeleteModal
  visible={editing !== null}
  title="Semester bearbeiten"
  initialName={editing?.name ?? ''}
  warning="Das Semester wird mit allen Modulen, Fächern und Dateien dauerhaft gelöscht."
  onSave={renameSemester}
  onDelete={deleteSemester}
  onClose={() => setEditing(null)}
/>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, maxWidth: 600, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontSize: 28, fontWeight: '700' },
  email: { color: '#666' },
  logout: { color: '#3b82f6', fontWeight: '600' },
  error: { color: '#c0392b' },
  card: { padding: 18, borderRadius: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: '600' },
  toggle: { backgroundColor: 'rgba(255,255,255,0.3)', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20 },
  toggleText: { color: '#fff', fontWeight: '700' },
  empty: { textAlign: 'center', color: '#888', marginVertical: 20 },
  form: { backgroundColor: '#fff', padding: 16, borderRadius: 12, gap: 12, marginTop: 12 },
  formTitle: { fontSize: 18, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorDot: { width: 32, height: 32, borderRadius: 16 },
  colorSelected: { borderWidth: 3, borderColor: '#111' },
  addButton: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  addText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  aiButton: { backgroundColor: '#8b5cf6', padding: 16, borderRadius: 12, alignItems: 'center' },
aiText: { color: '#fff', fontWeight: '700', fontSize: 16 },
semCard: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 10,
  padding: 12,
  borderRadius: 18,
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.2,
  shadowRadius: 10,
  elevation: 5,
},
semTitleBox: {
  flexShrink: 1,
  backgroundColor: 'rgba(255,255,255,0.22)',
  paddingVertical: 12,
  paddingHorizontal: 16,
  borderRadius: 12,
},
semTitle: { color: '#fff', fontSize: 18, fontWeight: '700', letterSpacing: 0.2 },
semActions: { flexDirection: 'row', gap: 8 },
semPill: {
  backgroundColor: 'rgba(255,255,255,0.22)',
  paddingVertical: 12,
  paddingHorizontal: 14,
  borderRadius: 12,
  minWidth: 46,
  alignItems: 'center',
},
semPillText: { color: '#fff', fontWeight: '700' },
headerCard: {
  backgroundColor: '#3b82f6',
  padding: 12,
  borderRadius: 18,
  gap: 10,
  marginBottom: 35,
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 4 },
  shadowOpacity: 0.2,
  shadowRadius: 10,
  elevation: 5,
},
headerRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
headerBox: {
  flex: 1,
  backgroundColor: 'rgba(255,255,255,0.22)',
  paddingVertical: 12,
  paddingHorizontal: 16,
  borderRadius: 12,
  justifyContent: 'center',
},
headerTitle: { color: '#fff', fontSize: 22, fontWeight: '700' },
headerEmail: { color: '#fff', fontSize: 14, fontWeight: '600' },
headerPill: {
  backgroundColor: 'rgba(255,255,255,0.22)',
  paddingHorizontal: 14,
  borderRadius: 12,
  alignItems: 'center',
  justifyContent: 'center',
},
headerPillText: { color: '#fff', fontWeight: '700' },
linkPill: { flex: 1, paddingVertical: 12 },
});