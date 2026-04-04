# 📧 EmailBot: The "Infinite Intelligence" Drafting Suite 🛡️👔✨

**EmailBot** represents the next generation of professional communication. It is an **Elite Multi-Agent Drafting Engine** designed to bridge the gap between human intent and executive-level delivery. By orchestrating multiple LLMs in a recursive "Drafter-Auditor" chain, EmailBot ensures every email is architecturally perfect, professionally toned, and contextually rich.

---

## 🧠 Why "Elite"?—The Multi-Agent Architecture

Unlike standard AI prompts that often fail or hallucinate, EmailBot uses a **3+2 Recursive Pipeline** for 100% demo-ready reliability:

### ⚙️ Generation Pipeline (3 Agents)
1. **The Drafter**: Synthesizes your situation and uploaded context (PDF/TXT) into a raw professional body.
2. **The Refiner**: Polishes the draft, ensuring the tone matches your selected persona (Friendly, Formal, etc.).
3. **The Auditor**: A final quality controller that removes placeholders and ensures structural integrity.

### 🛡️ Refinement Engine (2 Agents + Hard-Guard)
*   **The Master Editor**: Integrates your manual prompts (*"make it more technical"*, *"add bullet points"*) without losing the original context.
*   **The Continuity Auditor**: Reconstructs the email if the AI returns fragments, ensuring your core message is never deleted.
*   **Continuity Hard-Guard**: A Javascript-level verification layer that prevents "dumb" AI responses from reaching the UI.

---

## ✨ Key Features

- **👤 Identity Recall Engine**: Automatically extracts and remembers the recipient's name (e.g. *'Mr. Sameer'*, *'Professor'*) from your context, ensuring personalized greetings throughout the entire editing process.
- **🇮🇳 Hinglish Master Mode**: Native support for conversational Hinglish prompts (e.g., *"meko bukhar hai, manager ko chutti ke liye mail bhej"*).
- **📂 Multi-File Context Fusion**: Upload multiple resumes or project documents; the AI will intelligently cross-reference them to build your "Technical Pitch."
- **⚡ Smart Structural Formatting**: Enforces professional paragraph breaks (`\n\n`) across all AI outputs—no more wall-of-text drafts.
- **📧 Secure Gmail Dispatch**: Direct OAuth2 integration via Firebase & Google Cloud to send emails from your personal account.

---

## 🛠️ Tech Stack

- **Frontend:** React, Tailwind CSS, Framer Motion (for smooth UI/UX), Axios.
- **Backend:** Node.js, Express.
- **Authentication:** Firebase Auth (Google OAuth2).
- **AI Engine:** 
  - **Cloud:** Google Gemini 1.5 Flash.
  - **Local:** Ollama (Llama 3.2/3.3) for quota-free reasoning.
- **Storage:** Firebase Firestore (for detailed history logs).

---

## 🚀 Getting Started

### 1. Installation
```bash
# Install Server dependencies
cd server && npm install

# Install Client dependencies
cd ../client && npm install
```

### 2. Environment Setup
Create a `.env` file in the `server` directory:
```env
PORT=3001
GEMINI_API_KEY=your_key
ENABLE_OLLAMA=true
```

### 3. Run Locally
```bash
# Start Backend
cd server && node index.js

# Start Frontend
cd client && npm run dev
```

---

## 👨‍💻 Author
**Om Madan Sawant**  
BTech CSE (2024-28) | ITM University  
*Innovating the intersection of AI Agentic Workflow and Human Communications.* 

---

*(Engineered with 💎 by Refine-Auditor & AntiGravity)*
