import { randomUUID } from 'node:crypto';
import { classIdPattern, followupConfiguration, pdfLimit, reply, rpc, supabase } from '../server.js';
import { watermarkPdf } from './watermark.js';

export const runtime = 'nodejs';

const objectPath = path => `/storage/v1/object/lesson-pdfs/${path}`;

export async function POST(request) {
  const config = followupConfiguration();
  if (!config) return reply({ error: 'Lesson material uploads are being set up.' }, 503);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Sign in to upload material.' }, 401);
  if (Number(request.headers.get('Content-Length')) > pdfLimit + 65536) return reply({ error: 'Choose a PDF under 3 MB.' }, 413);
  const form = await request.formData().catch(() => null);
  const classId = form?.get('classId');
  const file = form?.get('file');
  if (typeof classId !== 'string' || !classIdPattern.test(classId) || !(file instanceof Blob)
    || file.type !== 'application/pdf' || !file.size || file.size > pdfLimit) {
    return reply({ error: 'Choose a class and a PDF under 3 MB.' }, 400);
  }
  let bytes;
  try {
    if (!await rpc(config, 'can_manage_lesson_pdf', { class_id: classId }, authorization)) {
      return reply({ error: 'Only the assigned teacher or staff can publish material.' }, 403);
    }
    bytes = new Uint8Array(await file.arrayBuffer());
    await watermarkPdf(bytes, '000000000000');
  } catch { return reply({ error: 'The upload could not be verified. Use a readable PDF with one to 30 pages.' }, 400); }
  const path = `${classId}/${randomUUID()}.pdf`;
  try {
    const uploaded = await supabase(config, objectPath(path), { method: 'POST', body: bytes, contentType: 'application/pdf' });
    if (!uploaded.ok) throw new Error('Upload failed.');
    await rpc(config, 'publish_lesson_pdf', { class_id: classId, object_key: path }, authorization);
    return reply({ published: true });
  } catch { return reply({ error: 'Could not publish this PDF. Try again.' }, 502); }
}

export async function GET(request) {
  const config = followupConfiguration();
  if (!config) return reply({ error: 'Lesson material downloads are being set up.' }, 503);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Sign in to download material.' }, 401);
  const classId = new URL(request.url).searchParams.get('classId') || '';
  if (!classIdPattern.test(classId)) return reply({ error: 'Choose a valid lesson.' }, 400);
  try {
    const material = await rpc(config, 'lesson_pdf_download', { class_id: classId }, authorization);
    if (!material?.object_path) return reply({ error: 'This lesson PDF is unavailable for your account.' }, 403);
    const [folder, file, extra] = material.object_path.split('/');
    if (folder !== classId || extra || !file?.endsWith('.pdf') || !classIdPattern.test(file.slice(0, -4))) {
      return reply({ error: 'The lesson file reference is invalid.' }, 500);
    }
    const original = await supabase(config, `/storage/v1/object/authenticated/lesson-pdfs/${material.object_path}`, {
      contentType: 'application/pdf'
    });
    if (!original.ok || Number(original.headers.get('Content-Length')) > pdfLimit) throw new Error('PDF unavailable.');
    const bytes = new Uint8Array(await original.arrayBuffer());
    if (bytes.byteLength > pdfLimit) throw new Error('PDF is too large.');
    const marked = await watermarkPdf(bytes, material.watermark);
    if (marked.byteLength > 4 * 1024 * 1024) throw new Error('Watermarked file is too large.');
    return new Response(Buffer.from(marked), { headers: {
      'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="OnlineOja-lesson.pdf"',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
    } });
  } catch { return reply({ error: 'Could not prepare the watermarked lesson PDF.' }, 502); }
}
