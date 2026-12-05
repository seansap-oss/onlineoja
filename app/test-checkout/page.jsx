'use client';

import Link from 'next/link';
import Script from 'next/script';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../session';
import { supabaseRequest, testCheckoutEnabled } from '../supabase-request';

const orderQuery = '/rest/v1/test_checkout_orders?select=id,learner_id,status,amount_paise,provider_payment_id,created_at';
const rupees = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);

export default function TestCheckout() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [offerId, setOfferId] = useState('');
  const [learners, setLearners] = useState([]);
  const [learner, setLearner] = useState('');
  const [orders, setOrders] = useState([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!testCheckoutEnabled || !token) return;
    const id = new URLSearchParams(window.location.search).get('offer') || '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) { setNotice('Open test checkout from an accepted offer.'); return; }
    setOfferId(id);
    const controller = new AbortController();
    const opts = { token, signal: controller.signal };
    Promise.all([
      supabaseRequest('/rest/v1/learner_access?select=learner_id,learners(display_name)&role=eq.guardian', opts),
      supabaseRequest(`${orderQuery}&offer_id=eq.${id}`, opts)
    ]).then(([links, items]) => {
      if (!controller.signal.aborted) { setLearners(links); setLearner(links[0]?.learner_id || ''); setOrders(items); }
    }).catch(() => { if (!controller.signal.aborted) setNotice('Could not load the linked learners or test orders.'); });
    return () => controller.abort();
  }, [token]);

  async function refresh() {
    try {
      setOrders(await supabaseRequest(`${orderQuery}&offer_id=eq.${offerId}`, { token }));
    } catch { setNotice('Status could not be refreshed. Try again shortly.'); }
  }

  async function open(event) {
    event.preventDefault();
    if (!token || !learner || !ready || busy) return;
    setBusy(true); setNotice('');
    let checkoutOpen = false;
    try {
      const response = await fetch('/api/test-checkout', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ offerId, learnerId: learner })
      });
      const outcome = await response.json();
      if (!response.ok) { setNotice(outcome.error || 'Could not start test checkout.'); return; }
      if (!outcome.checkout) { setNotice('Test payment has already been recorded.'); await refresh(); return; }
      if (!outcome.checkout.key.startsWith('rzp_test_') || typeof window.Razorpay !== 'function') {
        setNotice('The test payment form could not be opened.'); return;
      }
      const checkout = new window.Razorpay({
        ...outcome.checkout, name: 'OnlineOja Test', description: 'Simulated checkout for an accepted offer',
        handler() {
          setNotice('Checkout returned. The signed provider webhook confirms the result.');
          void refresh();
          setBusy(false);
        },
        modal: { ondismiss() { setBusy(false); } }
      });
      checkout.open();
      checkoutOpen = true;
      await refresh();
      return;
    } catch { setNotice('Could not open test checkout. Try again.'); }
    finally { if (!checkoutOpen) setBusy(false); }
  }

  return <main className="market-main account-screen">
    <Link className="back-link" href="/requests">← Learning requests</Link>
    <p className="eyebrow">Razorpay test mode</p><h1>Test checkout</h1>
    {!testCheckoutEnabled ? <p>Test checkout is being set up.</p> : !session ? <Link href="/account">Sign in as the requesting guardian</Link> : <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" onReady={() => setReady(true)}
        onError={() => setNotice('Could not load the test checkout provider.')} />
      <p>Use provider test details. This exercise leaves lesson reservations and payouts unchanged.</p>
      {notice && <p role="status">{notice}</p>}
      {learners.length > 0 && <form className="card" onSubmit={open}>
        <label>Learner<select value={learner} onChange={event => setLearner(event.target.value)}>
          {learners.map(item => <option key={item.learner_id} value={item.learner_id}>{item.learners.display_name}</option>)}
        </select></label>
        <button className="primary" disabled={busy || !ready || !offerId}>Open test payment form</button>
      </form>}
      {orders.length > 0 && <section className="history"><h2>Test order status</h2>
        {orders.map(order => <article className="card" key={order.id}>
          <strong>{rupees(order.amount_paise)}</strong>
          <p>{{ draft: 'Draft', creating: 'Preparing provider order', ready: 'Waiting for verified capture', captured: 'Captured in test mode' }[order.status]}</p>
          {order.provider_payment_id && <small>{order.provider_payment_id}</small>}
        </article>)}
        <button className="outline" onClick={refresh}>Refresh status</button>
      </section>}
    </>}
  </main>;
}
