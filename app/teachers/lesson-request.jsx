'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function LessonRequest({ teacher }) {
  const [preview, setPreview] = useState(null);
  return <details className="profile-request" id="custom-lesson">
    <summary>Request a different time</summary>
    <p>Suggest a time and a budget for a 1-to-1 lesson. The teacher can propose a different price or time.</p>
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setPreview({ day: data.get('day'), time: data.get('time'), budget: data.get('budget') });
    }}>
      <div className="metrics">
        <label>Preferred day<select name="day" required defaultValue="">
          <option disabled value="">Choose day</option>{['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].map(day =>
            <option key={day}>{day}</option>)}
        </select></label>
        <label>Time (IST)<input name="time" type="time" required /></label>
      </div>
      <label>Budget per class (₹)<input type="number" name="budget" min="0" max="99999" required /></label>
      <button className="primary" type="submit">Preview request</button>
    </form>
    {preview && <div className="message" role="status">
      <strong>{preview.day} · {preview.time} IST · ₹{preview.budget} per class</strong>
      <p>{teacher.published ? 'This preview stays on this page. Use the Requests board if you’d like offers from approved teachers.' :
        'This is a fictional teacher. Your request has not been sent.'}</p>
      {teacher.published && <Link href="/requests">Open Requests board →</Link>}
    </div>}
  </details>;
}
