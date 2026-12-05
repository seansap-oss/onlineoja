'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useSchoolSession } from '../session';
import { lessonPilotEnabled, requestPilotEnabled, supabaseRequest, testCheckoutEnabled } from '../supabase-request';

const levels = ['Classes 1–5', 'Classes 6–8', 'Classes 9–12', 'Beginner', 'Other'];
const times = ['Weekday mornings', 'Weekday afternoons', 'Weekday evenings', 'Weekends', 'Flexible'];
const empty = { subject: '', lesson_format: 'group', level: levels[0], language: 'Manipuri', preferred_time: 'Flexible', budget_rupees: '', notes: '' };
const contactPattern = /@|https?:\/\/|www\.|[0-9]{7,}/i;
const labelFor = format => format === 'group' ? 'Group' : '1-to-1';
const rowStatus = { open: 'Open', matched: 'Offer accepted', closed: 'Closed', pending: 'Awaiting reply', accepted: 'Accepted', not_selected: 'Not selected' };

export default function LearningRequests() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [tab, setTab] = useState('family');
  return <main className="market-main">
    <Link className="back-link" href="/">← Explore classes</Link>
    <p className="eyebrow">OnlineOja marketplace</p><h1>Post a learning need</h1>
    <p className="intro">Tell approved teachers what you’d like to learn. Compare offers for your subject, preferred language, and schedule.</p>
    {!requestPilotEnabled ? <p>The request pilot is being set up. <Link href="/">Browse the teacher examples.</Link></p> :
      !token ? <Link className="primary action-link" href="/account">Sign in to continue</Link> : <>
        <div className="chips" aria-label="Request board views">
          <button aria-pressed={tab === 'family'} onClick={() => setTab('family')}>My requests</button>
          <button aria-pressed={tab === 'teacher'} onClick={() => setTab('teacher')}>Find teaching requests</button>
        </div>
        {tab === 'family' ? <FamilyRequests key={token} token={token} /> : <TeacherRequests key={token} token={token} />}
      </>}
  </main>;
}

function FamilyRequests({ token }) {
  const [draft, setDraft] = useState(empty);
  const [needs, setNeeds] = useState([]);
  const [offers, setOffers] = useState([]);
  const [working, setWorking] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const requestId = useRef(null);

  async function read(signal) {
    const opts = { token, signal };
    return Promise.all([
      supabaseRequest('/rest/v1/learning_requests?select=id,subject,lesson_format,level,language,preferred_time,notes,budget_rupees,status&order=created_at.desc&limit=40', opts),
      supabaseRequest('/rest/v1/learning_offers?select=id,request_id,teacher_slug,teacher_name,amount_rupees,proposal,status&order=created_at.asc', opts)
    ]);
  }

  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then(([requests, received]) => {
      if (!controller.signal.aborted) { setNeeds(requests); setOffers(received); setLoaded(true); }
    }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load your requests. Refresh and try again.'); });
    return () => controller.abort();
  }, [token]);

  function change(event) {
    const { name, value } = event.target;
    setDraft(previous => ({ ...previous, [name]: value }));
  }

  async function post(event) {
    event.preventDefault();
    if (working || !loaded) return;
    const subject = draft.subject.trim();
    const notes = draft.notes.trim();
    if (subject.length < 2 || contactPattern.test(`${subject} ${notes}`)) {
      setNotice('Add a subject and remove contact details or links.'); return;
    }
    setWorking(true); setNotice('');
    requestId.current ||= crypto.randomUUID();
    try {
      await supabaseRequest('/rest/v1/learning_requests?on_conflict=id', {
        method: 'POST', token, prefer: 'resolution=ignore-duplicates',
        body: { ...draft, id: requestId.current, subject, notes, budget_rupees: Number(draft.budget_rupees) }
      });
      setDraft(empty);
      requestId.current = null;
      setNotice('Your learning need is open for approved teachers.');
      const [requests, received] = await read().catch(() => {
        setNotice('Request posted. Reload the page to see it in your list.');
        return [needs, offers];
      });
      setNeeds(requests); setOffers(received);
    } catch {
      setNotice('Could not post this request. Check that staff linked your guardian account, then try again.');
    } finally { setWorking(false); }
  }

  async function resolve(needId, offerId) {
    if (working) return;
    setWorking(true); setNotice('');
    try {
      await supabaseRequest('/rest/v1/rpc/resolve_learning_request', {
        method: 'POST', token, body: { need_id: needId, picked_offer: offerId }
      });
      setNotice(offerId ? 'Offer accepted. No lesson has been booked or charged.' : 'Request closed.');
      const [requests, received] = await read().catch(() => {
        setNotice('Your decision was saved. Reload the page to refresh the offers.');
        return [
          needs.map(need => need.id === needId ? { ...need, status: offerId ? 'matched' : 'closed' } : need),
          offers.map(offer => offer.request_id === needId ? { ...offer, status: offer.id === offerId ? 'accepted' : 'not_selected' } : offer)
        ];
      });
      setNeeds(requests); setOffers(received);
    } catch { setNotice('Could not update this request. Reload to check its current status.'); }
    finally { setWorking(false); }
  }

  return <div className="teacher-layout requests-grid">
    <form className="card" onSubmit={post}>
      <h2>New learning need</h2>
      <p className="small-note">Approved teachers can read the request. Leave out names, phone numbers, school names, and addresses.</p>
      <label>Subject<input required minLength={2} maxLength={100} name="subject" value={draft.subject} onChange={change} placeholder="Example: Class 7 maths" /></label>
      <div className="metrics">
        <label>Level<select name="level" value={draft.level} onChange={change}>{levels.map(level => <option key={level}>{level}</option>)}</select></label>
        <label>Lesson type<select name="lesson_format" value={draft.lesson_format} onChange={change}><option value="group">Group</option><option value="individual">1-to-1</option></select></label>
        <label>Teaching language<select name="language" value={draft.language} onChange={change}>{['Manipuri','English','Hindi','Any'].map(language => <option key={language}>{language}</option>)}</select></label>
        <label>Preferred time (IST)<select name="preferred_time" value={draft.preferred_time} onChange={change}>{times.map(time => <option key={time}>{time}</option>)}</select></label>
      </div>
      <label>Budget per learner per class (₹)<input required type="number" min="0" max="99999" name="budget_rupees" value={draft.budget_rupees} onChange={change} /></label>
      <label>Learning goal<textarea name="notes" maxLength={500} value={draft.notes} onChange={change} placeholder="Example: Build confidence adding and comparing fractions." /></label>
      <button className="primary" disabled={working || !loaded}>Post request</button>
      {notice && <p className="draft-feedback" role="status">{notice}</p>}
    </form>
    <section className="history" aria-label="Requests and received offers">
      <h2>Requests and offers</h2>
      {loaded && !needs.length && <p>No requests yet.</p>}
      {needs.map(need => <article className="card" key={need.id}>
        <span className="sample-label">{rowStatus[need.status]}</span>
        <h3>{need.subject}</h3><p>{labelFor(need.lesson_format)} · {need.language} · {need.preferred_time}</p>
        {offers.filter(offer => offer.request_id === need.id).map(offer => <div className="message history" key={offer.id}>
          <p><Link href={`/teachers/${offer.teacher_slug}`}>{offer.teacher_name}</Link> · ₹{offer.amount_rupees} per learner per class</p>
          <p className="remark">{offer.proposal}</p>
          {need.status === 'open' ? <button className="outline" disabled={working} onClick={() => resolve(need.id, offer.id)}>Accept this offer</button> :
            <div className="actions">
              <span>{rowStatus[offer.status]}</span>
              {offer.status === 'accepted' && lessonPilotEnabled && <Link className="outline action-link" href={`/pilot?need=${need.id}`}>View matched pilot class</Link>}
              {offer.status === 'accepted' && testCheckoutEnabled && offer.amount_rupees > 0 &&
                <Link className="outline action-link" href={`/test-checkout?offer=${offer.id}`}>Open test checkout</Link>}
            </div>}
        </div>)}
        {need.status === 'open' && <button className="quiet" disabled={working} onClick={() => resolve(need.id, null)}>Close request</button>}
      </article>)}
    </section>
  </div>;
}

function TeacherRequests({ token }) {
  const [needs, setNeeds] = useState([]);
  const [mine, setMine] = useState([]);
  const [selected, setSelected] = useState(null);
  const [amount, setAmount] = useState('');
  const [proposal, setProposal] = useState('');
  const [notice, setNotice] = useState('');
  const [working, setWorking] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function read(signal) {
    const opts = { method: 'POST', token, signal, body: {} };
    return Promise.all([
      supabaseRequest('/rest/v1/rpc/list_learning_needs', opts),
      supabaseRequest('/rest/v1/rpc/my_learning_offers', opts)
    ]);
  }
  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then(([requests, submitted]) => {
      if (!controller.signal.aborted) { setNeeds(requests); setMine(submitted); setLoaded(true); }
    }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load the teacher request board.'); });
    return () => controller.abort();
  }, [token]);

  async function send(event) {
    event.preventDefault();
    if (working || !selected) return;
    if (contactPattern.test(proposal)) { setNotice('Remove contact details and links before sending an offer.'); return; }
    setWorking(true); setNotice('');
    try {
      await supabaseRequest('/rest/v1/rpc/submit_learning_offer', {
        method: 'POST', token, body: { need_id: selected, amount: Number(amount), offer_text: proposal.trim() }
      });
      setNeeds(previous => previous.filter(need => need.id !== selected)); setSelected(null);
      setNotice('Offer sent for the guardian to review.');
      const [requests, submitted] = await read().catch(() => {
        setNotice('Offer sent. Reload to see its status in My offers.');
        return [needs.filter(need => need.id !== selected), mine];
      });
      setNeeds(requests); setMine(submitted);
    } catch { setNotice('Could not send the offer. Confirm your profile supports this lesson type and the request is still open.'); }
    finally { setWorking(false); }
  }

  return <div className="teacher-layout requests-grid">
    <section className="history" aria-label="Open learning needs">
      <h2>Open learning needs</h2>
      {loaded && !needs.length && <p>No available requests. Only approved teachers can see open requests.</p>}
      {notice && <p role="status">{notice}</p>}
      {needs.map(need => <article className="card" key={need.id}>
        <h3>{need.subject}</h3><p>{need.level} · {labelFor(need.lesson_format)} · {need.language}</p>
        <p>{need.preferred_time} (IST) · Budget ₹{need.budget_rupees} per learner per class</p>
        {need.notes && <p className="remark">{need.notes}</p>}
        {selected === need.id ? <form onSubmit={send}>
          <label>Price per learner per class (₹)<input required type="number" min="0" max="99999" value={amount} onChange={event => setAmount(event.target.value)} /></label>
          <label>Proposed schedule and lesson plan<textarea required minLength={5} maxLength={500} value={proposal} onChange={event => setProposal(event.target.value)} /></label>
          <div className="actions"><button className="primary" disabled={working}>Send offer</button><button type="button" disabled={working} onClick={() => setSelected(null)}>Cancel</button></div>
        </form> : <button className="outline" disabled={working} onClick={() => { setSelected(need.id); setAmount(''); setProposal(''); }}>Make an offer</button>}
      </article>)}
    </section>
    <aside className="card">
      <h2>My offers</h2>
      {loaded && !mine.length && <p>You have no offers yet.</p>}
      {mine.map(offer => <article key={offer.id} className="message history"><strong>{offer.request_subject}</strong><p>₹{offer.amount_rupees} · {rowStatus[offer.status]}</p></article>)}
    </aside>
  </div>;
}
