# 📬 EmailBot

**Never miss what matters in your inbox.**

EmailBot works on top of your Gmail. It reads your mail for you and tells you what actually matters: the result that came out, the deadline due today, the meeting that moved, the scam you shouldn't click. Everything else is quietly filed away.

You keep using Gmail. Nothing moves out of it, nothing is deleted, and EmailBot never sends an email on its own.

> 🧪 **Status: pilot.** EmailBot works today and is being tested with a small group. See [What it can't do yet](#-what-it-cant-do-yet) before relying on it.

---

## 📑 Contents

1. [The problem it solves](#-the-problem-it-solves)
2. [What you see when you open it](#-what-you-see-when-you-open-it)
3. [Features, one by one](#-features-one-by-one)
4. [How long things stay on your screen](#-how-long-things-stay-on-your-screen)
5. [Getting started](#-getting-started)
6. [Your data and privacy](#-your-data-and-privacy)
7. [How we check that it works](#-how-we-check-that-it-works)
8. [What it can't do yet](#-what-it-cant-do-yet)
9. [Questions people ask](#-questions-people-ask)
10. [For the person setting it up](#-for-the-person-setting-it-up)

---

## 🎯 The problem it solves

Most inboxes are a long list where everything looks equally important. A job alert, a newsletter and your exam result all arrive the same way, so the important one gets buried. People end up either reading everything (slow) or skimming (and missing things).

EmailBot reads every mail and answers three questions for you:

1. ⭐ **Does this matter to you?** (a result, an offer, money, a change to your plans)
2. 📌 **Do you have to do something?** (submit, pay, reply, attend, and by when)
3. 🛡 **Is it safe?** (or is it trying to trick you)

It works the same way for a student, an office worker or a business owner. It learns the kinds of mail *you* get; nothing is set up for one type of person.

---

## 👀 What you see when you open it

The first screen is **Today**. From top to bottom:

| Part of the screen | What it shows |
|---|---|
| **Greeting and one-line summary** | "2 important updates, 5 things need you (1 overdue). Next up: Submit lab report, due today." |
| **▶ Play your brief** | Your day as a 30-second story you tap through. |
| **This week** | A strip of the next 7 days. Tap a day to see what's due or happening. |
| **Important** | Things you should *know*, even if there's nothing to do: results, offers, rejections, money in or out, account alerts, meetings that moved. When nothing is new, one line links to all of them. |
| **Needs you** | Things you have to *do*, grouped as Overdue, Today, This week and Later. Tick ✓ when done. |
| **Back from snooze** | Mail you snoozed, back at the time you picked. |
| **Waiting on you** | People who wrote to *you* personally and are waiting for a reply. |
| **Your reminders** | Reminders you set yourself. |
| **Waiting on others** | People you wrote to who haven't replied yet. |
| **Done recently / Older tasks** | What's finished (with Undo), and older tasks, folded away. |
| **Your sections** | A short summary of each section of your inbox. |

On the left: **Today**, **⭐ Important** (every important mail, kept for good), your **Calendar**, the normal mail menu (Inbox, Sent, Drafts…) and your **sections**. Click the EmailBot logo to come back to Today from anywhere.

---

## ✨ Features, one by one

### 🗂 1. Sections made from your own mail
When you first connect Gmail, EmailBot reads your recent mail and suggests sections that fit you. A student might get *Exams & Results, Placements, Events*. A shop owner might get *Orders, Suppliers, Payments*. You can rename, change or add sections any time.

Inside a section there are smaller groups too (for example *Hackathons*, *Workshops*, *Exams & Results*). The number next to each one is how many are **unread**.

### ⭐ 2. Important: things you should know
Some mail asks nothing of you but matters a lot: "Your Semester 5 results are out", "Salary credited", "Your flight is cancelled", "Leave approved". These appear at the **top of Today** with a one-line summary, marked **New** until you open them.

- Press **✓ Got it** to clear one.
- Mail that only *looks* like a promotion is checked too. If it turns out to matter, it's shown with "found in Noise".
- **Sidebar → ⭐ Important** keeps *every* important mail, for good: newest first, each with its one-line summary and section. Today shows what's new; this is where you find "that result mail from two weeks ago".

### 📌 3. Needs you: things you have to do
Deadlines, payments, forms, interviews and replies become cards with their date. Each card says what to do ("Submit DBMS assignment"), when, and from whom, with buttons like **Join**, **Open form** and **Add to calendar** when the mail has them.

- **Tick ✓** when it's done. Nothing new jumps in to fill the gap.
- **Done automatically:** if you already replied, sent the file, or a later mail confirms it ("payment received"), the card closes by itself and tells you why. You can undo that.
- Dates are read from the day the mail was **sent**. An old mail saying "meeting today" is about that day, not today.

### ☀️ 4. Morning brief
Every morning (8:00 AM by default, you can change it) EmailBot sends your day: what's important, what's due, what's on your schedule, and what it blocked. You get it as a notification or a Telegram message, and in the app as a story you tap through. On a quiet day it simply says "Nothing needs you today."

### 🔔 5. Alerts on your phone and computer
When something important arrives, EmailBot tells you within a couple of minutes, **even when the app is closed**:

- ⭐ Important news ("Your Sem 5 results are out")
- 📌 Something due today or tomorrow
- ⚠️ A likely scam

Alerts can go to:
- 📱 **Telegram** (on your phone)
- 💻 **Browser notifications** (on a computer or an Android phone)

Each mail alerts you only once. You choose what to be alerted about in **Settings → Alerts**.

### 🛡 6. Scam shield
EmailBot checks whether a mail really comes from who it claims, whether links lead somewhere other than they say, and whether the mail asks for money, a fee, an OTP or a password. A likely scam gets a warning banner, and any "task" in it (like "pay ₹399 to start your internship") is held back. If it's actually fine, press **It's safe**.

It stays quiet on normal mail from your own college or company, newsletters and well-known services.

### 🔑 7. One-time codes (OTP)
When a login or verification code arrives, a small card shows the code in the corner of the screen with a **Copy** button, for **20 minutes**. After that it disappears and the mail stays in Noise. Codes are **never** sent to Telegram, notifications or the brief, so your logins can't leak through another app.

### 📅 8. Calendar and reminders
The **Calendar** shows every date found in your mail (exams, interviews, deadlines, events), your own reminders and your scheduled emails. Tap any day to see its list.

Set a reminder on any mail (the 🔔 button) or from Today (**+ Reminder**). At that time you get a pop-up with a sound (and an email to yourself if you choose). It stays until you press **Done** or **Remind me later**.

### ✍️ 9. Write with AI
In Compose, press **✨ Write with AI** and describe the email in one line, for example *"ask my manager for leave on 24–26 Dec for a family function"*.

- You get **3 drafts**: Formal, Short and Warm. Pick one and edit it freely.
- Adjust it with one tap: **Shorter, More polite, More formal, Hinglish** (with Undo).
- In a reply, it reads the mail you're answering.
- It **never makes up facts**: missing details become blanks like **[reason]**, and EmailBot asks before sending if a blank is still unfilled.
- It **never makes promises for you** (like "I'll be reachable") unless you asked for them.
- It **never sends**. You always press Send yourself.

Compose also has a **full-screen** mode (⤢) for long emails.

### 🔍 10. Ask your inbox
Type a question in the search bar and press **Ask**: *"When is my DBMS exam?"*, *"What did the bank say about my refund?"*. The answer comes from your own mail, with links to the mails it used. Hindi and Hinglish questions work too. Normal search also finds mail by meaning, not just exact words.

### 🎓 11. Teach it
EmailBot gets better as you correct it:

- **Move a mail to another section**, and similar mail goes there next time (you can make it a rule for that sender).
- On an Important card or inside a mail: **Not important** or **Always important** for that sender. Your choice always beats the AI. Telegram alerts have a 👎 *Not important* button too.
- See and remove your rules in **Settings → Your rules**.

### 🔇 12. Noise
Promotions, social media notifications and other bulk mail go to **Noise**, so they don't crowd your inbox. They're still there if you want them. A one-click **Unsubscribe** is offered when the sender supports it.

### 🧰 13. Everyday email tools
Everything you'd expect from Gmail: reply, reply all, forward, attachments, archive, star, mark unread, search, plus:

- **Snooze** a mail until later; it comes back to the top when it's time.
- **Send later** at a chosen time.
- **Undo send** for a few seconds after pressing Send.
- **Keyboard shortcuts** like Gmail's (press `?` to see them), and **⌘K** to jump anywhere.
- **Resize the sidebar** by dragging its edge (double-click to reset); EmailBot remembers the width.
- Light and dark themes. Works on phones.

---

## ⏳ How long things stay on your screen

Nothing is ever deleted. When something leaves Today, it's still in its section, in search, and (if it has a date) on the calendar. Older tasks are listed under **Older tasks** at the bottom of Today.

| What | Stays on Today… |
|---|---|
| **Important news** | Until you press **Got it**. If you don't: up to 7 days while unread, 3 days after you open it. It stays in **Sidebar → ⭐ Important** for good. |
| **A task a person gave you** (manager, teacher, client) | Until you tick it. If it's past its deadline, it stays as **Overdue** for 14 days. |
| **A deadline set by a website or system** (application form, portal) | Until you tick it. After the deadline it stays as **Overdue** for 3 days (these deadlines usually close). |
| **A meeting, interview, exam or event** | Until it has happened. |
| **Info with a date** (timetable released) | Shown from 2 days before the date. |
| **A task with no date** | 7 days from when it arrived. |
| **One-time code (OTP)** | 20 minutes. |

---

## 🚀 Getting started

1. **Open EmailBot and sign in with Google.**
2. **Connect Gmail.** Google will ask for permission to read and manage your mail. This is needed to sort it, send replies and archive.
3. **Choose your sections.** EmailBot suggests them from your recent mail (about a minute). Keep, rename or change them, then press **Sort my email**.
4. **Turn on alerts** in **Settings → Alerts**:
   - **This browser → Turn on** for notifications on this computer or phone.
   - **Telegram → Connect**, then tap **Start** in Telegram.
   - Press **Send a test alert** to check.
5. **Set your morning brief time** in the same place (default 8:00 AM).

That's it. Open **Today** whenever you want to know what matters.

---

## 🔒 Your data and privacy

Plainly, here is what happens with your mail:

- **A copy of your recent mail** (up to your newest 1,500 conversations) is kept in EmailBot's database (Neon Postgres, hosted in Singapore) so sorting, search and Ask are fast. Your mail stays in Gmail as it was.
- **To understand a mail, its text is sent to an AI service (Groq).** That's how EmailBot knows what a mail says. Teams using this for work should check this with their IT department first.
- **Your Gmail access key and the content of your mail are stored encrypted** (subject, text, previews, attachment text, summaries). Even someone with access to the database can't read them. Your Gmail password is never seen or stored.
- **The app itself has limited database access:** it can read and save mail records, but it can't delete tables or change how the database is built.
- ✋ **EmailBot never sends an email by itself.** Every email is sent only when you press Send (or at the time you scheduled).
- 🔑 **One-time codes never leave the app** (no Telegram, no notifications).
- 🗑 **Delete everything** in **Settings → Your data**. This removes all EmailBot data about you and disconnects Gmail. Your Gmail itself is not touched.

---

## ✅ How we check that it works

EmailBot is checked automatically every time it changes:

- **86 automatic checks of its rules.** For example: an old "meeting today" mail is not shown as due today; your manager's overdue task stays until you tick it; a scam's task is never shown; a code disappears after 20 minutes; stored mail decrypts exactly and can't be tampered with.
- **30 real-style emails** (student, office, bank, travel, court, family, shopping, marketing) checked against the correct answer for importance, dates, tasks and scams. Current score: **30 of 30**.
- **31 checks of Write with AI**: right dates, no made-up names or promises, blanks for missing details, ignores hidden instructions inside a mail. Current score: **31 of 31**.

These checks are a good sign, but they're not a guarantee: AI can still make mistakes on mail it hasn't seen before. That's why every automatic decision shows its reason and can be undone, and why you can teach it with **Always important** / **Not important**.

---

## 🚧 What it can't do yet

Being honest about the current limits:

- **It needs its server to be running.** In the current pilot it runs on one computer: if that computer is off or asleep, alerts and the morning brief pause and catch up when it's back.
- **Gmail sign-in expires every 7 days** and only 100 people can use it, until Google approves the app (a review process that takes time).
- **The AI service has daily limits.** On a busy day, some mails may be understood a little later than usual.
- **Only your inbox's newest 1,500 conversations** are inside EmailBot. Older mail is still in Gmail but isn't searched by Ask.
- **iPhone notifications** need extra setup that isn't done yet (Telegram works on iPhone).
- **WhatsApp alerts** aren't available yet.
- It has been tested mainly on one real inbox so far. The pilot is meant to test it on more.

---

## 💬 Questions people ask

**Do I have to stop using Gmail?**
No. EmailBot works on top of Gmail. Anything you do in one shows up in the other.

**Will it ever send an email without me?**
No. Even Write with AI only fills in a draft. You press Send.

**What if it marks something important that isn't?**
Press **Not important** on it. That sender won't be marked important again.

**What if it misses something important?**
Open the mail and press **Always important**. Everything from that sender will be shown from then on. Mail in Noise is checked too, so a misfiled result is still caught.

**Why did a task disappear by itself?**
Either it was done automatically (you'll find it under **Done recently** with the reason, and you can undo it), or its time on Today ended (see the table above). It's never deleted.

**How do alerts work?**
In **Settings → Alerts**, turn on notifications for this browser or connect Telegram. You get a message when something important arrives, when a task is due today or tomorrow, or when a mail looks like a scam, plus a morning brief at the time you choose. Each mail alerts you once.

**Is my OTP safe?**
Codes are shown only inside the app, for 20 minutes, and never sent anywhere else.

**Does it understand Hindi or Hinglish?**
Yes, for reading mail and for Ask. Write with AI can also write in Hinglish.

---

## 🔧 For the person setting it up

This part is for whoever runs EmailBot. The technical design is described in [docs/TECHNICAL.md](docs/TECHNICAL.md) (parts of it describe an earlier version).

**You need:** Node.js 22.5 or newer, a Neon Postgres database (free plan is enough for a pilot), a Google Cloud project with the Gmail API turned on, a Firebase project (for sign-in), and a Groq API key. Telegram is optional.

1. **Settings:** copy `server/.env.example` to `server/.env` and fill it in. Each line in that file explains what it's for. Never share or commit `.env`.
   - **Database:** link your Neon project and pull its connection strings (the comments in `.env.example` show the two commands). The tables are created automatically on first start, or with `npm run db:migrate`.
   - **Moving from the old local SQLite store?** Run `npm run db:copy-sqlite` once. It copies everything into Neon and checks the copy; the SQLite file is only read.
   - **Upgrading older data:** `npm run db:upgrade-storage` moves embeddings into the compact pgvector column and encrypts stored mail content, checking every row. New data is stored this way automatically.
   - **Testing:** use the Neon `dev` branch (`neon checkout dev`) so tests never touch real data.
2. **Start the server:**
   ```
   cd server
   npm install
   npm run dev
   ```
3. **Start the app** (in a second window):
   ```
   cd client
   npm install
   npm run dev
   ```
4. Open **http://localhost:5173**.

**Good to know when running it:**
- **Keep `APP_SECRET` safe and backed up.** It encrypts Gmail sign-ins *and* stored mail content. If it's lost, stored mail text can't be read (it can be re-synced from Gmail, but users must reconnect).
- **Use a limited database role for the app** (`emailbot_app`, read/write rows only). `.env.example` shows the two commands. Schema changes use the owner connection (`DATABASE_URL_UNPOOLED`).
- **Neon free plan:** 1 GB storage and 100 compute hours per project per month, 5 GB of data transfer. EmailBot lets the database sleep when nothing is happening, and keeps a fast copy in the server's memory. Check usage in the Neon Console during a pilot.
- **After a restart,** screens are ready in well under a second; search data (embeddings, mail text) finishes loading in the background within about a minute.
- **Never paste a database URL, token or key into chat or a ticket.** If one leaks, reset it (`neon roles reset-password <role>`) and update `.env`.

**Checks before you change anything:**
```
cd server
npm test              # the 86 rule checks (fast, free)
npm run eval          # the 30 real-style emails (uses a little AI quota)
npm run eval:writer   # Write with AI checks (uses a little AI quota)
```
