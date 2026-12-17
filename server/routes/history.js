// GET /api/history — returns only the authenticated user's sent emails.
const express = require('express');
const { db } = require('../config/firebase');
const { verifyFirebaseToken } = require('../middleware/auth');

const router = express.Router();

router.get('/history', verifyFirebaseToken, async (req, res) => {
    if (!db) return res.json([]); // Firestore disconnected
    try {
        // Filter by the verified sender only. We sort in memory (rather than chaining
        // .orderBy) so this works without a Firestore composite index.
        const snapshot = await db.collection('emailHistory')
            .where('userEmail', '==', req.userEmail)
            .limit(50)
            .get();

        const history = [];
        snapshot.forEach(doc => history.push({ id: doc.id, ...doc.data() }));

        history.sort((a, b) => (b.timestamp?._seconds || 0) - (a.timestamp?._seconds || 0));

        res.json(history.slice(0, 20));
    } catch (error) {
        console.error("History Fetch Error:", error);
        res.status(500).json({ error: 'Failed to fetch history' });
    }
});

module.exports = router;
