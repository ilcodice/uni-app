import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';

type Section = 'pruefung' | 'teilnahme';
type Subject = { id: string; name: string; module_id: string };
type Item = {
  id: string;
  section: string;
  type: 'text' | 'image' | 'pdf';
  text_content: string | null;
  storage_path: string | null;
  file_name: string | null;
};

const TITLES: Record<Section, string> = {
  pruefung: 'Prüfung',
  teilnahme: 'Teilnahmeleistung',
};

export default function SubjectScreen() {
  const { id, section: sectionParam } = useLocalSearchParams<{ id: string; section?: string }>();
  const router = useRouter();
  const { session } = useAuth();

  const [section, setSection] = useState<Section>(
    sectionParam === 'teilnahme' ? 'teilnahme' : 'pruefung'
  );
  const [subject, setSubject] = useState<Subject | null>(null);
  const [color, setColor] = useState('#3b82f6');
  const [items, setItems] = useState<Item[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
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
      .select('color')
      .eq('id', sub.data.module_id)
      .single();
    if (mod.data) setColor(mod.data.color);

    const res = await supabase
      .from('items')
      .select('*')
      .eq('subject_id', id)
      .eq('section', section)
      .order('created_at', { ascending: true });
    if (res.error) {
      setError(res.error.message);
      return;
    }
    const list: Item[] = res.data ?? [];
    setItems(list);

    // روابط مؤقتة لعرض/فتح الملفات (ساعة واحدة)
    const map: Record<string, string> = {};
    for (const it of list) {
      if (it.storage_path) {
        const signed = await supabase.storage.from('files').createSignedUrl(it.storage_path, 3600);
        if (signed.data) map[it.id] = signed.data.signedUrl;
      }
    }
    setUrls(map);
  }, [id, section]);

  useEffect(() => {
    load();
  }, [load]);

  async function saveText() {
    if (!text.trim()) return;
    setError('');
    const { error } = await supabase
      .from('items')
      .insert({ subject_id: id, section, type: 'text', text_content: text.trim() });
    if (error) {
      setError(error.message);
      return;
    }
    setText('');
    load();
  }

  async function uploadFile() {
    setError('');
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'image/*'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;

    const asset = picked.assets[0];
    const mime = asset.mimeType ?? 'application/octet-stream';
    const isPdf = mime === 'application/pdf';
    const isImage = mime.startsWith('image/');
    if (!isPdf && !isImage) {
      setError('Nur PDF oder Bilder sind erlaubt.');
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(asset.uri);
      const data = await response.arrayBuffer();
      const safeName = asset.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${session!.user.id}/${id}/${Date.now()}-${safeName}`;

      const up = await supabase.storage.from('files').upload(path, data, { contentType: mime });
      if (up.error) throw up.error;

      const ins = await supabase.from('items').insert({
        subject_id: id,
        section,
        type: isPdf ? 'pdf' : 'image',
        storage_path: path,
        file_name: asset.name,
      });
      if (ins.error) throw ins.error;
      load();
    } catch (e: any) {
      setError('Upload fehlgeschlagen: ' + (e?.message ?? 'Unbekannter Fehler'));
    }
    setBusy(false);
  }

  async function deleteItem(it: Item) {
    if (it.storage_path) {
      await supabase.storage.from('files').remove([it.storage_path]);
    }
    const { error } = await supabase.from('items').delete().eq('id', it.id);
    if (error) setError(error.message);
    load();
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable
        onPress={() =>
          subject ? router.replace(`/moodle/${subject.module_id}`) : router.replace('/')
        }
      >
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>

      <View style={[styles.header, { backgroundColor: color }]}>
        <Text style={styles.headerTitle}>{subject?.name ?? '...'}</Text>
      </View>

      <View style={styles.tabs}>
        {(['pruefung', 'teilnahme'] as Section[]).map((s) => (
          <Pressable
            key={s}
            style={[styles.tab, section === s && { backgroundColor: color }]}
            onPress={() => setSection(s)}
          >
            <Text style={[styles.tabText, section === s && { color: '#fff' }]}>{TITLES[s]}</Text>
          </Pressable>
        ))}
      </View>

      {error !== '' && <Text style={styles.error}>{error}</Text>}

      {items.map((it) => (
        <View key={it.id} style={styles.item}>
          {it.type === 'text' && <Text style={styles.itemText}>{it.text_content}</Text>}

          {it.type === 'image' && (
            <>
              {urls[it.id] && (
                <Image source={{ uri: urls[it.id] }} style={styles.image} resizeMode="contain" />
              )}
              <Text style={styles.fileName}>{it.file_name}</Text>
            </>
          )}

          {it.type === 'pdf' && (
            <Pressable onPress={() => urls[it.id] && Linking.openURL(urls[it.id])}>
              <Text style={styles.pdf}>📄 {it.file_name}</Text>
              <Text style={styles.open}>Öffnen</Text>
            </Pressable>
          )}

          <Pressable onPress={() => deleteItem(it)}>
            <Text style={styles.delete}>Löschen</Text>
          </Pressable>
        </View>
      ))}

      {items.length === 0 && <Text style={styles.empty}>Noch keine Einträge.</Text>}

      <View style={styles.form}>
        <Text style={styles.formTitle}>Notiz hinzufügen</Text>
        <TextInput
          style={[styles.input, { minHeight: 90 }]}
          placeholder="Text eingeben..."
          multiline
          value={text}
          onChangeText={setText}
        />
        <Pressable style={[styles.button, { backgroundColor: color }]} onPress={saveText}>
          <Text style={styles.buttonText}>Text speichern</Text>
        </Pressable>
        <Pressable
          style={[styles.buttonOutline, { borderColor: color }]}
          onPress={uploadFile}
          disabled={busy}
        >
          <Text style={[styles.buttonOutlineText, { color }]}>
            {busy ? 'Lädt hoch...' : 'PDF / Bild hochladen'}
          </Text>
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
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, padding: 12, borderRadius: 10, backgroundColor: '#e5e7eb', alignItems: 'center' },
  tabText: { fontWeight: '700', color: '#374151' },
  error: { color: '#c0392b' },
  item: { backgroundColor: '#fff', padding: 14, borderRadius: 12, gap: 8 },
  itemText: { fontSize: 16 },
  image: { width: '100%', height: 220, borderRadius: 8 },
  fileName: { color: '#666' },
  pdf: { fontSize: 16, fontWeight: '600' },
  open: { color: '#3b82f6', fontWeight: '600' },
  delete: { color: '#c0392b', fontWeight: '600' },
  empty: { textAlign: 'center', color: '#888', marginVertical: 10 },
  form: { backgroundColor: '#fff', padding: 16, borderRadius: 12, gap: 12, marginTop: 12 },
  formTitle: { fontSize: 18, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16, textAlignVertical: 'top' },
  button: { padding: 14, borderRadius: 8, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  buttonOutline: { padding: 14, borderRadius: 8, alignItems: 'center', borderWidth: 2 },
  buttonOutlineText: { fontWeight: '600', fontSize: 16 },
});