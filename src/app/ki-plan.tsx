import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PALETTE } from '@/constants/colors';
import { supabase } from '@/lib/supabase';
import template from '@/data/soziale-arbeit-spo21.json';
import { importTemplate } from '@/lib/importTemplate';

type Unit = { name: string; uncertain: boolean };
type Mod = { nr: number; name: string; units: Unit[] };
type Sem = { number: number; modules: Mod[] };
type Plan = { semesters: Sem[] };

const FUNCTION_NAME = 'rapid-service'; // اسم الدالة عندك بـ Supabase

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

export default function KiPlanScreen() {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function pickAndAnalyze() {
    setError('');
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (picked.canceled) return;

    setBusy(true);
    setStatus('KI analysiert den Studienplan... (kann bis zu 1 Minute dauern)');
    try {
      const pdfBase64 = await fileToBase64(picked.assets[0].uri);
      const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, {
        body: { pdfBase64 },
      });
      if (error) {
        let msg = error.message;
        try {
          const body = await (error as any).context?.json();
          if (body?.error) msg = body.error;
        } catch {}
        throw new Error(msg);
      }
      if (!data?.semesters) throw new Error('Unerwartete Antwort der KI');
      setPlan(data as Plan);
    } catch (e: any) {
      setError('Analyse fehlgeschlagen: ' + (e?.message ?? 'Unbekannter Fehler'));
    }
    setStatus('');
    setBusy(false);
  }

  async function useTemplate() {
  setBusy(true);
  setError('');
  try {
    await importTemplate(template);
    router.replace('/');
  } catch (e: any) {
    setError('Vorlage konnte nicht geladen werden: ' + (e?.message ?? 'Unbekannter Fehler'));
    setBusy(false);
  }
}

  function removeUnit(si: number, mi: number, ui: number) {
    if (!plan) return;
    const copy: Plan = JSON.parse(JSON.stringify(plan));
    copy.semesters[si].modules[mi].units.splice(ui, 1);
    setPlan(copy);
  }

  function removeModule(si: number, mi: number) {
    if (!plan) return;
    const copy: Plan = JSON.parse(JSON.stringify(plan));
    copy.semesters[si].modules.splice(mi, 1);
    setPlan(copy);
  }

  async function confirm() {
    if (!plan) return;
    setBusy(true);
    setError('');
    try {
      const existing = await supabase.from('semesters').select('id', { count: 'exact', head: true });
      const offset = existing.count ?? 0;

      for (let si = 0; si < plan.semesters.length; si++) {
        const sem = plan.semesters[si];
        const semColor = PALETTE[si % PALETTE.length];

        const semRes = await supabase
          .from('semesters')
          .insert({ name: `Semester ${sem.number}`, color: semColor, position: offset + si })
          .select('id')
          .single();
        if (semRes.error) throw semRes.error;

        if (sem.modules.length === 0) continue;

        const modRows = sem.modules.map((m, mi) => ({
          semester_id: semRes.data.id,
          name: `Modul ${m.nr}: ${m.name}`,
          color: PALETTE[(si + mi + 1) % PALETTE.length],
          position: mi,
        }));
        const modRes = await supabase.from('modules').insert(modRows).select('id, position');
        if (modRes.error) throw modRes.error;

        const subRows: { module_id: string; name: string; position: number }[] = [];
        for (const created of modRes.data ?? []) {
          const m = sem.modules[created.position];
          m.units.forEach((u, ui) =>
            subRows.push({ module_id: created.id, name: u.name, position: ui })
          );
        }
        if (subRows.length > 0) {
          const subRes = await supabase.from('subjects').insert(subRows);
          if (subRes.error) throw subRes.error;
        }
      }
      router.replace('/');
    } catch (e: any) {
      setError('Speichern fehlgeschlagen: ' + (e?.message ?? 'Unbekannter Fehler'));
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Pressable onPress={() => router.replace('/')}>
        <Text style={styles.back}>← Zurück</Text>
      </Pressable>
      <Text style={styles.title}>KI-Plan erstellen</Text>

      {error !== '' && <Text style={styles.error}>{error}</Text>}
      {status !== '' && <Text style={styles.status}>{status}</Text>}

      {!plan && (
        <>
        <Pressable style={styles.template} onPress={useTemplate} disabled={busy}>
  <Text style={styles.primaryText}>
    {busy ? 'Bitte warten...' : '📚 Vorlage: Soziale Arbeit B.A. (SPO 2021)'}
  </Text>
</Pressable>
<Text style={styles.hint}>Oder lade einen anderen Studienplan als PDF hoch (KI):</Text>
          <Text style={styles.hint}>
            Lade deinen Studienplan (PDF) hoch. Die KI erstellt daraus Semester, Module und Fächer.
            Du siehst vorher eine Vorschau.
          </Text>
          <Pressable style={styles.primary} onPress={pickAndAnalyze} disabled={busy}>
            <Text style={styles.primaryText}>{busy ? 'Bitte warten...' : 'PDF auswählen'}</Text>
          </Pressable>
        </>
      )}

      {plan && (
        <>
          <Text style={styles.hint}>
            Prüfe die Vorschau. ⚠️ = die KI war unsicher. Mit ✕ kannst du Einträge entfernen.
          </Text>

          {plan.semesters.map((sem, si) => (
            <View key={sem.number} style={styles.semBox}>
              <Text style={[styles.semTitle, { backgroundColor: PALETTE[si % PALETTE.length] }]}>
                Semester {sem.number}
              </Text>
              {sem.modules.map((m, mi) => (
                <View key={`${m.nr}-${mi}`} style={styles.modBox}>
                  <View style={styles.row}>
                    <Text style={styles.modTitle}>
                      Modul {m.nr}: {m.name}
                    </Text>
                    <Pressable onPress={() => removeModule(si, mi)}>
                      <Text style={styles.x}>✕</Text>
                    </Pressable>
                  </View>
                  {m.units.map((u, ui) => (
                    <View key={ui} style={styles.row}>
                      <Text style={styles.unit}>
                        {u.uncertain ? '⚠️ ' : '• '}
                        {u.name}
                      </Text>
                      <Pressable onPress={() => removeUnit(si, mi, ui)}>
                        <Text style={styles.x}>✕</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ))}

          <Pressable style={styles.primary} onPress={confirm} disabled={busy}>
            <Text style={styles.primaryText}>{busy ? 'Speichert...' : 'Bestätigen und speichern'}</Text>
          </Pressable>
          <Pressable onPress={() => setPlan(null)} disabled={busy}>
            <Text style={styles.cancel}>Verwerfen</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 12, maxWidth: 700, width: '100%', alignSelf: 'center' },
  back: { color: '#3b82f6', fontWeight: '600', fontSize: 16 },
  title: { fontSize: 28, fontWeight: '700' },
  hint: { color: '#555', fontSize: 15 },
  error: { color: '#c0392b' },
  status: { color: '#3b82f6', fontWeight: '600' },
  primary: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  cancel: { textAlign: 'center', color: '#666', fontWeight: '600' },
  semBox: { backgroundColor: '#fff', borderRadius: 12, overflow: 'hidden' },
  semTitle: { color: '#fff', fontSize: 18, fontWeight: '700', padding: 12 },
  modBox: { padding: 12, gap: 6, borderBottomWidth: 1, borderBottomColor: '#eee' },
  modTitle: { fontWeight: '700', flexShrink: 1 },
  unit: { flexShrink: 1, color: '#333' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  x: { color: '#c0392b', fontWeight: '700', paddingHorizontal: 6 },
  template: { backgroundColor: '#10b981', padding: 14, borderRadius: 8, alignItems: 'center' },
});