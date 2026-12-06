'use client';

import { useEffect, useState } from 'react';
import { supabaseRequest } from '../supabase-request';

const path = '/rest/v1/teacher_plan_catalog';
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const numbers = [
  ['monthly_rupees', 'Monthly price (₹)', 0, 1000000],
  ['daily_classes', 'Daily class limit', 1, 24],
  ['lesson_minutes', 'Minutes per lesson', 5, 120],
  ['class_capacity', 'Learners per class', 1, 10]
];

function PlanForm({ plan, token }) {
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  async function save(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(numbers.map(([key]) => [key, Number(form.get(key))]));
    body.title = form.get('title').trim();
    body.description = form.get('description').trim();
    setSaving(true); setStatus('');
    try {
      const rows = await supabaseRequest(path + '?code=eq.' + plan.code, {
        method: 'PATCH', prefer: 'return=representation', token, body
      });
      if (rows?.length !== 1) throw new Error();
      setStatus('Plan updated.');
    } catch { setStatus('Could not save this plan. Check your access and values.'); }
    finally { setSaving(false); }
  }
  return <form className="card" onSubmit={save}>
    <label>Plan name<input name="title" defaultValue={plan.title} required maxLength={90} /></label>
    <div className="metrics">{numbers.map(([key,label,min,max]) => <label key={key}>{label}
      <input type="number" name={key} min={min} max={max} defaultValue={plan[key]} required /></label>)}</div>
    <label>Description<textarea name="description" defaultValue={plan.description} required maxLength={1000} /></label>
    <button className="primary" disabled={saving}>Save plan</button>
    {status && <p role="status">{status}</p>}
  </form>;
}

export default function Plans({ token, edit = false }) {
  const [plans, setPlans] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    supabaseRequest(path + '?select=*&order=sort_order.asc', { token, signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setPlans(rows); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [token]);
  return <section className="directory">
    <h2>Teacher plans</h2>
    {edit && <p>Changes update the plan catalogue. No teacher is charged when you edit a price.</p>}
    {error ? <p role="status">Could not load plans.</p> : !plans ? <p role="status">Loading plans…</p> : !plans.length ?
      <p>No plans are available for this account.</p> : <div className="guide-grid">{plans.map(plan =>
        edit ? <PlanForm key={plan.code} plan={plan} token={token} /> : <article className="card" key={plan.code}>
          <h3>{plan.title}</h3><p><strong>{money.format(plan.monthly_rupees)} / month</strong></p>
          <p>{plan.daily_classes} per day · {plan.lesson_minutes} min · up to {plan.class_capacity} learners</p>
          <p>{plan.description}</p>
        </article>)}</div>}
  </section>;
}
