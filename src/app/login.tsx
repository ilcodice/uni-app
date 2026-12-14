import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '@/lib/supabase';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    setMessage('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMessage('Anmeldung fehlgeschlagen: ' + error.message);
    setBusy(false);
  }

  async function signUp() {
    setBusy(true);
    setMessage('');
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) {
      setMessage('Registrierung fehlgeschlagen: ' + error.message);
    } else if (!data.session) {
      setMessage('Bitte bestätige deine E-Mail-Adresse.');
    }
    setBusy(false);
  }

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>SmartUni</Text>
        <Text style={styles.subtitle}>Melde dich an, um fortzufahren</Text>

        <TextInput
          style={styles.input}
          placeholder="E-Mail"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={styles.input}
          placeholder="Passwort"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        {message !== '' && <Text style={styles.message}>{message}</Text>}

        <Pressable style={styles.primaryButton} onPress={signIn} disabled={busy}>
          <Text style={styles.primaryText}>Anmelden</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} onPress={signUp} disabled={busy}>
          <Text style={styles.secondaryText}>Registrieren</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f2f4f8', padding: 16 },
  card: { width: '100%', maxWidth: 400, backgroundColor: '#fff', borderRadius: 16, padding: 24, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  subtitle: { textAlign: 'center', color: '#666', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16 },
  message: { color: '#c0392b' },
  primaryButton: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  secondaryButton: { padding: 14, borderRadius: 8, alignItems: 'center', borderWidth: 1, borderColor: '#3b82f6' },
  secondaryText: { color: '#3b82f6', fontWeight: '600', fontSize: 16 },
});