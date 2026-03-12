require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { google } = require('googleapis');
const { GoogleGenerativeAI } = require("@google/generative-ai");

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5001;

// Setup Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Ollama Capability Chain
const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const MODELS_TO_TRY = ["llama3.3:latest", "llama3:latest", "llama3.2:latest", "gemma3:1b"];

app.get('/', (req, res) => {
    res.send('AI Email Agent: Infinite Intelligence Mode Active');
});

// AI Generation Endpoint
app.post('/api/generate-draft', async (req, res) => {
    const { situation, tone = 'Professional', userName = '[Your Name]' } = req.body;
    console.log(`[Draft] New Request (Infinite Int): User=${userName}, Situation="${situation.substring(0, 40)}..."`);

    if (!situation) return res.status(400).json({ error: 'Situation is required' });

    let resultJson = null;

    const SYSTEM_INSTRUCTION = `You are a World-Class Executive Email Assistant for ${userName}. 
    Your goal is to transform informal, colloquial, or Hinglish prompts into highly professional, effective emails.
    
    CRITICAL RULES:
    1. DISTINGUISH between 'Email Content' and 'User Instructions'. 
       Example: If user says "write a big email praising teamwork", DO NOT include those words in the draft. Instead, write a comprehensive email that praises teamwork.
    2. LANGUAGE: If the prompt is in Hinglish, respond in perfect English unless a specific language is requested.
    3. FORMATTING: Use natural paragraphs. No hard line breaks mid-sentence.
    4. SIGN-OFF: Always sign off as ${userName}.
    5. OUTPUT: Return ONLY a valid JSON object with "subject" and "body" keys. No markdown, no pre-amble.`;

    // --- STEP 1: Attempt Gemini ---
    if (process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('AIzaSyCT9v')) {
        try {
            console.log(`[Draft] Trying Gemini...`);
            const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
            const prompt = `${SYSTEM_INSTRUCTION}\n\nSituation: ${situation}\nTone: ${tone}`;

            const result = await model.generateContent(prompt);
            const text = result.response.text();
            const cleanJson = text.replace(/```json|```/g, '').trim();
            resultJson = JSON.parse(cleanJson);
        } catch (e) {
            console.warn(`[Draft] Gemini failed:`, e.message.substring(0, 50));
        }
    }

    // --- STEP 2: Attempt Ollama Capability Chain ---
    if (!resultJson) {
        for (const modelName of MODELS_TO_TRY) {
            try {
                console.log(`[Draft] Trying Local Ollama (${modelName})...`);
                const prompt = `${SYSTEM_INSTRUCTION}\n\nSituation: ${situation}\nTone: ${tone}`;

                const response = await axios.post(OLLAMA_URL, {
                    model: modelName,
                    prompt: prompt,
                    stream: false,
                    format: "json"
                }, { timeout: 45000 });

                if (response.data && response.data.response) {
                    const rawResp = response.data.response;
                    resultJson = typeof rawResp === 'string' ? JSON.parse(rawResp) : rawResp;
                    console.log(`[Draft] Ollama Success (${modelName})!`);
                    break; // Stop if we found a working model
                }
            } catch (err) {
                console.warn(`[Draft] Ollama (${modelName}) failed:`, err.message);
                // Continue to next model in chain
            }
        }
    }

    // --- FINAL POST-PROCESSING ---
    if (resultJson && resultJson.body) {
        resultJson.body = resultJson.body
            .replace(/\\n/g, '\n')
            .split('\n')
            .map(line => line.trim())
            .join('\n')
            .replace(/([^\n])\n([^\n])/g, (match, p1, p2) => {
                if (/^(best|regards|sincerely|thanks|thank you|yours|cheers|hi|hello|dear)/i.test(p2.trim())) {
                    return p1 + '\n' + p2;
                }
                return p1 + ' ' + p2;
            })
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    if (!resultJson) {
        return res.status(500).json({ error: 'Infinite Intelligence Engine currently syncing. Please wait 10 seconds and retry.' });
    }

    res.json(resultJson);
});

// Email Sending Endpoint
app.post('/api/send-email', async (req, res) => {
    const { to, subject, body, accessToken } = req.body;
    if (!accessToken) return res.status(401).json({ error: 'OAuth token required' });

    try {
        const oauth2Client = new google.auth.OAuth2();
        oauth2Client.setCredentials({ access_token: accessToken });
        const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

        const utf8Subject = `=?utf-8?B?${Buffer.from(subject).toString('base64')}?=`;
        const messageParts = [
            `To: ${to}`,
            'Content-Type: text/plain; charset=utf-8',
            'MIME-Version: 1.0',
            `Subject: ${utf8Subject}`,
            '',
            body,
        ];
        const message = messageParts.join('\n');
        const encodedMessage = Buffer.from(message).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

        await gmail.users.messages.send({ userId: 'me', requestBody: { raw: encodedMessage } });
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

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
