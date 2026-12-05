import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream } from 'pdf-lib';
import { verifiedAttendeeIds } from '../app/api/lesson-followup/attendance/provider.js';
import { watermarkPdf } from '../app/api/lesson-followup/pdf/watermark.js';

test('100ms attendance requires the assigned teacher and overlapping time in the expected class', () => {
  const providerId = '63172c2d3e3d9fdb008322e1';
  const teacher = 'c1000000-0000-4000-8000-000000000001';
  const attended = 'c1000000-0000-4000-8000-000000000002';
  const beforeTeacher = 'c1000000-0000-4000-8000-000000000003';
  const target = { room_id: 'expected-room', teacher_id: teacher, starts_at: '2026-12-06T10:00:00Z', ends_at: '2026-12-06T11:00:00Z' };
  function peer(userId, start, end) {
    return { session_id: providerId, user_id: userId, joined_at: `2026-12-06T${start}Z`, left_at: `2026-12-06T${end}Z` };
  }
  const session = {
    id: providerId, room_id: target.room_id, active: false, created_at: '2026-12-06T09:58:00Z',
    peers: {
      host: peer(teacher, '10:15:00', '10:50:00'),
      attendee: peer(attended, '10:17:00', '10:20:00'),
      reconnect: peer(attended, '10:25:00', '10:32:00'),
      leftEarly: peer(beforeTeacher, '09:58:00', '10:11:00')
    }
  };
  assert.deepEqual(verifiedAttendeeIds(session, providerId, target), [attended]);
  assert.throws(() => verifiedAttendeeIds({ ...session, room_id: 'different-room' }, providerId, target), /outside/);
  assert.throws(() => verifiedAttendeeIds({ ...session, active: true }, providerId, target), /incomplete/);
  assert.throws(() => verifiedAttendeeIds({ ...session, peers: { attendee: session.peers.attendee } }, providerId, target), /teacher/);
});

test('the PDF watermark is added to every page without modifying the source', async () => {
  const original = await PDFDocument.create();
  original.addPage([400, 600]).drawText('Page one');
  original.addPage([400, 600]).drawText('Page two');
  const bytes = await original.save();
  const code = 'a19bc78f3d20';
  const marker = Buffer.from(`OnlineOja | Copy ${code.toUpperCase()}`).toString('hex');
  const output = await PDFDocument.load(await watermarkPdf(bytes, code));
  assert.equal(output.getPageCount(), 2);
  function pageCommands(document, page) {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray() : [contents];
    return streams.map(ref => document.context.lookup(ref))
      .filter(stream => stream instanceof PDFRawStream)
      .map(stream => Buffer.from(decodePDFRawStream(stream).decode()).toString('utf8').toLowerCase()).join('\n');
  }
  assert.ok(output.getPages().every(page => pageCommands(output, page).includes(marker)));
  const pristine = await PDFDocument.load(bytes);
  assert.ok(pristine.getPages().every(page => !pageCommands(pristine, page).includes(marker)));
  await assert.rejects(watermarkPdf(bytes, 'learner@example.test'), /Invalid PDF reference/);
});
