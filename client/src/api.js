// Central API client. Every request carries the user's Firebase ID token; the server
// holds the Gmail connection (refresh token), so the browser never sees a Google token.
import axios from 'axios';
import { auth } from './firebase';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
// Live new-mail events (Server-Sent Events); the token goes in the URL because EventSource can't send headers.
export const liveUrl = (token) => `${API_URL}/api/live?token=${encodeURIComponent(token)}`;

// Thrown when the user still has to connect (or reconnect) Gmail.
export class GmailNotConnectedError extends Error {}

async function call(method, path, data, extra = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in.');
  try {
    const res = await axios({
      method, url: `${API_URL}${path}`, data,
      headers: { Authorization: `Bearer ${await user.getIdToken()}` },
      ...extra,
    });
    return res.data;
  } catch (err) {
    if (err.response?.data?.code === 'GMAIL_NOT_CONNECTED') throw new GmailNotConnectedError(err.response.data.error);
    let message = err.response?.data?.error;
    if (!message && err.response?.data instanceof Blob) message = 'Download failed.';
    throw new Error(message || 'Server not reachable. Is the backend running?');
  }
}

const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return s.toString() ? `?${s}` : '';
};

// Gmail connection
export const getGmailStatus = () => call('get', '/api/google/status');
export const connectGmail = () => call('post', '/api/google/connect');
export const disconnectGmail = () => call('post', '/api/google/disconnect');

// Profile, setup, sections
export const getProfile = () => call('get', '/api/profile');
export const startSetup = () => call('post', '/api/setup/discover');
export const saveSections = (sections, persona) => call('put', '/api/sections', { sections, persona });
export const getOverview = () => call('get', '/api/overview');
export const listSection = (id, offset = 0, sub) => call('get', `/api/sections/${encodeURIComponent(id)}/threads${qs({ offset, sub })}`);
export const suggestSections = () => call('post', '/api/sections/suggest');
export const moveToSection = (threadId, sectionId, rememberSender) =>
  call('post', `/api/threads/${threadId}/section`, { sectionId, rememberSender });
export const syncInbox = () => call('post', '/api/sync');
export const markDone = (threadId, done = true) => call('post', `/api/threads/${threadId}/done`, { done });
export const keepSender = (email) => call('post', '/api/senders/keep', { email });
export const hiddenSenders = () => call('get', '/api/senders/hidden');
// Power features
export const getStatus = () => call('get', '/api/status');
export const pastTasks = (offset = 0) => call('get', `/api/tasks/past?offset=${offset}`);
export const markSafe = (id) => call('post', `/api/threads/${id}/safe`);
export const getAlerts = () => call('get', '/api/alerts');
export const addPush = (subscription, label) => call('post', '/api/alerts/push', { subscription, label });
export const removePush = (endpoint) => call('delete', '/api/alerts/push', { endpoint });
export const setAlertPrefs = (prefs) => call('patch', '/api/alerts/prefs', prefs);
export const linkTelegram = () => call('post', '/api/alerts/telegram/link');
export const unlinkTelegram = () => call('delete', '/api/alerts/telegram');
export const testAlert = () => call('post', '/api/alerts/test');
export const getBrief = () => call('get', '/api/brief');
export const setBriefPrefs = (prefs) => call('patch', '/api/brief/prefs', prefs);
export const sendBriefNow = () => call('post', '/api/brief/send');
export const seenImportant = (id, undo = false) => call('post', `/api/threads/${id}/seen-important`, { undo });
export const listReminders = () => call('get', '/api/reminders');
export const createReminder = (r) => call('post', '/api/reminders', r);
export const updateReminder = (id, patch) => call('patch', `/api/reminders/${id}`, patch);
export const deleteReminder = (id) => call('delete', `/api/reminders/${id}`);
export const getCalendar = (from, to) => call('get', `/api/calendar?from=${from}&to=${to}`);
export const getRules = () => call('get', '/api/rules');
export const deleteRule = (email, kind) => call('delete', '/api/rules', { email, kind });
export const setImportanceRule = (email, level) => call('post', '/api/importance-rules', { email, level });
export const removeImportanceRule = (email) => call('delete', '/api/importance-rules', { email });
export const bulkSection = (id, action, sub) => call('post', `/api/sections/${encodeURIComponent(id)}/bulk`, { action, sub });
export const snoozeThread = (id, until) => call('post', `/api/threads/${id}/snooze`, { until });
export const listSnoozed = () => call('get', '/api/snoozed');
export const getWaiting = () => call('get', '/api/waiting');
export const dismissWaiting = (id) => call('post', `/api/waiting/${id}/dismiss`);
export const scheduleSend = (fields, sendAt) => call('post', '/api/schedule', { fields, sendAt });
export const listScheduled = () => call('get', '/api/scheduled');
export const cancelScheduled = (draftId) => call('delete', `/api/scheduled/${encodeURIComponent(draftId)}`);
export const unsubscribe = (threadId) => call('post', `/api/threads/${threadId}/unsubscribe`);
export const deleteMyData = () => call('delete', '/api/data');

// RAG
export const askInbox = (question) => call('post', '/api/ask', { question });
export const smartSearch = (q) => call('get', `/api/semantic${qs({ q })}`);
export const searchLocal = (q) => call('get', `/api/search${qs({ q })}`);

// Gmail
export const listThreads = ({ folder, q, pageToken }) => call('get', `/api/threads${qs({ folder, q, pageToken })}`);
export const getThread = (id) => call('get', `/api/threads/${id}`);
export const threadAction = (ids, action) => call('post', '/api/threads/actions', { ids, action });
export const sendMail = (payload) => call('post', '/api/send', payload);
export const saveDraft = (payload) => call('post', '/api/drafts', payload);
export const deleteDraft = (id) => call('delete', `/api/drafts/${id}`);
export const draftForMessage = (messageId) => call('get', `/api/drafts/for-message/${messageId}`);

export async function downloadAttachment(messageId, attachment) {
  const blob = await call('get',
    `/api/messages/${messageId}/attachments/${attachment.id}${qs({ filename: attachment.filename })}`,
    undefined, { responseType: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = attachment.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Paused AI drafter (kept for later)
export const generateDraft = (payload) => call('post', '/api/generate-draft', payload);
export const aiWrite = (payload) => call('post', '/api/ai/write', payload);
export const aiRefine = (payload) => call('post', '/api/ai/refine', payload);
