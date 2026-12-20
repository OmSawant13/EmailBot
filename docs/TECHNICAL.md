# 📧 EmailBot: a smart Gmail client

EmailBot looks and works like Gmail (inbox, threads, compose, reply, archive, search), then adds what Gmail doesn't:

- **Sections made from your own mail.** On first run it reads your recent inbox, clusters similar mails with embeddings, and an LLM proposes 4-7 sections that fit *you* (a student might get *Academics, Placements, Events, Personal*). You can rename, edit or add sections any time.
- **Sub-sections, discovered too.** Inside each section the app clusters that section's mail and the AI names 2-5 sub-sections by purpose (e.g. Academics → Schedules & Exams, Assignments & Projects, Specialization Sessions), then files each mail by sender + subject. New mail gets its sub-section in the normal sorting call.
- **Knows what each mail is.** Every mail gets a type (class, exam, assignment, meeting, event, deadline, application, job…) plus time, place and topic, in the same AI call that sorts it. Meeting, form and registration links are pulled out of the mail itself (no AI), so cards get one-tap **Join**, **Open form**, **Register** and **Add to calendar** buttons.
- **Today.** Mails that need action (exams, timetables, deadlines, interviews, payments) become cards with due dates, grouped into Today / Next 7 days / Later, whatever section they are in. Tick a card when it's handled; it comes back only if the conversation gets a new message. Unread mails from real people are listed next. Promotions, social pings and OTPs go to **Noise** and show up as a single summary line.
- **Ask your inbox (RAG).** "mera DBMS exam kab hai?" gets an answer from your own mail, with numbered sources. Search also works by meaning, not just exact words.
- **Learns from you.** Move a mail to another section and the sorter uses it as an example next time (retrieved by similarity), optionally for every future mail from that sender.
- **Fast first sort.** AI sorting runs one worker per Groq model in parallel (each model has its own free-tier budget), about 3.5x faster than one model: ~65 s for 300 mails.
- **Colors:** Notion-style by default: warm cream page (#F7F6F3), white cards, warm grey-brown text (#37352F), black buttons and Notion's tag colors for sections; dark mode uses Notion's #191919. Optional accents (Clay, Forest, Plum) in the account menu or ⌘K; compare them at `#preview/compare`.
- **Light and dark themes**, a **⌘K command palette** (jump anywhere, run actions, or ask the AI) and a layout that works on phones.
- **Keyboard first.** Gmail's shortcuts work: `j`/`k`, `o`, `e`, `#`, `s`, `r`, `a`, `f`, `c`, `/`, `g i`, `g h` (Today). Press `?` for the list.
- **MCP server.** Claude Desktop, Claude Code or any MCP client can use your smart inbox as tools.

---

## How it works

| Piece | What it does |
|---|---|
| Gmail access | Server-side Google OAuth. The server stores an encrypted refresh token, so access doesn't expire after an hour and the browser never holds a Gmail token. |
| Mirror | Recent inbox threads (summary, text, embedding, section, action flag) are mirrored to Firestore. Only threads whose Gmail `historyId` changed are re-fetched. |
| Embeddings | `multilingual-e5-small`, run locally with transformers.js (handles Hindi/Hinglish). No API key, and mail text isn't sent anywhere for embedding. |
| Sorting | Free rules first (OTPs, obvious promotions, your sender rules). Automated senders (Groww, Naukri…) get one AI look and their other mails follow, unless a mail mentions an exam, deadline or interview. The rest goes to a Groq LLM in batches of 20 with your corrections as few-shot examples. If AI is down or rate-limited, a vote of the most similar already-sorted mails decides (≈82% agreement with the AI on real mail, vs 53% for keywords). A mail written by a real person is never put in Noise. |
| Parallel AI | Batches are shared by workers on `qwen3.8-27b`, `gpt-oss-120b` and `gpt-oss-20b` (`GROQ_SORT_MODELS`). Groq's free-tier token budget is per model, so this roughly triples throughput; each model keeps one request in flight. gpt-oss uses medium reasoning, which brought its agreement up to qwen's on real mail. "Ask" uses whichever model has budget left, so it never waits behind sorting. |
| Rate limits | Gmail calls are paced per account to stay under Google's quota. Groq calls read Groq's remaining-token headers and wait for the window instead of failing (the free tier allows ~8k tokens/min). |
| Dates | "Today" and due dates use your time zone (`APP_TIMEZONE`, default: the server's), not UTC. |
| Section discovery | Deterministic (seeded) k-means over embeddings, then the LLM (temperature 0) names and merges the clusters into sections with one clear purpose each (coursework separate from events, no overlapping sections). The sorter is told the user's persona and own email domain, so mail from their own college or company is never noise. "Suggest again" in the section editor re-runs it. |
| RAG | In-memory cosine search over the user's embeddings plus a keyword boost, then the LLM answers only from the retrieved mails and cites them. |

---

## 🛠️ Tech Stack

- **Frontend:** React 19, Tailwind CSS 4, Vite
- **Backend:** Node.js, Express 5
- **Auth:** Firebase Auth (sign-in) + Google OAuth (Gmail)
- **Data:** Firestore
- **AI:** Groq (`qwen/qwen3.8-27b` for sorting, `openai/gpt-oss-120b` for answers), local `multilingual-e5-small` embeddings
- **MCP:** `@modelcontextprotocol/sdk`

---

## 🚀 Getting Started

### 1. Install
```bash
cd server && npm install
cd ../client && npm install
```

### 2. Google Cloud setup (once)
In the Google Cloud project behind your Firebase app:
1. Enable the **Gmail API**.
2. **OAuth consent screen:** add the scopes `gmail.modify`, `gmail.send` and `gmail.compose`. While the app is in *Testing*, add each Gmail account that will use it as a **test user**.
3. **Credentials → Create OAuth client ID → Web application.** Add the authorized redirect URI `http://localhost:3001/api/google/callback`. Copy the client ID and secret.
4. Put a Firebase Admin `service-account.json` in `server/` (git-ignored).

### 3. Environment
Copy `server/.env.example` to `server/.env` and fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_SECRET` and `GROQ_API_KEY`.
The client reads the backend URL from `VITE_API_URL` (default `http://localhost:3001`).

### 4. Run
```bash
cd server && npm run dev     # first start downloads the embedding model (~120 MB)
cd client && npm run dev     # http://localhost:5173
```
Sign in, connect Gmail, and press **Start** to let EmailBot read your recent mail and propose sections.

### 5. MCP (optional)
Add this to your MCP client config (for example Claude Desktop's `claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "emailbot": {
      "command": "node",
      "args": ["/absolute/path/to/Email/server/mcp.js"],
      "env": { "EMAILBOT_USER_EMAIL": "the-google-account-you-signed-in-with@gmail.com" }
    }
  }
}
```
Tools: `get_today`, `list_sections`, `list_section`, `search_mail`, `read_thread`, `ask_inbox`, `create_draft` (saves a draft, never sends), `sync_inbox`.

### Design preview (dev only)

With the client running, open `http://localhost:5173/#preview/today` to see screens with sample data, no sign-in needed: `today`, `list`, `select`, `palette`, `keys`, `setup`, `proposed`, `editor`, `connect`, `login`. Add `/light` or `/dark` to force a theme, and a palette after it (e.g. `#preview/list/dark/rose`). Not part of production builds.

### Project Structure
```
server/
  index.js              app wiring
  mcp.js                MCP server (stdio)
  config/               firebase, google oauth, ai (groq + embeddings)
  middleware/           firebase auth, gmail client
  routes/               google (connect), mail (gmail ops), smart (sections, today, ask), draft (paused AI writer)
  services/             gmail, gmailAccount, store, sync, classifier, sections, rag, overview
client/src/
  App.jsx               auth → connect Gmail → setup → mailbox
  api.js                API client
  components/mail/      TopBar, Sidebar, ThreadList, ThreadView, Composer, TodayView, AskView, Setup, Toast
```

### Privacy note
To sort and search, EmailBot stores recent mail text and embeddings in Firestore under your user. Publishing this for other people needs a privacy policy and, for the Gmail scopes, Google's app verification and security assessment.

---

## 👨‍💻 Author
**Om Madan Sawant**  
BTech CSE (2024-28) | ITM University  
*Innovating the intersection of AI Agentic Workflow and Human Communications.* 

---

*(Engineered with 💎 by Refine-Auditor & AntiGravity)*
