// Pulls the useful links out of a mail, without AI (exact and free):
//   meet     - Google Meet / Zoom / Teams / Webex link to join a call
//   form     - Google Forms link
//   register - a registration / RSVP / apply page
// Tracking, unsubscribe and image links are ignored.
const URL_RE = /https?:\/\/[^\s"'<>()[\]]+/gi;

const MEET_RE = /^https?:\/\/(meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}|([\w-]+\.)?zoom\.us\/(j|my|w)\/|teams\.microsoft\.com\/l\/meetup-join|teams\.live\.com\/meet|([\w-]+\.)?webex\.com\/(meet|join|[\w-]+\/j\.php))/i;
const FORM_RE = /^https?:\/\/(forms\.gle\/|docs\.google\.com\/forms\/|forms\.office\.com\/|([\w-]+\.)?typeform\.com\/to\/)/i;
// Recognised by what the link is for (words in the URL), not by a list of specific websites.
const REGISTER_RE = /(register|registration|rsvp|signup|sign-up|apply|enrol|enroll|book|tickets?)/i;
const JUNK_RE = /(unsubscribe|optout|opt-out|preferences|tracking|\/track\/|\/open\?|pixel|\.(png|jpe?g|gif|svg|webp)(\?|$)|mailchimp|list-manage|sendgrid|mandrill|click\.|email\.|links\.)/i;

const clean = (u) => u.replace(/[.,;:!?)\]}>'"]+$/, '').replace(/&amp;/g, '&');

// messages: [{ html, plainText }] (newest last). Returns { meet?, form?, register? } or null.
function extractLinks(messages = []) {
    const urls = [];
    for (const m of [...messages].reverse()) {
        const hrefs = (m.html || '').match(/href=["']([^"']+)["']/gi) || [];
        for (const h of hrefs) urls.push(h.replace(/^href=["']|["']$/gi, ''));
        urls.push(...((m.plainText || m.text || '').match(URL_RE) || []));
    }
    const out = {};
    for (const raw of urls) {
        const u = clean(raw);
        if (!/^https?:\/\//i.test(u) || u.length > 400) continue;
        if (!out.meet && MEET_RE.test(u)) { out.meet = u; continue; }
        if (!out.form && FORM_RE.test(u)) { out.form = u; continue; }
        if (!out.register && !JUNK_RE.test(u) && REGISTER_RE.test(u)) out.register = u;
    }
    return Object.keys(out).length ? out : null;
}

module.exports = { extractLinks };
