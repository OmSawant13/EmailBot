require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { google } = require('googleapis');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const admin = require('firebase-admin');

// Setup Firebase Admin for Firestore
const serviceAccount = require('./service-account.json');
admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});
const db = admin.firestore();

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

const PORT = process.env.PORT || 5001;

// Setup Gemini
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Ollama Capability Chain
const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const MODELS_TO_TRY = ["llama3.2:latest", "llama3:latest", "gemma3:1b"];
const ENABLE_OLLAMA = process.env.ENABLE_OLLAMA !== 'false';

app.get('/', (req, res) => {
    res.send('AI Email Agent: Infinite Intelligence Mode Active');
});

const pdf = require('pdf-parse');

// Helper to extract text from context files
async function extractContext(files) {
    let extractedText = "";
    console.log(`[Context] Starting extraction for ${files.length} files...`);
    
    for (const file of files) {
        console.log(`[Context] Processing: ${file.name}, Type: ${file.type}, ContentLength: ${file.content?.length || 0}`);
        
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const isText = file.type.startsWith('text/') || file.name.toLowerCase().endsWith('.txt') || file.type === '';

        if (isPdf) {
            try {
                console.log(`[Context] Attempting Standard PDF conversion for ${file.name}...`);
                const dataBuffer = Buffer.from(file.content, 'base64');
                const data = await pdf(dataBuffer);
                
                if (data && data.text) {
                    console.log(`[Context] SUCCESS: Extracted ${data.text.length} chars from ${file.name}`);
                    extractedText += `\n<<SYSTEM_START_DOCUMENT: ${file.name}>>\n${data.text}\n<<SYSTEM_END_DOCUMENT>>\n`;
                } else {
                    console.warn(`[Context] WARNING: No text found in PDF ${file.name}`);
                }
            } catch (e) {
                console.error(`[Context] ERROR: PDF extraction failed for ${file.name}:`, e.message);
            }
        } else if (isText) {
            try {
                const text = Buffer.from(file.content, 'base64').toString('utf-8');
                console.log(`[Context] SUCCESS: Extracted ${text.length} chars from text file ${file.name}`);
                extractedText += `\n<<SYSTEM_START_DOCUMENT: ${file.name}>>\n${text}\n<<SYSTEM_END_DOCUMENT>>\n`;
            } catch (e) {
                console.error(`[Context] ERROR: Text extraction failed for ${file.name}:`, e.message);
            }
        }
    }
    console.log(`[Context] Total extracted size: ${extractedText.length} chars`);
    return extractedText;
}

// AI Generation Endpoint
app.post('/api/generate-draft', async (req, res) => {
    const { situation, tone = 'Professional', recipient, cc, bcc, currentDraft, instructions, userName = '[Your Name]', isRefinement = false, contextFiles = [] } = req.body;
    
    console.log(`[Draft] ${isRefinement ? 'Refinement' : 'New Request'}: User=${userName}`);

    if (!situation && !instructions) return res.status(400).json({ error: 'Situation or Instructions are required' });

    let resultJson = null;
    const currentDate = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

    const GENERIC_SYSTEM_INSTRUCTION = `You are an Elite Strategic Consultant and Executive Email Assistant for ${userName}. 
    Current Date: ${currentDate}.
    Your mission is to produce "Best-in-Class" professional communications. 
    STYLE: Use proper Sentence Case and Professional Title Case. NEVER return all-lowercase or sloppy text.`;

    const SIGN_OFF = `Warm regards,
    Om Sawant
    B.Tech CSE, 2nd Year
    ITM University`;

    // Helper for AI calls to handle both Gemini and Ollama fallback
    async function runAgent(agentName, systemInstruction, userPrompt, useJson = true) {
        console.log(`[${agentName}] Starting...`);
        let responseText = "";
        let usedOllama = false;

        // 1. Try Gemini
        if (process.env.GEMINI_API_KEY) {
            try {
                const model = genAI.getGenerativeModel({ 
                    model: "gemini-2.0-flash",
                    systemInstruction: systemInstruction 
                });
                const result = await model.generateContent(userPrompt);
                responseText = result.response.text();
                console.log(`[${agentName}] Gemini Success`);
            } catch (e) {
                console.error(`[${agentName}] Gemini Failed:`, e.message);
            }
        }

        // 2. Try Ollama Fallback (if enabled)
        if (!responseText && ENABLE_OLLAMA) {
            for (const modelName of MODELS_TO_TRY) {
                try {
                    console.log(`[${agentName}] Trying Ollama (${modelName})...`);
                    const response = await axios.post(OLLAMA_URL, {
                        model: modelName,
                        prompt: `${systemInstruction}\n\n${userPrompt}`,
                        stream: false,
                        format: useJson ? "json" : undefined
                    }, { timeout: 120000 });

                    if (response.data && response.data.response) {
                        responseText = response.data.response;
                        usedOllama = true;
                        console.log(`[${agentName}] Ollama Success (${modelName})`);
                        break;
                    }
                } catch (err) {
                    console.warn(`[${agentName}] Ollama (${modelName}) failed:`, err.message);
                }
            }
        }

        if (!responseText) throw new Error(`${agentName} failed to generate content.`);
        
        // --- SMART EXTRACTION LAYER ---
        // If we expect JSON, try to find the {...} block even if AI included extra text
        if (useJson && typeof responseText === 'string') {
            try {
                const startIdx = responseText.indexOf('{');
                const endIdx = responseText.lastIndexOf('}');
                if (startIdx !== -1 && endIdx !== -1) {
                    responseText = responseText.substring(startIdx, endIdx + 1);
                }
                // Strip markdown markers if still present
                responseText = responseText.replace(/```json|```/g, '').trim();
            } catch (err) {
                console.warn(`[${agentName}] JSON Pre-Extraction failed:`, err.message);
            }
        }
        return { text: responseText, usedOllama };
    }

    try {
        let extractedContextText = "";
        if (contextFiles && contextFiles.length > 0) {
            extractedContextText = await extractContext(contextFiles);
        }

        // --- SMART MULTI-AGENT REFINEMENT PIPELINE ---
        if (isRefinement) {
            console.log(`[Smart-Refiner] Refinement detected. Using 2-Agent Chain for precision...`);
            
            // Agent 1: The Editor (Applies the change)
            const refinementSystem = `${GENERIC_SYSTEM_INSTRUCTION}
            ROLE: You are the MASTER EDITOR. Your job is to refine the email while strictly preserving its core message.
            STRICT RULES:
            1. PERSISTENCE: DO NOT delete the existing message content. INTEGRATE the new instructions into the current draft.
            2. BODY ONLY: Do NOT include salutations or signatures.
            3. STRUCTURE: ALWAYS use double newlines (\\n\\n) to separate 2-3 clear, short paragraphs.
            4. DYNAMIC RECIPIENT: This email is for "${recipient || 'the recipient'}".
            4. TONE: Maintain the executive voice.
            5. OUTPUT: Final JSON {subject, body, metadata}. NO other text.`;

            const refinementPrompt = `REFINEMENT REQUEST: ${instructions}\nCURRENT DRAFT: ${currentDraft}\nREFERENCE CONTEXT:\n${extractedContextText || 'None'}`;
            const refillResult = await runAgent("Master-Refiner", refinementSystem, refinementPrompt);
            console.log(`[Smart-Refiner] Step 1 Complete.`);
            let intermediateRefinement = JSON.parse(refillResult.text);

            // Agent 2: The Auditor (Ensures quality and prevents "Dumb" deletions)
            const auditorSystem = `${GENERIC_SYSTEM_INSTRUCTION}
            ROLE: REFINEMENT AUDITOR.
            STRICT RULES:
            1. RECONSTRUCTION: If the editor (Agent 1) returned a fragment (e.g. just 1-5 words) or deleted original context, YOU MUST REJECT it and RECONSTRUCT the complete full email body by merging the original with the new instructions.
            2. NO DATA LOSS: Ensure every paragraph from the Original Draft is represented.
            3. STRUCTURE: Force clear paragraph breaks (\\n\\n).
            4. OUTPUT: JSON {subject, body, metadata}.`;

            const auditorPrompt = `AUDIT THIS REFINEMENT:\nORIGINAL: ${currentDraft}\nREFINED: ${JSON.stringify(intermediateRefinement)}\nREQUEST: ${instructions}`;
            const auditResult = await runAgent("Refine-Auditor", auditorSystem, auditorPrompt);
            resultJson = JSON.parse(auditResult.text);

            // --- HARD FALLBACK: JS LENGTH GUARD ---
            // If even the auditor failed and gave us a fragment (e.g. "Python"), we manually merge
            if (resultJson && resultJson.body && resultJson.body.length < 50 && currentDraft.length > 100 && !instructions.toLowerCase().includes('short')) {
                console.warn(`[Refine-Guard] AI returned fragment. Activating Hard-Merge Fail-Safe...`);
                const mergedBody = `${currentDraft.trim()}\n\n[REFINEMENT]: ${instructions}\n${resultJson.body}`;
                resultJson.body = mergedBody;
            }
        } else {
            // --- NEW DRAFT PIPELINE (MULTI-AGENT FOR DEEP REASONING) ---
            const agent1System = `${GENERIC_SYSTEM_INSTRUCTION}
            ROLE: You are the OPERATIONAL DRAFTER.
            STRICT RULES:
            1. BODY ONLY: Focus strictly on the message content. No salutations/signatures.
            2. STRUCTURE: ALWAYS use double newlines (\\n\\n) to separate 3-4 short, clear paragraphs.
            3. MEDIUM STANDARD: Max 150 words.
            4. RECIPIENT EXTRACTION: If a person's name or title is mentioned in the situation (e.g., "Email Dr. Smith"), extract it and put it in the metadata as "recipient_name".
            5. METADATA: CC/BCC/Recipient strictly in metadata field.
            OUTPUT: JSON {subject, body, metadata: {recipient_name: string, ...}}.`;

            const agent1Prompt = `NEW DRAFT REQUEST: ${situation}\nTONE: ${tone}\nRECIPIENT: ${recipient || 'Hiring Manager'}\nREFERENCE CONTEXT:\n${extractedContextText || 'None'}`;
            const agent1Result = await runAgent("Drafter", agent1System, agent1Prompt);
            let draft1 = JSON.parse(agent1Result.text);
            
            let intermediateDraft = draft1;

            if (!agent1Result.usedOllama) {
                const agent2System = `${GENERIC_SYSTEM_INSTRUCTION}\nROLE: QUALITY CONTROL.\nVALIDATE: Did the drafter miss anything? Fix it.\nRULE: Do NOT add salutations/signatures.`;
                const agent2Prompt = `VALIDATE THIS DRAFT: ${JSON.stringify(draft1)}`;
                const agent2Result = await runAgent("Refiner", agent2System, agent2Prompt);
                intermediateDraft = JSON.parse(agent2Result.text);
            }

            // Final Auditor (Always runs to fix placeholders)
            const agent3System = `${GENERIC_SYSTEM_INSTRUCTION}
            ROLE: COMPLIANCE FINISHER.
            STRICT RULES: 
            1. REMOVE PLACEHOLDERS. 
            2. BODY ONLY: Do NOT include salutations or signatures.
            3. JSON OUTPUT ONLY.`;

            const agent3Prompt = `FINAL AUDIT: ${JSON.stringify(intermediateDraft)}`;
            const agent3Result = await runAgent("Auditor", agent3System, agent3Prompt);
            resultJson = JSON.parse(agent3Result.text);
        }

        // --- THE FINAL GUARD (SMART DYNAMIC WRAPPING) ---
        if (resultJson && (resultJson.body || typeof resultJson === 'object')) {
            console.log(`[Guard] Building dynamic structural response...`);
            
            // 1. RECURSIVE SEARCH: Find the body even if it's nested deep (e.g. { draft: { body: "..." } })
            let bodyText = "";
            const findBody = (obj) => {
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
            };
            
            bodyText = findBody(resultJson);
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

            // 1. Strip any accidental Salutations the AI might have included anyway
            const salutationCleanup = /^(dear|hi|hello|to:|greetings).*?(\r?\n)+/i;
            bodyText = bodyText.replace(salutationCleanup, '').trim();

            // 2. Strip any accidental Signatures the AI might have included anyway
            const signatureCleanup = /(\r?\n)+(warm regards|sincerely|thank you|best regards|regards|yours truly).*/is;
            bodyText = bodyText.replace(signatureCleanup, '').trim();

            // 4. Force Standard Structure (Dynamic Greeting + Body + Standard Signature)
            const finalBody = `${FINAL_GREETING}\n\n${bodyText}\n\n${SIGN_OFF}`;
            resultJson.body = finalBody;

            // 4. Strip Meta-talk/hallucinations/JSON markers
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
        }
    } catch (globalErr) {
        console.error("Pipeline Error:", globalErr.message);
    }

    if (resultJson) {
        res.json(resultJson);
    } else {
        res.status(500).json({ error: 'AI failed to generate a response. Please check context files.' });
    }
});

// Email Sending Endpoint
app.post('/api/send-email', async (req, res) => {
    const { to, cc, bcc, subject, body, accessToken, attachments = [] } = req.body;
    if (!accessToken) return res.status(401).json({ error: 'OAuth token required' });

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
            'Content-Transfer-Encoding: 7bit',
            '',
            body || "",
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

        // --- SAVE TO HISTORY ---
        try {
            await db.collection('emailHistory').add({
                to,
                cc: cc || '',
                bcc: bcc || '',
                subject,
                body,
                hasAttachments: attachments.length > 0,
                timestamp: admin.firestore.FieldValue.serverTimestamp(),
                userEmail: 'me'
            });
            console.log(`[History] Email saved to Firestore`);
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

// History Retrieval Endpoint
app.get('/api/history', async (req, res) => {
    try {
        const snapshot = await db.collection('emailHistory')
            .orderBy('timestamp', 'desc')
            .limit(20)
            .get();

        const history = [];
        snapshot.forEach(doc => {
            history.push({ id: doc.id, ...doc.data() });
        });

        res.json(history);
    } catch (error) {
        console.error("History Fetch Error:", error);
        res.status(500).json({ error: 'Failed to fetch history' });
    }
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
