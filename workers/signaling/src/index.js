const ALLOWED_ORIGINS = new Set(["https://nb.baba.lat"]);
const ROOM_TTL = 10 * 60 * 1000;
const MAX_SIGNAL_BYTES = 64 * 1024;

function cors(origin) {
  const allowed = ALLOWED_ORIGINS.has(origin) || /^http:\/\/localhost(?::\d+)?$/.test(origin || "");
  return allowed ? {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  } : {};
}
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "zqcnbi-transfer-signaling" });
    if (url.pathname === "/api/rooms" && request.method === "POST") {
      if (!cors(origin)["Access-Control-Allow-Origin"]) return json({ error: "origin_not_allowed" }, 403);
      const id = env.ROOMS.newUniqueId();
      const stub = env.ROOMS.get(id);
      const response = await stub.fetch("https://room.internal/create", { method: "POST" });
      if (!response.ok) return json({ error: "room_create_failed" }, 500, cors(origin));
      const data = await response.json();
      return json({ roomId: id.toString(), token: data.token, expiresAt: data.expiresAt }, 201, cors(origin));
    }
    const match = url.pathname.match(/^\/api\/rooms\/([a-zA-Z0-9_-]+)\/ws$/);
    if (match && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      if (!ALLOWED_ORIGINS.has(origin) && !/^http:\/\/localhost(?::\d+)?$/.test(origin)) return new Response("Origin not allowed", { status: 403 });
      let id;
      try { id = env.ROOMS.idFromString(match[1]); } catch { return new Response("Invalid room", { status: 400 }); }
      return env.ROOMS.get(id).fetch(request);
    }
    return json({ error: "not_found" }, 404, cors(origin));
  }
};

export class TransferRoom {
  constructor(state, env) { this.state = state; this.env = env; }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/create") && request.method === "POST") {
      const old = await this.state.storage.get("room");
      if (old) return json({ error: "already_created" }, 409);
      const bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      const token = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
      const expiresAt = Date.now() + ROOM_TTL;
      await this.state.storage.put("room", { token, expiresAt });
      await this.state.storage.setAlarm(expiresAt);
      return json({ token, expiresAt });
    }
    if (url.pathname.endsWith("/ws") && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const room = await this.state.storage.get("room");
      const token = url.searchParams.get("token") || "";
      const role = url.searchParams.get("role") || "";
      if (!room || room.expiresAt < Date.now() || token !== room.token || !["host", "peer"].includes(role)) return new Response("Invalid or expired room", { status: 401 });
      const sockets = this.state.getWebSockets();
      if (sockets.length >= 2 || sockets.some(s => s.deserializeAttachment()?.role === role)) return new Response("Room is full", { status: 409 });
      const pair = new WebSocketPair();
      const client = pair[0], server = pair[1];
      this.state.acceptWebSocket(server);
      server.serializeAttachment({ role });
      server.send(JSON.stringify({ type: "connected", role }));
      const others = this.state.getWebSockets().filter(s => s !== server);
      if (others.length) {
        for (const socket of others) try { socket.send(JSON.stringify({ type: "peer-joined" })); } catch {}
        try { server.send(JSON.stringify({ type: "peer-joined" })); } catch {}
      }
      return new Response(null, { status: 101, webSocket: client });
    }
    return new Response("Not found", { status: 404 });
  }
  async webSocketMessage(socket, message) {
    const text = typeof message === "string" ? message : new TextDecoder().decode(message);
    if (new TextEncoder().encode(text).byteLength > MAX_SIGNAL_BYTES) { socket.close(1009, "Message too large"); return; }
    let data;
    try { data = JSON.parse(text); } catch { socket.close(1003, "Invalid JSON"); return; }
    if (!data || !["offer", "answer", "candidate"].includes(data.type)) { socket.close(1008, "Unsupported signal"); return; }
    if (data.type === "candidate" && JSON.stringify(data).length > 12000) { socket.close(1009, "Candidate too large"); return; }
    const sender = socket.deserializeAttachment()?.role;
    for (const peer of this.state.getWebSockets()) {
      if (peer === socket) continue;
      try { peer.send(JSON.stringify(data)); } catch {}
    }
  }
  async webSocketClose(socket) {
    for (const peer of this.state.getWebSockets()) {
      if (peer !== socket) try { peer.send(JSON.stringify({ type: "peer-left" })); } catch {}
    }
  }
  async webSocketError(socket) {
    try { socket.close(1011, "WebSocket error"); } catch {}
  }
  async alarm() {
    for (const socket of this.state.getWebSockets()) try { socket.send(JSON.stringify({ type: "room-expired" })); socket.close(1000, "Room expired"); } catch {}
    await this.state.storage.deleteAll();
  }
}