const { GoogleGenerativeAI } = require("@google/generative-ai");
require('dotenv').config();

async function list() {
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    try {
        console.log("Listing models...");
        // ListModels is not as simple in the JS SDK, let's try a direct fetch or search
        // Use a modern confirmed model
        const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
        const result = await model.generateContent("Hi");
        console.log("Gemini Pro SUCCESS!");
    } catch (e) {
        console.error("Gemini Pro FAILED:", e.message);
    }
}
list();
