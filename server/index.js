require('dotenv').config();
const express = require('express');
const cors = require('cors');

// Initialize Firebase Admin (Firestore + Auth) before routes load.
require('./config/firebase');

const draftRoutes = require('./routes/draft');
const emailRoutes = require('./routes/email');
const historyRoutes = require('./routes/history');
const googleRoutes = require('./routes/google');
const mailRoutes = require('./routes/mail');
const smartRoutes = require('./routes/smart');
const powerRoutes = require('./routes/power');
const alertRoutes = require('./routes/alerts');
const writeRoutes = require('./routes/write');
const live = require('./services/live');
const { startTelegramBot } = require('./services/alerts');
const scheduler = require('./services/scheduler');
const { warmEmbeddings, aiEnabled } = require('./config/ai');

const app = express();

// CORS: if ALLOWED_ORIGINS is set (comma-separated) we lock to those origins;
// otherwise we stay open for local development (current default behavior).
const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
    : null;
app.use(cors(allowedOrigins ? { origin: allowedOrigins } : {}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

const PORT = process.env.PORT || 3001;

app.get('/', (req, res) => {
    res.send('AI Email Agent: Infinite Intelligence Mode Active');
});

// API routes
app.use('/api', draftRoutes);
app.use('/api', emailRoutes);
app.use('/api', historyRoutes);
app.use('/api', googleRoutes);
// smart before mail: mail.js guards every /threads/* path with a Gmail check, and
// moving a mail between sections (/threads/:id/section) doesn't need Gmail.
app.use('/api', smartRoutes);
app.use('/api', alertRoutes);
app.use('/api', writeRoutes);
app.use('/api', powerRoutes); // before mail routes: /threads/:id/snooze etc.
app.use('/api', mailRoutes);

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (!aiEnabled()) console.warn('[AI] GROQ_API_KEY missing: sorting falls back to keywords, Ask is off.');
    // Load the local embedding model now so the first sync doesn't wait for it.
    warmEmbeddings().catch((err) => console.warn('[AI] Embedding model failed to load:', err.message));
    scheduler.start(); // snooze wake-ups, scheduled sends, waiting-on-reply
    live.startBackground(); // new mail is processed and alerted even when no tab is open
    startTelegramBot(); // only if TELEGRAM_BOT_TOKEN is set
    smartRoutes.resumeSorting().catch((err) => console.warn('[Sections] resume failed:', err.message));
});
