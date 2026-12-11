/**
 * WebSocket hub (server side).
 *
 * Every message is JSON shaped { type, data }. That is exactly the shape
 * ws-primitive-bindings routes on in the browser
 * ({ "event": "message", "type": "state", "action": "onState" }).
 *
 *   state    -> full snapshot (sent on connect and after every change)
 *   called   -> an appointment was called / recalled (displays play the chime)
 *   presence -> how many displays / desks are connected
 *
 * Clients identify themselves with ?role=display or ?role=desk.
 * A 30 s ping/pong heartbeat drops dead connections (e.g. a TV that lost Wi-Fi).
 */
import { WebSocketServer } from "ws";

export const createHub = ({ server, path = "/ws", getState, heartbeatMs = 30_000 }) => {
  const wss = new WebSocketServer({ server, path });

  const send = (socket, type, data) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ type, data }));
  };

  const broadcast = (type, data) => {
    for (const client of wss.clients) send(client, type, data);
  };

  const presence = () => {
    const counts = { display: 0, desk: 0 };
    for (const client of wss.clients) counts[client.role] += 1;
    return counts;
  };

  const broadcastPresence = () => broadcast("presence", presence());

  wss.on("connection", (socket, req) => {
    const role = new URL(req.url, "http://localhost").searchParams.get("role");
    socket.role = role === "display" ? "display" : "desk";
    socket.isAlive = true;

    socket.on("pong", () => {
      socket.isAlive = true;
    });
    socket.on("message", (raw) => {
      // Clients may ask for a fresh snapshot: { "type": "sync" }
      try {
        if (JSON.parse(raw.toString()).type === "sync") send(socket, "state", getState());
      } catch {
        /* ignore malformed client messages */
      }
    });
    socket.on("close", broadcastPresence);
    socket.on("error", () => socket.terminate());

    send(socket, "state", getState()); // recovery: a (re)connecting screen gets the current state at once
    broadcastPresence();
  });

  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!client.isAlive) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();

  const close = () =>
    new Promise((resolve) => {
      clearInterval(heartbeat);
      for (const client of wss.clients) client.terminate();
      wss.close(() => resolve());
    });

  return { broadcast, presence, close };
};
