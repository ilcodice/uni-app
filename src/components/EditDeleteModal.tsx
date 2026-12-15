import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

type Props = {
  visible: boolean;
  title: string;          // مثلاً: "Semester bearbeiten"
  initialName: string;
  warning: string;        // نص تحذير الحذف
  onSave: (newName: string) => void;
  onDelete: () => void;
  onClose: () => void;
};

export default function EditDeleteModal({
  visible,
  title,
  initialName,
  warning,
  onSave,
  onDelete,
  onClose,
}: Props) {
  const [name, setName] = useState(initialName);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setName(initialName);
    setConfirming(false);
  }, [initialName, visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.box}>
          <Text style={styles.title}>{title}</Text>

          {!confirming ? (
            <>
              <TextInput style={styles.input} value={name} onChangeText={setName} />
              <Pressable
                style={styles.save}
                onPress={() => name.trim() && onSave(name.trim())}
              >
                <Text style={styles.saveText}>Speichern</Text>
              </Pressable>
              <Pressable style={styles.deleteOutline} onPress={() => setConfirming(true)}>
                <Text style={styles.deleteOutlineText}>Löschen</Text>
              </Pressable>
              <Pressable onPress={onClose}>
                <Text style={styles.cancel}>Abbrechen</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.warning}>{warning}</Text>
              <Pressable style={styles.deleteBtn} onPress={onDelete}>
                <Text style={styles.deleteText}>Ja, endgültig löschen</Text>
              </Pressable>
              <Pressable onPress={() => setConfirming(false)}>
                <Text style={styles.cancel}>Zurück</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  box: { width: '100%', maxWidth: 380, backgroundColor: '#fff', borderRadius: 16, padding: 20, gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16 },
  save: { backgroundColor: '#3b82f6', padding: 14, borderRadius: 8, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  deleteOutline: { padding: 14, borderRadius: 8, alignItems: 'center', borderWidth: 2, borderColor: '#c0392b' },
  deleteOutlineText: { color: '#c0392b', fontWeight: '600', fontSize: 16 },
  deleteBtn: { backgroundColor: '#c0392b', padding: 14, borderRadius: 8, alignItems: 'center' },
  deleteText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  warning: { color: '#444', fontSize: 15 },
  cancel: { textAlign: 'center', color: '#666', fontWeight: '600', marginTop: 4 },
});