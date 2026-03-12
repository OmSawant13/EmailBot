require('dotenv').config();
const OpenAI = require('openai');

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

async function test() {
    console.log("Testing OpenAI direct connection...");
    try {
        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini", // Lower cost model just in case
            messages: [{ role: "user", content: "Hi" }],
        });
        console.log("SUCCESS:", response.choices[0].message.content);
    } catch (e) {
        console.log("--- ERROR FROM OPENAI ---");
        console.log("Status:", e.status);
        console.log("Code:", e.code);
        console.log("Type:", e.type);
        console.log("Message:", e.message);
        console.log("-------------------------");

        if (e.code === 'insufficient_quota') {
            console.log("\nROOT CAUSE IDENTIFIED:");
            console.log("OpenAI accounts need prepaid credits ($5 min) to work.");
            console.log("Even if the key is new, if there is no balance, OpenAI sends 429.");
        }
    }
}

test();
