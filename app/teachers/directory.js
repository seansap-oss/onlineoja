import { supabaseRequest, teacherPilotEnabled } from '../supabase-request';

export async function publishedTeachers({ slug, signal } = {}) {
  if (!teacherPilotEnabled) return [];
  const query = new URLSearchParams({ select: 'slug,profile', order: 'published_at.desc', limit: slug ? '1' : '60' });
  if (slug) query.set('slug', `eq.${slug}`);
  const rows = await supabaseRequest(`/rest/v1/teacher_public_profiles?${query}`, { signal });
  return rows.map(({ slug, profile }) => ({
    slug, name: profile.name, title: profile.subject, subject: profile.category,
    languages: profile.languages.split(/[,/]/).map(language => language.trim()).filter(Boolean),
    level: profile.level, group: profile.rate === '' ? null : Number(profile.rate),
    individual: profile.individual === '' ? null : Number(profile.individual),
    cadence: profile.schedule, summary: profile.bio, bio: profile.bio, lesson: profile.lesson, published: true
  }));
}
