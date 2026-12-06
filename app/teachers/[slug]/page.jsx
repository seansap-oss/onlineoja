import { notFound } from 'next/navigation';
import { findTeacher, teachers } from '../examples';
import { publishedTeachers } from '../directory';
import { followupPilotEnabled, lessonPilotEnabled, supabaseRequest } from '../../supabase-request';
import ProfileView from '../profile-view';

async function loadTeacher(slug) {
  if (!/^t-[a-f0-9]{32}$/.test(slug)) return findTeacher(slug);
  return (await publishedTeachers({ slug }))[0];
}

export function generateStaticParams() {
  return teachers.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }) {
  const teacher = await loadTeacher((await params).slug);
  return { title: teacher ? `${teacher.name} · ${teacher.published ? 'Teacher profile' : 'Sample teacher profile'} | OnlineOja` : 'Teacher profile | OnlineOja' };
}

export default async function TeacherProfile({ params }) {
  const teacher = await loadTeacher((await params).slug);
  if (!teacher) notFound();
  const [reviews, slots] = await Promise.all([
    teacher.published && followupPilotEnabled ? supabaseRequest(
      `/rest/v1/teacher_verified_reviews?select=id,rating,comments&teacher_slug=eq.${teacher.slug}&order=published_at.desc&limit=12`
    ).catch(() => null) : [],
    teacher.published && lessonPilotEnabled ? supabaseRequest('/rest/v1/pilot_sessions?' + new URLSearchParams({
      select: 'id,starts_at', teacher_slug: 'eq.' + teacher.slug, cancelled_at: 'is.null',
      starts_at: 'gte.' + new Date().toISOString(), order: 'starts_at.asc', limit: '6'
    })).catch(() => null) : []
  ]);
  return <ProfileView source={teacher} reviews={reviews} slots={slots} />;
}
