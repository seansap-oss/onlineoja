const publicKey = process.env.NEXT_PUBLIC_CLASSROOM_PUSH_KEY;

export const pushConfigured = !!publicKey;

export async function classAlert(token, body) {
  const response = await fetch('/api/classroom/alerts', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error('Class alerts are unavailable.');
}

export async function enableDeviceAlerts(token) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Device alerts need a compatible browser. On iPhone or iPad, add OnlineOja to the Home Screen first.');
  }
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Notifications are off. You can still keep the classroom page open and turn on the sound.');
  }
  const registration = await navigator.serviceWorker.register('/classroom-worker.js');
  await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription() ||
    await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  try {
    await classAlert(token, { action: 'subscribe', ...subscription.toJSON() });
  } catch (error) {
    await subscription.unsubscribe().catch(() => {});
    throw error;
  }
}

export async function disableDeviceAlerts(token) {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/classroom-worker.js');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await Promise.allSettled([
    classAlert(token, { action: 'unsubscribe', endpoint: subscription.endpoint }),
    subscription.unsubscribe()
  ]);
}
