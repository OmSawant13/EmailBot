// Core AI agent service: context extraction, the Gemini agent runner,
// and a safe JSON parser so malformed model output can never crash the pipeline.
const pdf = require('pdf-parse');
const { chat, aiEnabled, ANSWER_MODEL } = require('../config/ai');

// Extract text from uploaded context files (base64-encoded PDF/TXT).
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

// Run one AI "agent": use Gemini.
async function runAgent(agentName, systemInstruction, userPrompt, useJson = true) {
    console.log(`[${agentName}] Starting...`);
    let responseText = "";

    // Groq (see config/ai.js)
    if (!aiEnabled()) throw new Error("GROQ_API_KEY is not defined in the environment.");
    try {
        responseText = await chat(
            [{ role: 'system', content: systemInstruction }, { role: 'user', content: userPrompt }],
            { model: ANSWER_MODEL, json: useJson, temperature: 0.4 },
        );
        console.log(`[${agentName}] Groq Success`);
    } catch (e) {
        console.error(`[${agentName}] Groq Failed:`, e.message);
        throw e;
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
    return { text: responseText };
}

// Safely parse AI JSON output. Returns `fallback` instead of throwing so a single
// malformed model response can never take down the whole request with a 500.
function safeJsonParse(text, fallback = {}) {
    try {
        return JSON.parse(text);
    } catch (e) {
        console.warn(`[JSON] Parse failed, using fallback:`, e.message);
        return fallback;
    }
}

module.exports = { extractContext, runAgent, safeJsonParse };
