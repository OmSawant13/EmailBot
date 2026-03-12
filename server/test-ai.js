require('dotenv').config();
const { GoogleGenerativeAI } = require("@google/generative-ai");

async function test() {
    console.log("Starting final sanity test...");
    const apiKey = process.env.GEMINI_API_KEY;
    console.log(`Key: ${apiKey.substring(0, 10)}...`);

    const genAI = new GoogleGenerativeAI(apiKey);
    const models = ["gemini-1.5-flash", "gemini-1.5-flash-8b", "gemini-2.0-flash"];

    for (const m of models) {
        try {
            console.log(`\nTesting ${m}...`);
            const model = genAI.getGenerativeModel({ model: m });
            const result = await model.generateContent("Hi");
            console.log(`SUCCESS with ${m}:`, result.response.text());
            return;
        } catch (e) {
            console.log(`FAILED for ${m}: ${e.status} - ${e.message.substring(0, 50)}...`);
        }
    }
}

test();
