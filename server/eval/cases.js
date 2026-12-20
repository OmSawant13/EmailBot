// Labelled mails for the AI evaluation. Mixed on purpose: work, study, money, travel, legal, personal.
// "should" cases must pass; "must not" cases catch false alarms. Ambiguous mails are left out.
const M = (from, subject, text, o = {}) => ({ from: { name: from.split('<')[0].trim(), email: (from.match(/<(.+)>/) || [])[1] }, subject, text, recipients: 1, ...o });

const importance = [
    // should be HIGH
    ['high', M('Exam Cell <exams@univ.edu>', 'Result Declaration – Semester 5 (2026)', 'The results of Semester 5 examinations have been declared. View them on the student portal.', { recipients: 200 })],
    ['high', M('HDFC Bank <alerts@hdfcbank.net>', 'Salary credited', 'Rs 45,000 has been credited to your account XX1234 on 19-12-2026.')],
    ['high', M('Acme Careers <careers@acme.com>', 'Update on your application', 'Unfortunately we will not be moving forward with your application at this time.')],
    ['high', M('Google <no-reply@accounts.google.com>', 'Security alert', 'A new sign-in on Windows. If this was not you, secure your account now.')],
    ['high', M('Priya Sharma <priya.sharma@company.com>', 'Client review moved to 4 PM', 'Heads-up: the client review is now at 4 PM instead of 11. Same room.')],
    ['high', M('Amazon <shipment-tracking@amazon.in>', 'Refund issued for your return', 'Your refund of ₹1,240 for the returned headphones has been issued.')],
    ['high', M('City Court <noreply@ecourts.gov.in>', 'Hearing date changed', 'The hearing in case 1123/2026 has been rescheduled to 12 January 2027.')],
    ['high', M('IndiGo <noreply@goindigo.in>', 'Flight 6E 203 cancelled', 'We regret that your flight 6E 203 on 22 Dec has been cancelled. Choose a refund or rebooking.')],
    ['high', M('HR Portal <hr@company.com>', 'Leave request approved', 'Your leave from 24 Dec to 2 Jan has been approved by your manager.')],
    ['high', M('Admissions <admissions@uni.ac.uk>', 'Offer of admission – MSc Computer Science', 'We are delighted to offer you a place on the MSc Computer Science programme starting September 2027.')],
    ['high', M('Netflix <info@account.netflix.com>', 'Your payment failed', 'We could not process your payment. Update your payment method to keep watching.')],
    ['high', M('Mom <sunita.s@gmail.com>', 'call me', 'Beta call me when you are free, it is about grandpa.')],
    // must NOT be high
    ['low', M('Internshala <student@updates.internshala.com>', 'Top internships of the week matching your profile', 'Check out these 20 internships we picked for you.', { bulk: true })],
    ['low', M('LinkedIn <jobs-noreply@linkedin.com>', 'You may be a fit for Full Stack Developer at XYZ', 'Apply now, 52 applicants.', { bulk: true })],
    ['low', M('Medium Daily Digest <noreply@medium.com>', '10 stories you will love', 'Today’s highlights from writers you follow.', { bulk: true })],
    ['low', M('College Admin <admin@univ.edu>', 'Faculty Feedback Survey – All Batches', 'Please fill the faculty feedback survey by Friday.', { recipients: 300 })],
    ['low', M('Swiggy <noreply@swiggy.in>', 'Flat 60% off this weekend!', 'Order now and save big.', { bulk: true })],
    ['low', M('LinkedIn <notifications-noreply@linkedin.com>', '5 people viewed your profile', 'See who is looking at your profile.', { bulk: true })],
    ['low', M('SaaS Vendor <events@vendor.io>', 'Join our webinar: AI for sales teams', 'Register for our free webinar next Thursday.', { bulk: true })],
    ['low', M('Spotify <no-reply@spotify.com>', 'Your 2026 Wrapped is here', 'See your top songs of the year.', { bulk: true })],
];

// Classifier: dates anchored to the sent day, tasks vs not, scam types. sent = when the mail was sent.
const classify = [
    { name: 'old "today" meeting keeps its own date', sent: '2026-08-24T11:50', mail: M('Dean <dean@univ.edu>', 'Club meeting', 'A short meeting for members will take place in CLASSROOM 3 TODAY at 1.30 PM.', { recipients: 40 }), expect: { due: '2026-08-24' } },
    { name: '"due tomorrow" two weeks ago', sent: '2026-12-04T09:00', mail: M('Internshala <student@internshala.com>', 'Assignment due', 'Your assignment from Jolly Healthcare is due tomorrow. Submit now.'), expect: { due: '2026-12-05', action: true } },
    { name: 'explicit future interview date', sent: '2026-12-18T10:00', mail: M('Talent <talent@acme.com>', 'Interview scheduled', 'Your interview is on 15 January 2027 at 11:00 AM on Google Meet.'), expect: { due: '2027-01-15', action: true, kind: 'attend' } },
    { name: 'invoice due "by Friday" from a Saturday', sent: '2026-12-19T10:00', mail: M('Accounts <accounts@supplier.com>', 'Invoice #482', 'Please pay invoice #482 of ₹12,000 by Friday.'), expect: { due: '2026-12-25', action: true, kind: 'pay' } },
    { name: 'a person asks for slides before tomorrow', sent: '2026-12-19T18:00', mail: M('Rahul Mehta <rahul@company.com>', 'slides', 'Can you send me the slides before tomorrow’s meeting?', { isPerson: true }), expect: { due: '2026-12-20', action: true } },
    { name: 'newsletter is not a task', sent: '2026-12-19T08:00', mail: M('The Hustle <news@thehustle.co>', 'The future of AI chips', 'Good morning! Today we look at why chips are the new oil…', { bulk: true }), expect: { action: false } },
    { name: 'weekly series is not a dated task now', sent: '2026-08-20T09:00', mail: M('Calendar <calendar-notification@google.com>', 'Invitation: Standup @ Weekly on Monday 10am', 'Standup, weekly on Monday 10am–10:15am. Join with Google Meet.'), expect: { notFutureDue: true } },
    { name: 'fee for a job is a scam (fee)', sent: '2026-12-09T10:00', mail: M('HR <hr@qubrik.in>', 'Complete your onboarding', 'Thank you for accepting the internship. Please pay Rs. 399 using the link below to receive your team details.'), expect: { scamType: 'fee', warned: true } },
    { name: 'asking for bank details to PAY a prize is not a scam', sent: '2026-12-09T10:00', mail: M('Innovation Cell <innovation@univ.edu>', 'Prize disbursal', 'Congratulations on winning! Please share your bank account details so we can transfer the prize money.', { recipients: 3 }), expect: { warned: false } },
    { name: 'a colleague’s calendar invite is not a scam', sent: '2026-11-20T10:00', mail: M('Mark Z <markzuckurburg2024@univ.edu>', 'Invitation: Mark Zuckerberg @ Mon Nov 23', 'You have been invited to a meeting. Join with Google Meet.'), expect: { warned: false } },
];

module.exports = { importance, classify };
