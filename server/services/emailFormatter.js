// THE FINAL GUARD (SMART DYNAMIC WRAPPING)
// Takes whatever JSON the AI pipeline produced and forces a clean, consistent
// structure: dynamic greeting + cleaned body + the sender's signature.

// Recursively locate the email body even if it's nested deep (e.g. { draft: { body: "..." } }).
function findBody(obj) {
    if (!obj || typeof obj !== 'object') return (typeof obj === 'string') ? obj : "";

    // Priority fields for email bodies (MUST check these first)
    if (obj.body && typeof obj.body === 'string') return obj.body;
    if (obj.content && typeof obj.content === 'string') return obj.content;
    if (obj.text && typeof obj.text === 'string') return obj.text;

    // Deep recursive search - but IGNORE the 'subject' field to avoid picking it up as body
    for (let key in obj) {
        if (['subject', 'id', 'name', 'recipient', 'recipient_name'].includes(key.toLowerCase())) continue;
        const found = findBody(obj[key]);
        if (found && found.trim().length > 0) return found;
    }
    return "";
}

// Wrap the AI result into the final, structured email body. `userName` drives the
// signature so each sender signs with their own name (not a hardcoded one).
function formatFinalEmail(resultJson, { recipient = '', currentDraft = '', userName = '[Your Name]' } = {}) {
    if (!resultJson || !(resultJson.body || typeof resultJson === 'object')) return resultJson;

    console.log(`[Guard] Building dynamic structural response...`);

    const SIGN_OFF = `Warm regards,\n${userName}`;

    // 1. RECURSIVE SEARCH for the body
    let bodyText = findBody(resultJson);
    // Fallback for cases where it's a non-string body object
    if (!bodyText && typeof resultJson.body === 'object') {
        bodyText = JSON.stringify(resultJson.body);
    }
    bodyText = String(bodyText || "").trim();

    // 2. Determine the best Salutation (Dynamic AI Extraction & Persistence)
    let salutationName = "Hiring Manager";

    // PRIORITY 1: Extracted Name from current AI response
    if (resultJson.metadata && resultJson.metadata.recipient_name) {
        salutationName = resultJson.metadata.recipient_name;
    }
    // PRIORITY 2: Manual Name in UI To field
    else if (recipient && recipient.trim() && !recipient.includes('@')) {
        salutationName = recipient.trim();
    }
    // PRIORITY 3: Manual Recall from current Draft greeting (If it exists)
    else if (currentDraft && currentDraft.toLowerCase().startsWith("dear ")) {
        const match = currentDraft.match(/^dear (.*?),/i);
        if (match) salutationName = match[1];
    }

    const FINAL_GREETING = `Dear ${salutationName},`;

    // Strip any accidental Salutations the AI might have included anyway
    const salutationCleanup = /^(dear|hi|hello|to:|greetings).*?(\r?\n)+/i;
    bodyText = bodyText.replace(salutationCleanup, '').trim();

    // Strip any accidental Signatures the AI might have included anyway
    const signatureCleanup = /(\r?\n)+(warm regards|sincerely|thank you|best regards|regards|yours truly).*/is;
    bodyText = bodyText.replace(signatureCleanup, '').trim();

    // Force Standard Structure (Dynamic Greeting + Body + Standard Signature)
    resultJson.body = `${FINAL_GREETING}\n\n${bodyText}\n\n${SIGN_OFF}`;

    // Strip Meta-talk/hallucinations/JSON markers
    const markersToStrip = [
        /<<SYSTEM_START_DOCUMENT.*?>>/g,
        /<<SYSTEM_END_DOCUMENT>>/g,
        /CONTEXT:/g,
        /\*\*.*?\*\* for a polished.*?/gi,
        /```json/g,
        /```/g
    ];
    markersToStrip.forEach(pattern => resultJson.body = resultJson.body.replace(pattern, ''));
    resultJson.body = resultJson.body.trim();

    return resultJson;
}

module.exports = { findBody, formatFinalEmail };
