// Desktop notifications for new mail that matters, only when the EmailBot tab isn't in view.
const KEY = 'emailbot-notify';

export function notificationsOn() {
  try { return 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem(KEY) === 'on'; } catch { return false; }
}

export async function setNotifications(on) {
  if (!('Notification' in window)) return false;
  if (on && Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') return false;
  }
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
  return on;
}

export function showMailNotification(title, body, onClick) {
  if (!notificationsOn() || document.visibilityState === 'visible') return;
  const n = new Notification(title, { body, tag: 'emailbot-new-mail', icon: '/brand/logo-app.svg' });
  n.onclick = () => { window.focus(); onClick?.(); n.close(); };
}

// Reminders always notify (even with EmailBot open), and stay until dismissed.
export function showReminderNotification(title, body, onClick) {
  if (!notificationsOn()) return;
  const n = new Notification(title, { body, tag: `emailbot-reminder-${Date.now()}`, icon: '/brand/logo-app.svg', requireInteraction: true });
  n.onclick = () => { window.focus(); onClick?.(); n.close(); };
}

// A short, gentle two-note chime (no audio file needed).
export function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [[880, 0], [1320, 0.16]].forEach(([freq, t]) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.45);
      o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.5);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch { /* audio not allowed yet */ }
}
