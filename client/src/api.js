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
