const { GoogleGenerativeAI } = require("@google/generative-ai");
require('dotenv').config();

async function listModels() {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    try {
        console.log("Fetching models...");
        // Use the native fetch to hit the listModels endpoint
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY}`);
        const data = await response.json();
        console.log("MODELS:", JSON.stringify(data.models.map(m => m.name), null, 2));
    } catch (e) {
        console.error("FAILED:", e.message);
    }
}
listModels();
