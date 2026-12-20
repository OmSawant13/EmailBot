// The writer's safety net: promises the user never made are removed; asked-for ones stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const { dropPromises, placeholders } = require('../services/writer');

const draft = 'Hello,\n\nI would like leave from 24 to 26 December for a family function. I will ensure my tasks are handed over before I leave. I’ll be reachable on phone for anything urgent.\n\nBest regards,\nOm';
test('invented promises are removed, the rest is untouched', () => {
    const out = dropPromises(draft, 'email my boss for leave on 24-26 Dec, family function');
    assert.doesNotMatch(out, /ensure|reachable/);
    assert.match(out, /24 to 26 December for a family function\./);
    assert.match(out, /Best regards,\nOm$/);
});
test('a promise the user asked for stays', () => {
    assert.match(dropPromises(draft, "leave 24-26 Dec, say I'll be reachable on phone"), /reachable/);
});
test('placeholders are never removed', () => {
    const d = 'Hello,\n\n[I will make sure my work is covered by whom?]\n\nThanks';
    assert.match(dropPromises(d, 'leave'), /\[I will make sure/);
});
test('blanks are found for the "fill these in" check', () => {
    assert.deepEqual(placeholders('Fix the [describe the problem] by [date]. [date]'), ['[describe the problem]', '[date]']);
});
test('promises hidden mid-sentence are caught too', () => {
    const d = 'Hello,\n\nI need leave on 24 Dec. I appreciate your understanding and will ensure any pending matters are addressed before my absence.\n\nThanks,\nOm';
    const out = dropPromises(d, 'leave on 24 Dec');
    assert.doesNotMatch(out, /ensure/);
    assert.match(out, /I need leave on 24 Dec\./);
});
test('ordinary sentences with "will" stay', () => {
    const d = 'The event will be held on 24 Dec. I will attend.';
    assert.equal(dropPromises(d, 'confirm attendance'), d);
});
