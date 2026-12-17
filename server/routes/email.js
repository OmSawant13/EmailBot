// POST /api/send-email — sends via Gmail (user's OAuth token) and logs to Firestore.
const express = require('express');
const { google } = require('googleapis');
const { admin, db } = require('../config/firebase');
const { verifyFirebaseToken } = require('../middleware/auth');

const router = express.Router();

router.post('/send-email', verifyFirebaseToken, async (req, res) => {
    const { to, cc, bcc, subject, body, accessToken, attachments = [] } = req.body;
    if (!accessToken) return res.status(401).json({ error: 'OAuth token required' });

    // A missing/invalid recipient is the most common "sent but never received" cause:
    // Gmail accepts the request but the message has nowhere to go.
    if (!to || !/.+@.+\..+/.test(to)) {
        return res.status(400).json({
            success: false,
            message: `Recipient looks invalid ("${to || 'empty'}"). Please enter a real email address in the To field.`
        });
    }

    try {
        const oauth2Client = new google.auth.OAuth2();
        oauth2Client.setCredentials({ access_token: accessToken });
        const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

        const boundary = "__EmailBotBoundary__" + Date.now().toString(16);
        const utf8Subject = `=?utf-8?B?${Buffer.from(subject || "").toString('base64')}?=`;

        let messageParts = [
            `To: ${to || ""}`,
            cc ? `Cc: ${cc}` : null,
            bcc ? `Bcc: ${bcc}` : null,
            `Subject: ${utf8Subject}`,
            'MIME-Version: 1.0',
            `Content-Type: multipart/mixed; boundary="${boundary}"`,
            '',
            `--${boundary}`,
            'Content-Type: text/plain; charset="UTF-8"',
            'MIME-Version: 1.0',
            'Content-Transfer-Encoding: base64',
            '',
            Buffer.from(body || "", 'utf-8').toString('base64'),
            ''
        ].filter(v => v !== null);

        // Add Attachments
        for (const file of attachments) {
            messageParts.push(`--${boundary}`);
            messageParts.push(`Content-Type: ${file.type}; name="${file.name}"`);
            messageParts.push('Content-Transfer-Encoding: base64');
            messageParts.push(`Content-Disposition: attachment; filename="${file.name}"`);
            messageParts.push('');
            messageParts.push(file.content);
            messageParts.push('');
        }

        messageParts.push(`--${boundary}--`);

        const message = messageParts.join('\r\n');
        const encodedMessage = Buffer.from(message)
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');

        await gmail.users.messages.send({
            userId: 'me',
            requestBody: { raw: encodedMessage }
        });

        console.log(`[Email] Success: Sent to ${to}`);

        // --- SAVE TO HISTORY (scoped to the verified sender) ---
        try {
            await db.collection('emailHistory').add({
                to,
                cc: cc || '',
                bcc: bcc || '',
                subject,
                body,
                hasAttachments: attachments.length > 0,
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
                userEmail: req.userEmail || 'unknown'
            });
            console.log(`[History] Email saved to Firestore for ${req.userEmail}`);
        } catch (dbErr) {
            console.error("[History] Firestore save failed:", dbErr.message);
        }

        res.json({ success: true, message: 'Email dispatched successfully!' });
    } catch (error) {
        console.error("Email Sending Error:", error);

        if (error.code === 403 && error.message.includes("Gmail API has not been used")) {
            return res.status(403).json({
                success: false,
                message: "Gmail API is not enabled. Please enable it here: https://console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=226302234016"
            });
        }

        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
