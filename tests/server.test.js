/**
 * End-to-end over real HTTP + WebSocket (Node's built-in fetch; WebSocket client built in on Node 22+, ws package on Node 20).
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.js";
import { root, schemaDir, tempDataDir } from "./helpers.js";
import path from "node:path";
import { WebSocket as WsClient } from "ws";

// Node 22+ has a global WebSocket client; Node 20 does not, so fall back to the ws package.
const WebSocketClient = globalThis.WebSocket ?? WsClient;

let app, base, wsUrl;

before(async () => {
  app = createApp({
    root,
    dataDir: tempDataDir(),
    schemaDir,
    publicDir: path.join(root, "public"),
    timeZone: "Asia/Kolkata"
  });
  const port = await app.listen(0);
  base = `http://localhost:${port}`;
  wsUrl = `ws://localhost:${port}/ws`;
});

after(() => app.close());

const json = async (method, url, body) => {
  const res = await fetch(base + url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

/** Open a socket and collect messages; resolves once the first message arrives. */
const openSocket = (role) =>
  new Promise((resolve, reject) => {
    const socket = new WebSocketClient(`${wsUrl}?role=${role}`);
    const messages = [];
    const waiters = [];
    socket.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      messages.push(msg);
      for (const w of [...waiters]) {
        if (w.match(msg)) {
          waiters.splice(waiters.indexOf(w), 1);
          w.resolve(msg);
        }
      }
      if (messages.length === 1) resolve(client);
    });
    socket.addEventListener("error", reject);
    const client = {
      socket,
      messages,
      next: (type, predicate = () => true) =>
        new Promise((res, rej) => {
          const timer = setTimeout(() => rej(new Error(`timeout waiting for ${type}`)), 3000);
          waiters.push({ match: (m) => m.type === type && predicate(m), resolve: (m) => (clearTimeout(timer), res(m)) });
        }),
      close: () => socket.close()
    };
  });

test("REST: register, list, validation and 404s", async () => {
  const created = await json("POST", "/api/appointments", { name: "Ravi Kumar", mobile: "9876543210" });
  assert.equal(created.status, 201);
  assert.equal(created.body.appointmentNo, "A-001");

  const list = await json("GET", "/api/appointments");
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 1);

  const bad = await json("POST", "/api/appointments", { name: "Ravi", mobile: "1" });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /10-digit/);

  const badJson = await fetch(`${base}/api/appointments`, { method: "POST", body: "{nope" });
  assert.equal(badJson.status, 400);

  assert.equal((await json("GET", "/api/appointments/999")).status, 404);
  assert.equal((await json("GET", "/api/nothing")).status, 404);
  assert.equal((await json("PUT", "/api/appointments")).status, 405);
  assert.equal((await json("GET", "/api/appointments?status=Bogus")).status, 400);
});

test("WebSocket: display gets state on connect, then 'called' + 'state' when the doctor calls", async () => {
  const display = await openSocket("display");
  assert.equal(display.messages[0].type, "state", "snapshot on connect (refresh recovery)");

  const second = await openSocket("display"); // multiple display screens
  const presence = await display.next("presence", (m) => m.data.display === 2);
  assert.equal(presence.data.display, 2);

  const calledOnFirst = display.next("called");
  const calledOnSecond = second.next("called");
  const stateAfter = display.next("state", (m) => m.data.current?.status === "Called");

  const res = await json("POST", "/api/appointments/call-next");
  assert.equal(res.status, 200);

  const [a, b, s] = await Promise.all([calledOnFirst, calledOnSecond, stateAfter]);
  assert.equal(a.data.appointment.appointmentNo, "A-001");
  assert.equal(a.data.recall, false);
  assert.equal(b.data.appointment.appointmentNo, "A-001");
  assert.equal(s.data.current.name, "Ravi Kumar");

  const recalled = display.next("called");
  await json("POST", `/api/appointments/${res.body.appointment.pk}/recall`);
  assert.equal((await recalled).data.recall, true);

  const completed = display.next("state", (m) => m.data.current?.status === "Completed");
  const patch = await json("PATCH", `/api/appointments/${res.body.appointment.pk}/status`, { status: "Completed" });
  assert.equal(patch.status, 200);
  assert.equal((await completed).data.counts.completed, 1);

  second.close();
  display.close();
});

test("GET /api/state and static files, including the KeshavSoft browser libraries", async () => {
  const state = await json("GET", "/api/state");
  assert.equal(state.status, 200);
  assert.ok("current" in state.body && "next" in state.body && "counts" in state.body);

  for (const url of ["/", "/doctor/", "/display/", "/doctor/bindings.json", "/lib/ws-primitive-bindings/index.js", "/lib/dom-primitive-bindings/index.js"]) {
    const res = await fetch(base + url);
    assert.equal(res.status, 200, url);
  }
  assert.match((await fetch(`${base}/doctor/bindings.json`)).headers.get("content-type"), /application\/json/);

  const redirect = await fetch(`${base}/doctor`, { redirect: "manual" });
  assert.equal(redirect.status, 301);

  for (const url of ["/../package.json", "/%2e%2e/package.json", "/lib/ws-primitive-bindings/..%2f..%2fpackage.json"]) {
    assert.equal((await fetch(base + url)).status, 404, url);
  }
});
