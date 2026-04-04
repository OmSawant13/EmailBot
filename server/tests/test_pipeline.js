const axios = require('axios');

async function testPipeline() {
    console.log("Testing Multi-Agent Pipeline...");
    const payload = {
        situation: "I want to apply for a Senior Software Engineer role at Google. Mention my expertise in Node.js and Distributed Systems.",
        tone: "Professional",
        recipient: "Hiring Manager",
        userName: "Om Sawant",
        instructions: "Make it very short and add 'hr-tech@google.com' to BCC."
    };

    try {
        const response = await axios.post('http://localhost:3001/api/generate-draft', payload);
        console.log("--- FINAL RESPONSE ---");
        console.log(JSON.stringify(response.data, null, 2));
        
        if (response.data.body && response.data.body.includes("Om Sawant") && response.data.metadata.bcc === "hr-tech@google.com") {
            console.log("PIPELINE VERIFICATION: SUCCESS!");
        } else {
            console.log("PIPELINE VERIFICATION: FAILED (Check response content)");
        }
    } catch (e) {
        console.error("Test Failed:", e.message);
        if (e.response) {
            console.error("Server Error Data:", e.response.data);
        }
    }
}

testPipeline();
