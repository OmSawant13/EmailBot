// Reads the text INSIDE attachments, so posters, timetables and notices sent as an image or PDF
// count like normal mail text: the sorter sees their dates, and search / Ask can find them.
//   PDF   -> its text layer (instant).            Image -> OCR on this machine (tesseract.js).
// No AI tokens. Runs in the background after sync, only for non-marketing mail.
const path = require('path');
const pdfParse = require('pdf-parse/lib/pdf-parse.js');
const store = require('./store');
const { getAttachment } = require('./gmail');

const MAX_FILES_PER_MAIL = 3;
const MAX_BYTES = 8 * 1024 * 1024;
const MIN_IMAGE_BYTES = 15 * 1024; // smaller images are logos/icons, not posters
const MAX_TEXT = 3000;
const OCR_LANGS = process.env.OCR_LANGS || 'eng';

let workerPromise = null;
function ocrWorker() {
    if (!workerPromise) {
        const { createWorker } = require('tesseract.js');
        workerPromise = createWorker(OCR_LANGS, 1, {
            cachePath: path.join(__dirname, '..', '.models', 'tesseract'),
            logger: () => {},
        }).then(async (w) => {
            // Automatic page layout (PSM 3). tesseract.js defaults to "single block", which skips
            // text in separate boxes on posters (checked: it missed a "Register by…" strip).
            await w.setParameters({ tessedit_pageseg_mode: '3' });
            return w;
        }).catch((err) => { workerPromise = null; throw err; });
    }
    return workerPromise;
}

const clean = (t) => String(t || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

// PDF page -> text with table cells kept apart ("21 Dec 2026 | 10:00 AM") instead of glued.
async function renderPage(pageData) {
    const content = await pageData.getTextContent({ normalizeWhitespace: true });
    let out = '';
    let lastY = null;
    let lastX = null;
    for (const item of content.items) {
        const [, , , , x, y] = item.transform;
        if (lastY !== null && Math.abs(y - lastY) > 2) out += '\n';
        else if (lastX !== null && x - lastX > 1) out += ' | ';
        out += item.str;
        lastY = y;
        lastX = x + (item.width || 0);
    }
    return out.replace(/( \| )+/g, ' | ');
}

async function textOf(file, buffer) {
    if (/pdf/i.test(file.mimeType) || /\.pdf$/i.test(file.filename || '')) {
        const res = await pdfParse(buffer, { max: 5, pagerender: renderPage }); // first 5 pages
        return clean(res.text);
    }
    if (/^image\/(png|jpe?g|webp|bmp|gif)$/i.test(file.mimeType)) {
        if (buffer.length < MIN_IMAGE_BYTES) return '';
        const worker = await ocrWorker();
        const { data } = await worker.recognize(buffer);
        // Keep only reasonably confident text; random noise from photos is dropped.
        return data.confidence >= 55 ? clean(data.text) : '';
    }
    return '';
}

// Which files of a mail are worth reading (from the mirror doc's `files`).
function candidates(doc) {
    return (doc.files || [])
        .filter((f) => f.size === undefined || f.size === null || f.size <= MAX_BYTES)
        .filter((f) => /pdf/i.test(f.mimeType) || /^image\//i.test(f.mimeType))
        .slice(0, MAX_FILES_PER_MAIL);
}

// Reads attachments for up to `max` not-yet-read, non-marketing mails. Returns the mail ids
// whose text changed (the caller re-sorts and re-indexes those).
async function readAttachments(uid, gmail, { max = 15 } = {}) {
    const docs = (await store.listMirror(uid, { inboxOnly: false, fields: ['files', 'extractedAt', 'category', 'sortedBy', 'date'] }))
        .filter((d) => d.files?.length && !d.extractedAt && d.sortedBy !== 'marketing')
        .slice(0, max);
    const changed = [];
    for (const d of docs) {
        const parts = [];
        for (const f of candidates(d)) {
            try {
                const buf = await getAttachment(gmail, f.messageId, f.id);
                const text = await textOf(f, buf);
                if (text.length >= 20) parts.push(`${f.filename || 'image'}: ${text}`);
            } catch (err) {
                console.warn(`[Extract] ${f.filename || f.mimeType}:`, err.message);
            }
        }
        const attachText = parts.join('\n\n').slice(0, MAX_TEXT) || null;
        await store.patchThreads(uid, [d.id], { attachText, extractedAt: Date.now() });
        if (attachText) changed.push(d.id);
    }
    return changed;
}

module.exports = { readAttachments, textOf };
