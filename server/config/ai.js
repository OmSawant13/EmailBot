// AI providers.
//   Text: Groq (OpenAI-compatible API). Set in server/.env:
//     GROQ_API_KEY
//     GROQ_TEXT_MODEL    sorting, section discovery   (default qwen/qwen3.8-27b)
//     GROQ_ANSWER_MODEL  "Ask your inbox" answers      (default openai/gpt-oss-120b)
//   Embeddings (RAG): a multilingual model run locally with transformers.js, so no
//   API key and mail text never leaves the server for embedding. First use downloads
//   ~120MB into server/.models.
const path = require('path');

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const TEXT_MODEL = process.env.GROQ_TEXT_MODEL || 'qwen/qwen3.8-27b';
const ANSWER_MODEL = process.env.GROQ_ANSWER_MODEL || 'openai/gpt-oss-120b';
// Sorting runs one worker per model in parallel: Groq's free-tier token budget is per
// model, so three models ≈ 3x the throughput. All three were checked against real mail
// (gpt-oss needs "medium" reasoning to match qwen's accuracy).
const SORT_MODELS = (process.env.GROQ_SORT_MODELS || `${TEXT_MODEL},openai/gpt-oss-120b,openai/gpt-oss-20b`)
    .split(',').map((m) => m.trim()).filter(Boolean);
const EMBED_MODEL = process.env.EMBED_MODEL || 'Xenova/multilingual-e5-small';
const EMBED_DIM = 384;

const aiEnabled = () => Boolean(process.env.GROQ_API_KEY);

// After a hard failure (bad key, no credit) skip AI for a while instead of failing every call.
let disabledUntil = 0;
let lastError = null;
const aiAvailable = () => aiEnabled() && Date.now() > disabledUntil;
const aiStatus = () => ({ enabled: aiEnabled(), available: aiAvailable(), lastError });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Groq's free tier allows only ~8k tokens/min per model. We read its rate-limit headers
// and wait for the window to reset before a call that wouldn't fit, instead of failing.
const budget = new Map(); // model -> { remaining, resetAt }
function parseDuration(s = '') {
    let ms = 0;
    for (const [, n, unit] of String(s).matchAll(/([\d.]+)(ms|s|m|h)/g)) {
        ms += Number(n) * { ms: 1, s: 1000, m: 60000, h: 3600000 }[unit];
    }
    return ms;
}
// Thrown when an interactive request would have to wait longer than it may (the caller tries another model).
class AiBusyError extends Error {}
async function waitForBudget(model, estimate, maxWaitMs = Infinity) {
    const b = budget.get(model);
    if (!b || b.remaining >= estimate) return;
    const wait = b.resetAt - Date.now();
    if (wait > maxWaitMs) throw new AiBusyError(`${model} busy for ${Math.ceil(wait / 1000)}s`);
    if (wait > 0) {
        console.warn(`[AI] waiting ${Math.ceil(wait / 1000)}s for Groq token budget`);
        await sleep(Math.min(wait + 250, 65000));
    }
    budget.delete(model);
}
// Remaining tokens we know of for a model (Infinity if unknown or the window has reset).
function budgetLeft(model) {
    const b = budget.get(model);
    return !b || b.resetAt <= Date.now() ? Infinity : b.remaining;
}
// Of several models, the first that has room for this request right now (else the first).
function pickModel(models, estimate) {
    return models.find((m) => budgetLeft(m) >= estimate) || models[0];
}

// One request in flight per model for background work (sorting), so parallel workers
// can't overdraw the same budget and get 429s. Interactive calls (Ask) skip the queue.
const lanes = new Map();
function inLane(model, fn) {
    const run = (lanes.get(model) || Promise.resolve()).then(fn, fn);
    lanes.set(model, run.catch(() => {}));
    return run;
}

function recordBudget(model, headers) {
    const remaining = Number(headers.get('x-ratelimit-remaining-tokens'));
    if (!Number.isFinite(remaining)) return;
    budget.set(model, { remaining, resetAt: Date.now() + parseDuration(headers.get('x-ratelimit-reset-tokens')) });
}

// model may be a list: the first with budget left is used (Ask falls back this way
// instead of waiting behind a busy model). background: true queues per model.
async function chat(messages, { model = TEXT_MODEL, background = false, ...opts } = {}) {
    if (!aiAvailable()) throw new Error('AI unavailable');
    // Rough token estimate: ~3.5 chars per token in, plus the expected answer size.
    const estimate = Math.ceil(messages.reduce((n, m) => n + m.content.length, 0) / 3.5) + Math.min(opts.maxTokens || 4096, 1500);
    const chosen = Array.isArray(model) ? pickModel(model, estimate) : model;
    const run = () => callGroq(messages, chosen, estimate, opts);
    return background ? inLane(chosen, run) : run();
}

// Free-tier OUTPUT tokens-per-minute caps that Groq enforces on max_tokens itself (a request
// asking for more is rejected outright). Requests are clamped to fit.
const OUTPUT_CAP = { 'qwen/qwen3.8-27b': 950 };

// maxWaitMs: how long an interactive caller is willing to wait for this model (background: no limit).
async function callGroq(messages, model, estimate, { json = false, temperature = 0, maxTokens = 4096, reasoningEffort = 'low', maxWaitMs = Infinity } = {}) {
    if (OUTPUT_CAP[model]) maxTokens = Math.min(maxTokens, OUTPUT_CAP[model]);
    for (let attempt = 0; ; attempt++) {
        await waitForBudget(model, estimate, maxWaitMs);
        const res = await fetch(GROQ_URL, {
            method: 'POST',
            headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'content-type': 'application/json' },
            body: JSON.stringify({
                model, messages, temperature, max_tokens: maxTokens,
                ...(json ? { response_format: { type: 'json_object' } } : {}),
                // gpt-oss models reason before answering; keep that short for simple tasks.
                ...(/gpt-oss/.test(model) ? { reasoning_effort: reasoningEffort } : {}),
            }),
            signal: AbortSignal.timeout(60000),
        });
        recordBudget(model, res.headers);
        const body = await res.json().catch(() => ({}));
        if (res.ok) {
            lastError = null;
            return body.choices?.[0]?.message?.content || '';
        }
        const message = body.error?.message || `Groq HTTP ${res.status}`;
        // Rate limited: Groq says how long to wait. Retry a few times.
        if (res.status === 429 && attempt < 6) {
            const wait = Number(res.headers.get('retry-after')) * 1000 || 5000 * (attempt + 1);
            if (wait > maxWaitMs) throw new AiBusyError(`${model} rate-limited for ${Math.ceil(wait / 1000)}s`);
            await sleep(Math.min(wait, 65000));
            continue;
        }
        lastError = message.slice(0, 200);
        if ([401, 403].includes(res.status)) disabledUntil = Date.now() + 5 * 60 * 1000;
        throw new Error(message);
    }
}

// Strips <think>…</think> blocks some reasoning models emit.
const stripThinking = (text) => text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();

async function generateJSON(system, prompt, opts = {}) {
    const text = await chat([{ role: 'system', content: system }, { role: 'user', content: prompt }], { ...opts, json: true });
    return JSON.parse(stripThinking(text));
}

// Someone is waiting on screen (Ask): each model gets a few seconds of waiting for its budget at
// most, then the next model is tried; if all are busy, fail fast with a clear message.
async function generateText(system, prompt, opts = {}) {
    const models = [ANSWER_MODEL, ...SORT_MODELS.filter((m) => m !== ANSWER_MODEL)];
    let last = null;
    for (const model of models) {
        try {
            const text = await chat([{ role: 'system', content: system }, { role: 'user', content: prompt }],
                { model, temperature: 0.2, maxWaitMs: 8000, ...opts });
            return stripThinking(text);
        } catch (err) {
            last = err;
            if (!(err instanceof AiBusyError) && !/rate limit|429|tokens per (day|minute)/i.test(err.message)) throw err;
        }
    }
    const busy = new Error('The AI is busy right now. Try again in a minute.');
    busy.busy = true;
    busy.cause = last;
    throw busy;
}

// ---------------------------------------------------------------- embeddings
let extractorPromise = null;
function extractor() {
    if (!extractorPromise) {
        extractorPromise = (async () => {
            const { pipeline, env } = await import('@huggingface/transformers');
            env.cacheDir = path.join(__dirname, '..', '.models');
            // Constrain ONNX thread pools & memory arena on small cloud containers (e.g. Render 512 MB).
            if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;
            const lowMem = Boolean(process.env.RENDER || process.env.LOW_MEMORY);
            console.log(`[AI] Loading embedding model ${EMBED_MODEL} (first run downloads it)…`);
            const ex = await pipeline('feature-extraction', EMBED_MODEL, {
                dtype: 'q8',
                ...(lowMem ? { session_options: { intra_op_num_threads: 1, inter_op_num_threads: 1, enable_cpu_mem_arena: false } } : {}),
            });
            console.log('[AI] Embedding model ready');
            return ex;
        })().catch((err) => {
            extractorPromise = null;
            throw err;
        });
    }
    return extractorPromise;
}

// e5 models expect "query: " for questions and "passage: " for documents.
// Returns unit-length vectors, so cosine similarity is a plain dot product.
async function embed(texts, kind = 'passage') {
    const ex = await extractor();
    const out = [];
    for (let i = 0; i < texts.length; i += 16) {
        const batch = texts.slice(i, i + 16).map((t) => `${kind}: ${t.slice(0, 1500)}`);
        const tensor = await ex(batch, { pooling: 'mean', normalize: true });
        out.push(...tensor.tolist());
    }
    return out;
}

function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
}

module.exports = {
    AiBusyError,
    TEXT_MODEL, ANSWER_MODEL, EMBED_DIM,
    SORT_MODELS, aiEnabled, aiAvailable, aiStatus, chat, generateJSON, generateText, embed, dot, warmEmbeddings: extractor,
};
