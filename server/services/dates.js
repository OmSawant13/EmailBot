// Reads the first real date (and time) out of mail text, without AI. Used when the AI was busy,
// so a mail still gets its date ("Interview: Tuesday, 15 December 2026, 11:00 AM") and a past
// event doesn't hang around as a task. Universal formats only; day-first for numeric dates
// (as written in most of the world), year-first ISO dates too.
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const M = '(jan|feb|mar|apr|may|jun|jul|aug|sept|sep|oct|nov|dec)[a-z]*\\.?';
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const valid = (y, m, d) => { const t = new Date(y, m, d); return t.getFullYear() === y && t.getMonth() === m && t.getDate() === d; };

// Quoted reply headers ("On Sat, Dec 12, 2026 at 6:11 PM X wrote:") carry the old mail's date, not the event's.
const stripQuotes = (text) => String(text || '').replace(/\bOn\b.{0,160}?\bwrote:/gi, ' ');

function scan(text, refTs = Date.now()) {
    const s = stripQuotes(text).toLowerCase();
    const ref = new Date(refTs);
    const withYear = (y, m, d) => {
        let year = y ? Number(y) : ref.getFullYear();
        if (year < 100) year += 2000;
        // No year given and the date is long before the mail: it means next year (e.g. "5 Jan" sent in December).
        if (!y && new Date(year, m, d) < new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 60)) year += 1;
        return valid(year, m, d) ? iso(year, m, d) : null;
    };
    const found = [];
    const add = (index, value) => { if (value) found.push({ index, value }); };
    let r;
    // 15 December 2026 / 15th Dec / 15 Dec, 2026
    for (r of s.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${M},?\\s*(\\d{4})?`, 'g'))) add(r.index, withYear(r[3], MONTHS[r[2].slice(0, 4).replace(/\.$/, '')] ?? MONTHS[r[2].slice(0, 3)], Number(r[1])));
    // December 15, 2026 / Dec 15
    for (r of s.matchAll(new RegExp(`\\b${M}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'g'))) add(r.index, withYear(r[3], MONTHS[r[1].slice(0, 4).replace(/\.$/, '')] ?? MONTHS[r[1].slice(0, 3)], Number(r[2])));
    // 2026-12-15
    for (r of s.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(r.index, valid(+r[1], +r[2] - 1, +r[3]) ? iso(+r[1], +r[2] - 1, +r[3]) : null);
    // 15/12/2026, 15.12.26 (day first)
    for (r of s.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)) add(r.index, withYear(r[3], Number(r[2]) - 1, Number(r[1])));
    // today / tomorrow / weekday names (next occurrence after the mail)
    const explicitCount = found.length;
    for (r of s.matchAll(/\b(today|tonight|tomorrow)\b/g)) {
        const d = new Date(ref); if (r[1] === 'tomorrow') d.setDate(d.getDate() + 1);
        add(r.index, iso(d.getFullYear(), d.getMonth(), d.getDate()));
    }
    for (r of s.matchAll(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/g)) {
        // Only when no explicit date sits right next to it ("Tuesday, 15 December" is handled above).
        const near = s.slice(r.index, r.index + 30);
        if (/\d/.test(near)) continue;
        const d = new Date(ref);
        const diff = (DAYS.indexOf(r[1]) - d.getDay() + 7) % 7 || 7;
        d.setDate(d.getDate() + diff);
        add(r.index, iso(d.getFullYear(), d.getMonth(), d.getDate()));
    }
    return { s, explicit: found.slice(0, explicitCount), relative: found.slice(explicitCount) };
}

function parseDue(text, refTs = Date.now()) {
    const { s, explicit, relative } = scan(text, refTs);
    const found = [...explicit, ...relative];
    if (!found.length) return null;
    found.sort((a, b) => a.index - b.index);
    const due = found[0].value;
    // A time near the date: "11:00 AM", "4 PM", "16:30".
    const after = s.slice(found[0].index, found[0].index + 160);
    const t = after.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || after.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    let time = null;
    if (t) {
        let h = Number(t[1]) % 24;
        if (t[3] === 'pm' && h < 12) h += 12;
        if (t[3] === 'am' && h === 12) h = 0;
        time = `${pad(h)}:${t[2] || '00'}`;
    }
    return { due, time };
}

const DAY = 24 * 60 * 60 * 1000;
const dayOf = (ts) => { const d = new Date(ts); return iso(d.getFullYear(), d.getMonth(), d.getDate()); };
const daysApart = (a, b) => Math.round((new Date(`${a}T12:00`) - new Date(`${b}T12:00`)) / DAY);

// Checks a due date the AI gave against the mail itself. Words like "today", "tomorrow" or "Thursday"
// mean the day the mail was SENT, not the day we happen to read it: a mail from 24 Aug saying
// "meeting TODAY" is about 24 Aug. Without this, every old mail with "today" in it becomes due now.
//   - the due matches a date written in the mail            -> keep it
//   - the mail is older than a day and uses relative words   -> resolve them from the sent date
//   - a due that is none of the mail's own dates, yet is "now" for a mail
//     that is days old                                       -> the model invented it; drop it
function checkDue(due, text, sentTs, nowTs = Date.now()) {
    if (!due) return null;
    const { explicit, relative } = scan(text, sentTs);
    const ex = explicit.map((x) => x.value);
    if (ex.includes(due)) return due;
    const sentDay = dayOf(sentTs);
    const nowDay = dayOf(nowTs);
    const old = daysApart(nowDay, sentDay) >= 2;
    if (relative.length && old) {
        const rel = relative.sort((a, b) => a.index - b.index).map((x) => x.value);
        return rel.includes(due) ? due : rel[0];
    }
    if (old && Math.abs(daysApart(due, nowDay)) <= 1) return null; // not in the text, just "now"
    return due;
}

module.exports = { parseDue, checkDue };
