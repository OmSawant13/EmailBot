// Undo send: a sent mail waits UNDO_MS before it actually leaves, so "Undo" can stop it.
import { sendMail } from '../api';

export const UNDO_MS = 8000;

// payload: the composer's send payload. Returns a cancel() that stops the send if still waiting.
export function queueSend(payload, { onSent, onError }) {
  let cancelled = false;
  const timer = setTimeout(async () => {
    if (cancelled) return;
    try {
      await sendMail(payload);
      onSent?.();
    } catch (err) {
      onError?.(err);
    }
  }, UNDO_MS);
  return () => { cancelled = true; clearTimeout(timer); };
}
