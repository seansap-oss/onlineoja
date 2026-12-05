'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useSchoolSession } from '../../session';
import { supabaseRequest, testCheckoutEnabled } from '../../supabase-request';

const rupees = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);

export default function TestLedger() {
  const { session } = useSchoolSession();
  const token = session?.access_token;
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('');
  const [providerOrders, setProviderOrders] = useState({});
  const [working, setWorking] = useState(null);
  const ledgerPath = '/rest/v1/test_checkout_orders?select=id,amount_paise,status,provider_order_id,provider_payment_id,created_at&order=created_at.desc&limit=50';
  useEffect(() => {
    if (!testCheckoutEnabled || !token) return;
    const controller = new AbortController();
    const opts = { token, signal: controller.signal };
    supabaseRequest('/rest/v1/teacher_profile_reviewers?select=user_id&limit=1', opts)
      .then(async staff => {
        if (controller.signal.aborted) return;
        if (!staff.length) { setStatus('This account has no staff access.'); return; }
        const result = await supabaseRequest(ledgerPath, opts);
        if (!controller.signal.aborted) { setRows(result); setStatus(result.length ? '' : 'No test orders yet.'); }
      }).catch(() => { if (!controller.signal.aborted) setStatus('Could not load the test payment ledger.'); });
    return () => controller.abort();
  }, [token]);

  async function reconcile(item) {
    if (!token || working) return;
    setWorking(item.id); setStatus('');
    try {
      const response = await fetch('/api/test-checkout/reconcile', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: item.id, providerOrder: providerOrders[item.id]?.trim() })
      });
      const result = await response.json();
      if (!response.ok) { setStatus(result.error || 'Could not reconcile the order.'); return; }
      setStatus(result.status === 'captured' ? 'Verified capture recorded in the test ledger.' : 'The verified test order is linked and awaiting capture.');
      await supabaseRequest(ledgerPath, { token }).then(setRows)
        .catch(() => setStatus('Test order verified. Reload to refresh the ledger.'));
    } catch { setStatus('Could not reconcile the order. Try again.'); }
    finally { setWorking(null); }
  }

  return <main className="market-main">
    <Link className="back-link" href="/staff/teacher-profiles">← Staff workspace</Link>
    <p className="eyebrow">Razorpay test mode</p><h1>Test payment ledger</h1>
    {!testCheckoutEnabled ? <p>The test ledger is being set up.</p> : !session ? <Link href="/account">Sign in as staff</Link> : <>
      <p>Captured rows show an illustrative 30% platform share before fees or GST. The test ledger never sends funds.</p>
      {status && <p role="status">{status}</p>}
      <div className="cards">{rows.map(item => {
        const commission = Math.round(item.amount_paise * .30);
        return <article key={item.id} className="card">
          <h2>{rupees(item.amount_paise)}</h2><p>{item.status}</p>
          <p><strong>Receipt</strong> · <code>test-{item.id.replaceAll('-', '')}</code></p>
          {item.provider_order_id && <p>Order · {item.provider_order_id}</p>}
          {item.provider_payment_id && <p>Payment · {item.provider_payment_id}</p>}
          {item.status === 'captured' && <p>Platform {rupees(commission)} · Teacher {rupees(item.amount_paise - commission)}</p>}
          {item.status === 'creating' && <>
            <p>Look up this receipt in Razorpay Test Mode to recover an interrupted attempt.</p>
            <label>Test provider order ID<input value={providerOrders[item.id] || ''} onChange={event => {
              const value = event.target.value;
              setProviderOrders(previous => ({ ...previous, [item.id]: value }));
            }} /></label>
          </>}
          {['creating', 'ready'].includes(item.status) && <button className="outline"
            disabled={!!working || (item.status === 'creating' && !providerOrders[item.id]?.trim())} onClick={() => reconcile(item)}>
            {item.status === 'creating' ? 'Verify and link test order' : 'Verify test capture'}
          </button>}
        </article>;
      })}</div>
    </>}
  </main>;
}
