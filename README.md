# 📧 Email AI Agent (EmailBot)

**EmailBot** is a high-performance, "Infinite Intelligence" email drafting assistant. It bridges the gap between colloquial thoughts and professional communication by leveraging a hybrid AI architecture (Google Gemini + Local Ollama LLMs). 

Whether you are a student emailing a khadoos professor or a professional negotiating with a client, EmailBot understands your **intent** and **language** (English/Hinglish) to deliver perfect drafts.

---

## ✨ Key Features

- **🧠 Infinite Intelligence:** Advanced meta-prompting that distinguishes between user instructions (*"bada likhna"*, *"politely bolo"*) and the actual email content.
- **🇮🇳 Hinglish Master Mode:** Native support for conversational Hinglish prompts (e.g., *"meko bukhar hai, manager ko chutti ke liye mail bhej"*).
- **🛡️ Multi-Model AI Chain:** 
  - **Primary:** Google Gemini 1.5 Flash (Cloud).
  - **Local Fallback:** Ollama Chain (`llama3.3`, `llama3`, `llama3.2`) for quota-free, private intelligence.
- **⚡ Smart Formatting:** Built-in "Anti-Hard-Wrap" engine ensures emails flow naturally without mid-sentence breaks.
- **📧 Secure Gmail Dispatch:** Direct OAuth2 integration via Firebase & Google Cloud to send emails from your personal account.
- **👤 Auto-Identity:** Automatically extracts your name from your Google account to sign off every draft professionally.

---

## 🛠️ Tech Stack

- **Frontend:** React, Tailwind CSS, Framer Motion (for smooth UI/UX), Axios.
- **Backend:** Node.js, Express.
- **Authentication:** Firebase Auth (Google OAuth2).
- **APIs:** Gmail API, Gemini AI API, Ollama Local API.
- **Dependencies:** `googleapis`, `@google/generative-ai`, `cors`, `dotenv`.

---

## 🚀 Getting Started

### 1. Prerequisites
- [Ollama](https://ollama.com/) installed and running.
- Google Cloud Project with **Gmail API** enabled.
- Firebase Project for Auth.

### 2. Installation
```bash
# Clone the repo
git clone git@github.com:OmSawant13/EmailBot.git

# Install Server dependencies
cd server
npm install

# Install Client dependencies
cd ../client
npm install
```

### 3. Environment Setup
Create a `.env` file in the `server` directory:
```env
PORT=5001
GEMINI_API_KEY=your_gemini_api_key
```

### 4. Running the App
```bash
# Start Backend (from /server)
npm run dev

# Start Frontend (from /client)
npm run dev
```

---

## 🛡️ Setup Requirements
To use the "Send" feature, ensure the **Gmail API** is enabled in your Google Cloud Console and the `https://www.googleapis.com/auth/gmail.send` scope is added.

---

## 👨‍💻 Author
**Om Madan Sawant**  
BTech CSE (2024-28)

---

*(Drafted with ❤️ by Infinite Intelligence)*
