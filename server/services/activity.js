// What the server is doing in the background for each user, so the app can show it
// ("Reading older mail 840/1500", "Sorting…") instead of looking stuck.
const tasks = new Map(); // uid -> Map(name -> { label, done, total, at })

function setTask(uid, name, label, done = null, total = null) {
    if (!tasks.has(uid)) tasks.set(uid, new Map());
    tasks.get(uid).set(name, { label, done, total, at: Date.now() });
}
function endTask(uid, name) {
    tasks.get(uid)?.delete(name);
}
function listTasks(uid) {
    return [...(tasks.get(uid)?.values() || [])];
}

module.exports = { setTask, endTask, listTasks };
