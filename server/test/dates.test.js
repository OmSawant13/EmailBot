// Dates: reading due dates out of mail text, and checking the AI's due against the mail itself.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDue, checkDue } = require('../services/dates');

const at = (d, t = '11:00') => new Date(`${d}T${t}`).getTime();
const NOW = at('2026-12-19', '10:00');

test('parseDue: full date with time', () => {
    assert.deepEqual(parseDue('Interview: Tuesday, 15 December 2026, 11:00 AM on Meet', at('2026-12-10')), { due: '2026-12-15', time: '11:00' });
});
test('parseDue: month-first and ISO', () => {
    assert.equal(parseDue('Due Dec 22 by 5 PM', at('2026-12-10')).due, '2026-12-22');
    assert.equal(parseDue('Last Date of Application: 2026-12-19 10:00:00', at('2026-12-18')).due, '2026-12-19');
});
test('parseDue: day-first numeric', () => {
    assert.equal(parseDue('Submit by 05/01/2027', at('2026-12-20')).due, '2027-01-05');
});
test('parseDue: "5 Jan" sent in December means next year', () => {
    assert.equal(parseDue('Classes resume 5 Jan', at('2026-12-20')).due, '2027-01-05');
});
test('parseDue: relative words use the mail date', () => {
    assert.equal(parseDue('meeting TODAY at 1.30 PM', at('2026-08-24')).due, '2026-08-24');
    assert.equal(parseDue('your assignment is due tomorrow', at('2026-12-04')).due, '2026-12-05');
});
test('parseDue: quoted reply headers are not the event date', () => {
    assert.equal(parseDue('Sounds good. On Sat, Dec 12, 2026 at 6:11 PM Asha wrote: see you', at('2026-12-13')), null);
});
test('parseDue: no date at all', () => {
    assert.equal(parseDue('Thanks for your application.', at('2026-12-13')), null);
});

test('checkDue: old "today" mail keeps its own date, not now', () => {
    assert.equal(checkDue('2026-12-19', 'meeting in CLASSROOM 3 TODAY at 1.30 PM', at('2026-08-24'), NOW), '2026-08-24');
});
test('checkDue: "due tomorrow" from a mail two weeks ago', () => {
    assert.equal(checkDue('2026-12-19', 'Your assignment is due tomorrow.', at('2026-12-04'), NOW), '2026-12-05');
});
test('checkDue: weekly invite resolves from the sent date', () => {
    assert.equal(checkDue('2026-12-22', 'Weekly from 12:30pm to 1pm on Thursday India Standard Time', at('2026-08-20'), NOW), '2026-08-27');
});
test('checkDue: a date written in the mail is trusted', () => {
    assert.equal(checkDue('2026-12-23', 'Research Paper Presentation on 23rd December 2026', at('2026-12-04'), NOW), '2026-12-23');
    assert.equal(checkDue('2027-01-14', 'conference on 14th January 2027', at('2026-12-10'), NOW), '2027-01-14');
});
test('checkDue: invented "today" for an old mail with no date is dropped', () => {
    assert.equal(checkDue('2026-12-19', 'Google Meet link: meet.google.com/abc', at('2026-11-02'), NOW), null);
    assert.equal(checkDue('2026-12-19', 'paused at 10:45 AM on 2026/11/02. Org created 2025-10-25', at('2026-11-02'), NOW), null);
});
test('checkDue: a computed future date with no date words is kept', () => {
    assert.equal(checkDue('2027-01-09', 'Your free cluster was suspended due to inactivity', at('2026-11-02'), NOW), '2027-01-09');
});
test('checkDue: fresh mail is left to the AI', () => {
    assert.equal(checkDue('2026-12-20', 'apply by Sunday', at('2026-12-19'), NOW), '2026-12-20');
});
test('checkDue: null stays null', () => {
    assert.equal(checkDue(null, 'today', at('2026-08-24'), NOW), null);
});
