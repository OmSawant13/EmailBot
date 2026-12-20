// Browser push: alerts that arrive even when EmailBot is closed (the server sends them).
import { addPush, removePush } from '../api';

const FLAG = 'emailbot-push';
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const keyBytes = (base64) => {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export async function registerWorker() {
  if (!pushSupported()) return null;
  return navigator.serviceWorker.register('/sw.js');
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

// Push on this device = the server's alerts reach it; in-tab mail pop-ups step aside (no doubles).
export const pushOnHere = () => { try { return localStorage.getItem(FLAG) === 'on'; } catch { return false; } };
const setFlag = (on) => { try { localStorage.setItem(FLAG, on ? 'on' : 'off'); } catch { /* private mode */ } };

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone' : /Mac/i.test(ua) ? 'Mac' : /Windows/i.test(ua) ? 'Windows' : 'Linux';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
}

export async function enablePush(vapidPublicKey) {
  if (!pushSupported()) throw new Error('This browser can’t receive push alerts.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in the browser’s site settings.');
  const reg = await registerWorker();
  await navigator.serviceWorker.ready;
  // Some browsers (push service off or unreachable) never answer: give up after 15 s with a clear reason.
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('This browser’s push service didn’t respond. Try Chrome, Edge or Firefox, or check that notifications aren’t disabled.')), 15000));
  const sub = (await reg.pushManager.getSubscription())
    || await Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey) }), timeout]);
  await addPush(sub.toJSON(), deviceLabel());
  setFlag(true);
  return sub.endpoint;
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (sub) { await removePush(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
  setFlag(false);
}
