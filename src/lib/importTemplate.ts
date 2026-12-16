import { PALETTE } from '@/constants/colors';
import { supabase } from '@/lib/supabase';

export type Template = {
  semesters: { name: string; modules: { name: string; subjects: { name: string }[] }[] }[];
};

export async function importTemplate(t: Template) {
  const existing = await supabase.from('semesters').select('id', { count: 'exact', head: true });
  const offset = existing.count ?? 0;

  for (let si = 0; si < t.semesters.length; si++) {
    const sem = t.semesters[si];

    const semRes = await supabase
      .from('semesters')
      .insert({ name: sem.name, color: PALETTE[si % PALETTE.length], position: offset + si })
      .select('id')
      .single();
    if (semRes.error) throw semRes.error;
    if (sem.modules.length === 0) continue;

    const modRes = await supabase
      .from('modules')
      .insert(
        sem.modules.map((m, mi) => ({
          semester_id: semRes.data.id,
          name: m.name,
          color: PALETTE[(si + mi + 1) % PALETTE.length],
          position: mi,
        }))
      )
      .select('id, position');
    if (modRes.error) throw modRes.error;

    const subRows: { module_id: string; name: string; position: number }[] = [];
    for (const created of modRes.data ?? []) {
      sem.modules[created.position].subjects.forEach((u, ui) =>
        subRows.push({ module_id: created.id, name: u.name, position: ui })
      );
    }
    if (subRows.length > 0) {
      const subRes = await supabase.from('subjects').insert(subRows);
      if (subRes.error) throw subRes.error;
    }
  }
}