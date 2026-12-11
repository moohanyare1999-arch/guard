/**
 * Minimal server-sent-events hub for live chat, duty status and notifications.
 * Clients hold one EventSource per tab; the server pushes small JSON payloads.
 */
const clients = new Map();

export function addClient(userId, res) {
  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(res);
}

export function removeClient(userId, res) {
  const set = clients.get(userId);
  if (!set) return;
  set.delete(res);
  if (!set.size) clients.delete(userId);
}

function send(res, payload) {
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    /* connection already gone */
  }
}

/** Emit to specific user ids, or to every connected client with 'all'. */
export function emit(targets, payload) {
  if (targets === 'all') {
    for (const set of clients.values()) for (const res of set) send(res, payload);
    return;
  }
  const ids = Array.isArray(targets) ? targets : [targets];
  for (const id of ids) {
    const set = clients.get(id);
    if (!set) continue;
    for (const res of set) send(res, payload);
  }
}

export function connectionCount() {
  let total = 0;
  for (const set of clients.values()) total += set.size;
  return total;
}
