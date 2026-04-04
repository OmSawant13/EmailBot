const pdf = require('pdf-parse');
const fs = require('fs');

async function verify() {
    console.log("--- Internal Verification Starting ---");
    
    // 1. Check module type
    console.log("Module type:", typeof pdf);
    
    // 2. Create a very minimal PDF-like buffer (or use a real one if you have it)
    // For this test, we just want to see if the function EXECUTES without throwing 
    // "pdf is not a function"
    try {
        console.log("Testing pdf-parse execution...");
        // Empty buffer will likely throw a PDF format error, but NOT a TypeError
        // which is what we are checking for.
        const dummyBuffer = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 24 Tf 100 700 Td (Hello World) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000212 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n305\n%%EOF");
        
        const data = await pdf(dummyBuffer);
        console.log("SUCCESS: Extraction triggered correctly.");
        console.log("Extracted text:", data.text.trim());
    } catch (e) {
        if (e.message.includes("is not a function")) {
            console.error("FAILURE: TypeError persists!");
        } else {
            console.log("CATCH (Expected): PDF format might be invalid, but library is FUNCTIONAL. Error:", e.message);
        }
    }
    console.log("--- Internal Verification Complete ---");
}

verify();
