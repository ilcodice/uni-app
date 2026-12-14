import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { DONE_COLOR, PALETTE } from '@/constants/colors';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';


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
    const { error } = await supabase
      .from('semesters')
      .update({ is_done: !s.is_done })
      .eq('id', s.id);
    if (error) setError(error.message);
    else load();
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Semester</Text>
          <Text style={styles.email}>{session?.user.email}</Text>
        </View>
        <Pressable onPress={() => supabase.auth.signOut()}>
          <Text style={styles.logout}>Abmelden</Text>
        </Pressable>
      </View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {semesters.map((s) => {
        const shown = s.is_done ? DONE_COLOR : s.color;
        return (
          <Pressable
  key={s.id}
  style={[styles.card, { backgroundColor: shown }]}
  onPress={() => router.push(`/semester/${s.id}`)}
>
  <Text style={styles.cardTitle}>{s.name}</Text>
  <Pressable style={styles.toggle} onPress={() => toggleDone(s)}>
    <Text style={styles.toggleText}>{s.is_done ? 'Aus' : 'An'}</Text>
  </Pressable>
</Pressable>
        );
      })}

      {semesters.length === 0 && (
        <Text style={styles.empty}>Noch keine Semester. Erstelle dein erstes!</Text>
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
});