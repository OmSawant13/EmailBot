// One-click unsubscribe using the sender's own List-Unsubscribe header (RFC 2369 / RFC 8058).
//   https + "List-Unsubscribe-Post: List-Unsubscribe=One-Click"  -> server POSTs it (true one click)
//   mailto:                                                      -> server sends the unsubscribe mail
//   other https                                                  -> the browser opens the page
// Safety: the server only contacts public https hosts (no localhost / private networks), so a
// crafted email can't make it reach into the user's machine or network.
const dns = require('dns').promises;
const net = require('net');
const { sendMessage } = require('./gmail');

function parseHeader(header = '') {
    const urls = [...header.matchAll(/<([^>]+)>/g)].map((m) => m[1].trim());
    return {
        https: urls.find((u) => /^https:\/\//i.test(u)) || null,
        mailto: urls.find((u) => /^mailto:/i.test(u)) || null,
    };
}

function privateIp(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
    }
    return ip === '::1' || /^f[cd]/i.test(ip) || /^fe80/i.test(ip) || ip === '::';
}

async function publicHttps(url) {
    let u;
    try { u = new URL(url); } catch { return false; }
    if (u.protocol !== 'https:' || /^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname)) return false;
    const addrs = await dns.lookup(u.hostname, { all: true }).catch(() => []);
    return addrs.length > 0 && addrs.every((a) => !privateIp(a.address));
}

// message: the latest inbound message ({ listUnsubscribe, listUnsubscribePost }).
// Returns { done: true, how } or { done: false, open: url } (client opens it) or { done: false }.
async function unsubscribe(gmail, message) {
    const { https, mailto } = parseHeader(message.listUnsubscribe);
    if (https && /one-click/i.test(message.listUnsubscribePost || '') && await publicHttps(https)) {
        const res = await fetch(https, {
            method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
            headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click',
        }).catch(() => null);
        if (res && res.status < 400) return { done: true, how: 'one-click' };
    }
    if (mailto) {
        const u = new URL(mailto);
        await sendMessage(gmail, {
            mode: 'new', to: decodeURIComponent(u.pathname),
            subject: u.searchParams.get('subject') || 'unsubscribe', body: u.searchParams.get('body') || 'unsubscribe',
        });
        return { done: true, how: 'email' };
    }
    if (https) return { done: false, open: https };
    return { done: false };
}

module.exports = { unsubscribe, parseHeader };
