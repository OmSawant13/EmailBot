// POST /api/generate-draft — the multi-agent drafting + refinement pipeline.
const express = require('express');
const { verifyFirebaseToken } = require('../middleware/auth');
const { extractContext, runAgent, safeJsonParse } = require('../services/aiAgent');
const { formatFinalEmail } = require('../services/emailFormatter');

const router = express.Router();

router.post('/generate-draft', verifyFirebaseToken, async (req, res) => {
    const {
        situation, tone = 'Professional', recipient, currentDraft, instructions,
        isRefinement = false, contextFiles = []
    } = req.body;

    // Sender identity comes from the verified token, never from the request body.
    const userName = req.userName || '[Your Name]';

    console.log(`[Draft] ${isRefinement ? 'Refinement' : 'New Request'}: User=${userName}`);

    if (!situation && !instructions) {
        return res.status(400).json({ error: 'Situation or Instructions are required' });
    }

    let resultJson = null;
    const currentDate = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

    const GENERIC_SYSTEM_INSTRUCTION = `You are an Elite Strategic Consultant and Executive Email Assistant for ${userName}.
    Current Date: ${currentDate}.
    Your mission is to produce "Best-in-Class" professional communications.
    STYLE: Use proper Sentence Case and Professional Title Case. NEVER return all-lowercase or sloppy text.`;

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
            let intermediateRefinement = safeJsonParse(refillResult.text, { body: currentDraft });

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
            resultJson = safeJsonParse(auditResult.text, intermediateRefinement);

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
            let draft1 = safeJsonParse(agent1Result.text, {});

            // Agent 2: Quality control pass over the drafter's output.
            const agent2System = `${GENERIC_SYSTEM_INSTRUCTION}\nROLE: QUALITY CONTROL.\nVALIDATE: Did the drafter miss anything? Fix it.\nRULE: Do NOT add salutations/signatures.`;
            const agent2Prompt = `VALIDATE THIS DRAFT: ${JSON.stringify(draft1)}`;
            const agent2Result = await runAgent("Refiner", agent2System, agent2Prompt);
            let intermediateDraft = safeJsonParse(agent2Result.text, draft1);

            // Final Auditor (Always runs to fix placeholders)
            const agent3System = `${GENERIC_SYSTEM_INSTRUCTION}
            ROLE: COMPLIANCE FINISHER.
            STRICT RULES:
            1. REMOVE PLACEHOLDERS.
            2. BODY ONLY: Do NOT include salutations or signatures.
            3. JSON OUTPUT ONLY.`;

            const agent3Prompt = `FINAL AUDIT: ${JSON.stringify(intermediateDraft)}`;
            const agent3Result = await runAgent("Auditor", agent3System, agent3Prompt);
            resultJson = safeJsonParse(agent3Result.text, intermediateDraft);
        }

        // --- THE FINAL GUARD (SMART DYNAMIC WRAPPING) ---
        resultJson = formatFinalEmail(resultJson, { recipient, currentDraft, userName });
    } catch (globalErr) {
        console.error("Pipeline Error:", globalErr.message);
    }

    if (resultJson) {
        res.json(resultJson);
    } else {
        res.status(500).json({ error: 'AI failed to generate a response. Please check context files.' });
    }
});

module.exports = router;
