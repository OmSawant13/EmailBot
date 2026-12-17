// Calendar dates in the user's time zone, not UTC: in India, UTC "today" is still
// yesterday until 5:30 AM, which put exams on the wrong day.
// Set APP_TIMEZONE (e.g. Asia/Kolkata) in server/.env; defaults to this machine's zone.
const zone = () => process.env.APP_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone;

// YYYY-MM-DD for a timestamp (default: now).
function localDate(ts = Date.now()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
}

// "Mon, 2026-12-07" so the model can resolve "next Friday" correctly.
function todayForPrompt() {
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: zone(), weekday: 'long' }).format(new Date());
    return `${weekday}, ${localDate()}`;
}

module.exports = { localDate, todayForPrompt };
