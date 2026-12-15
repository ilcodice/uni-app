import { supabase } from '@/lib/supabase';

type Level = 'semester' | 'module' | 'subject';

// بيجمع كل مسارات الملفات تحت الفصل/المودل/المادة وبيحذفها من Storage
export async function deleteStorageFiles(level: Level, id: string) {
  let subjectIds: string[] = [];

  if (level === 'subject') {
    subjectIds = [id];
  } else {
    let moduleIds: string[] = [id];
    if (level === 'semester') {
      const mods = await supabase.from('modules').select('id').eq('semester_id', id);
      moduleIds = (mods.data ?? []).map((m) => m.id);
    }
    if (moduleIds.length === 0) return;
    const subs = await supabase.from('subjects').select('id').in('module_id', moduleIds);
    subjectIds = (subs.data ?? []).map((s) => s.id);
  }

  if (subjectIds.length === 0) return;

  const items = await supabase
    .from('items')
    .select('storage_path')
    .in('subject_id', subjectIds)
    .not('storage_path', 'is', null);

  const paths = (items.data ?? []).map((i) => i.storage_path as string);
  if (paths.length > 0) {
    await supabase.storage.from('files').remove(paths);
  }
}