# Appointment Registration & Notification System

[![Test](https://github.com/JATIN2175/appointment-notification-system/actions/workflows/test.yml/badge.svg)](https://github.com/JATIN2175/appointment-notification-system/actions/workflows/test.yml)

A small clinic queue system with two interfaces:

**Live demo:** https://appointment-notification-system-i45t.onrender.com · [Doctor desk](https://appointment-notification-system-i45t.onrender.com/doctor/) · [Display](https://appointment-notification-system-i45t.onrender.com/display/) *(free hosting: the first load after 15 minutes idle takes about a minute)*

- **Doctor / Registration desk** (`/doctor/`): register patients, issue appointment numbers, call, recall, complete, edit and delete appointments.
- **Display screen** (`/display/`): a waiting-room TV screen. It shows the called appointment live, with a chime and a spoken announcement.

The system uses Node.js and plain HTML/CSS/JS. Data is stored in a JSON file through **KeshavSoft's `@keshavsoft/kschema`**. Live updates go over WebSocket, routed in the browser by **KeshavSoft's `ws-primitive-bindings`**. UI events are wired with **KeshavSoft's `dom-primitive-bindings`**.

| Doctor / Registration desk | Display screen |
| --- | --- |
| ![Doctor desk](docs/screenshots/doctor-desk.png) | ![Display screen](docs/screenshots/display-screen.png) |

<p align="center"><img src="docs/screenshots/display-mobile.png" width="220" alt="Display on a phone" /> &nbsp; <img src="docs/screenshots/home.png" width="420" alt="Start page" /></p>

---

## Contents

1. [Quick start](#quick-start)
2. [Features and how they map to the brief](#features-and-how-they-map-to-the-brief)
3. [KeshavSoft repositories, libraries and packages used](#keshavsoft-repositories-libraries-and-packages-used)
4. [Additional dependency](#additional-dependency)
5. [Architecture](#architecture)
6. [REST API and WebSocket messages](#rest-api-and-websocket-messages)
7. [Data model and status rules](#data-model-and-status-rules)
8. [Testing](#testing)
9. [Debugging notes (problems found and how they were solved)](#debugging-notes)

---

## Quick start

**Requirements:** Node.js **20.10 or newer** and npm. CI runs on Node 20, 22 and 24; I developed on Node 26. You don't need git, a database or a build step.

```bash
git clone https://github.com/JATIN2175/appointment-notification-system.git
cd appointment-notification-system
npm install
npm start
```

Then open:

| Page | URL |
| --- | --- |
| Start page | http://localhost:3000/ |
| Doctor / Registration desk | http://localhost:3000/doctor/ |
| Display screen (open as many as you like) | http://localhost:3000/display/ |

At startup the server also prints LAN addresses, for example `http://192.168.1.20:3000/display/`. Open that address on a TV, a tablet or another laptop on the same Wi-Fi to use it as a second display.

> **Sound:** browsers block audio until someone interacts with the page. Tap anywhere on the display once (a yellow banner asks for it). After that, every call plays a chime and a spoken announcement. The 🔔/🔕 button mutes and unmutes the sound.

### Deploy (live URL)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/JATIN2175/appointment-notification-system)

`render.yaml` sets up a free Render web service (`npm ci` → `npm start`, health check `/api/health`). Render supports long-lived WebSocket connections, which static hosts such as GitHub Pages and serverless platforms such as Vercel do not. On the free plan the service sleeps after 15 minutes without traffic (the first request then takes about a minute), and the data file resets when the service restarts.

### Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Start the server on port 3000 |
| `npm run dev` | Start with `node --watch` (auto-restart on file changes) |
| `npm test` | Run the 25 unit and end-to-end tests (Node's built-in test runner) |

### Environment variables (optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP and WebSocket port |
| `DATA_DIR` | `./data` | Folder for the JSON data file |
| `CLINIC_TZ` | `Asia/Kolkata` | Time zone used for "today" and the daily number reset |

The data file is created on the first registration at `data/appointments.json`. Delete it to start fresh.

---

## Features and how they map to the brief

### A. Registration / Doctor interface

| Requirement | Implementation |
| --- | --- |
| Register a patient with name and mobile number | Form on `/doctor/` → `POST /api/appointments`. The client gives instant feedback, and the server validates against `schema/appointments.json` (via kschema). Input is cleaned up: `+91 98765-43210` → `9876543210`. |
| Generate an appointment number | Daily sequence `A-001`, `A-002`, … that restarts each day in the clinic's time zone. The record also gets an auto-increment primary key `pk` from kschema. |
| Save appointment details in a JSON file | `kschema.table("appointments").mutate.insertWithChecks()` writes to `data/appointments.json` |
| Display registered appointments | Table of today's appointments with counters, status filter tabs (All / Waiting / Called / Completed) and search by name, number or mobile |
| Call an appointment using a button | **📣 Call** on each waiting row, plus a big **Call next patient** button that calls the lowest waiting number |
| Update status: Waiting, Called, Completed | **Call** → Called, **✓ Complete** → Completed, **↩ Waiting / Reopen** → Waiting. Calling the next patient automatically completes the one currently with the doctor. |
| CRUD | Create (register), Read (list / get), Update (edit name or mobile, and status), Delete. It also blocks a duplicate active appointment for the same mobile on the same day (409). |

### B. Display interface

| Requirement | Implementation |
| --- | --- |
| Show the currently called appointment | A large "Now calling" card with the appointment number and patient name |
| Update when the doctor calls | Pushed over WebSocket (`called` and `state` messages). No polling. |
| Show the latest status | A status badge: *Now calling* or *Completed*. It also shows "Up next" (the next 4 waiting) and "Recently called" (the last 4). |
| Notification sound *(bonus)* | A two-tone chime generated with the Web Audio API (no audio file needed). The card flashes too. |

### Optional bonus features (all done)

- ✅ **WebSocket real-time updates.** Uses the `ws` server and `ws-primitive-bindings` on the client. The client reconnects automatically with exponential back-off.
- ✅ **Audio announcements.** Uses the Speech Synthesis API: *"Token number A 3. Mohammed Iqbal, please proceed to the doctor."* (said twice, Indian-English voice when available). There is also a **🔔 Recall** button to announce the same patient again.
- ✅ **Multiple display screens.** Any number of `/display/` tabs or devices get the same broadcast. The doctor desk shows how many displays are connected (📺 *2 displays*).
- ✅ **Recovery after a browser refresh.** The display paints the last snapshot from `localStorage` at once. It then fetches `/api/state`, and the WebSocket sends a fresh `state` on every (re)connect. The current appointment is rebuilt from the JSON file, so even a **server restart** loses nothing.

---

## KeshavSoft repositories, libraries and packages used

I went through the [KeshavSoft GitHub organisation](https://github.com/keshavsoft) (about 600 repos) and its npm packages. Three of them cover what this app needs:

| Package | Source | Version | Used for | Where in the code |
| --- | --- | --- | --- | --- |
| **`@keshavsoft/kschema`** | [repo](https://github.com/keshavsoft/kschema) · [npm](https://www.npmjs.com/package/@keshavsoft/kschema) | 1.18.1 | **CRUD and JSON-file storage.** Schema-driven JSON database: auto primary key, validation (required, length, pattern, enum, defaults), insert, update, delete, find by pk, filter by columns | `src/appointments/service.js`, `schema/appointments.json` |
| **`ws-primitive-bindings`** | [repo](https://github.com/keshavsoft/ws-primitive-bindings) (not on npm; installed from a GitHub tarball pinned to commit `1fde741`) | 1.0.0 | **Communication (client side).** Declarative WebSocket bindings: `bindWs(socket, bindings, actions)` routes each JSON message to an action by its `type` | `public/assets/js/socket.js`, `public/*/socket-bindings.json`, `public/*/actions.js` |
| **`dom-primitive-bindings`** | [repo](https://github.com/keshavsoft/dom-primitive-bindings) · [npm](https://www.npmjs.com/package/dom-primitive-bindings) | 1.9.1 | **UI events.** One delegated listener per event type on the app container, driven by a JSON blueprint: `bindEvents(containerId, bindings, actions)` | `public/doctor/index.js`, `public/display/index.js`, `public/*/bindings.json` |

### How they are used

**kschema.** All persistence goes through it. Nothing else reads or writes the data file.

```js
kschema.loadConfig({ DataPath: dataDir, SchemaPath: schemaDir });
const table = kschema.table("appointments");

table.mutate.insertWithChecks(record);        // register: auto pk + schema validation + write
table.mutate.updateWithChecks(pk, fullRecord); // call / complete / requeue / edit
table.mutate.deleteWithChecks(pk);             // delete
table.query.findByPk(pk);                      // get one
table.query.filterByColumns({ date, mobile }); // today's list, duplicate-mobile check
```

The table definition is `schema/appointments.json`. The validation rules (name 2–60 characters, Indian 10-digit mobile pattern, status enum `Waiting | Called | Completed`) live there and nowhere else. kschema enforces them on every insert and update. The service only translates kschema's short messages (`mobile format invalid`) into friendly ones (`Enter a valid 10-digit mobile number…`).

**ws-primitive-bindings and dom-primitive-bindings.** Both pages follow KeshavSoft's **"3-file standard"** from those repos:

```
public/display/
├── bindings.json          # DOM blueprint:    [{ "event": "click", "action": "onClick" }]
├── socket-bindings.json   # Socket blueprint: [{ "event": "message", "type": "called", "action": "onCalled" }, …]
├── actions.js             # behaviour (onClick, onState, onCalled, onOpen, onClose)
└── index.js               # wiring: bindEvents(...) + connectSocket(... bindWs ...)
```

The browser loads the libraries as native ES modules. The Node server serves them from `node_modules/<pkg>/src` at `/lib/<pkg>/`, and an **import map** in each HTML page lets the code `import { bindWs } from "ws-primitive-bindings"` exactly as their READMEs show. No bundler is needed.

### Repositories I reviewed but did not use

| Repository | Why not |
| --- | --- |
| `appointment-notifier`, `appointment-notifier-v1/v2`, `appointment-notifier-display`, `appointment-notifier-screens`, `appointment-booking` | These are complete KeshavSoft appointment apps. Rule 4 forbids using a ready-made appointment application, so I only studied them for conventions (ws + a JSON file) and wrote this app from scratch. |
| `json-renderers`, `json-to-dom-table`, `json-to-dom-form`, `spec-repo` | These are JSON-to-DOM renderers. They fit generic admin tables, but the queue table needs status-dependent action buttons and live row highlighting, so I kept it as small, readable template functions (`public/doctor/render.js`). |
| `kschema-api-gen*`, `json-api-builder*`, `crudGen*` | Code generators for Express CRUD APIs. This app has 10 hand-written endpoints with business rules (call / recall / auto-complete), and a generator would add Express plus generated code I'd then have to change. |
| `WebSocket`, `kWebSocket`, `BackForWs` | Study repos showing raw `ws` usage. They confirmed `ws` as the server-side choice. |

---

## Additional dependency

| Package | Why it is needed |
| --- | --- |
| [`ws`](https://www.npmjs.com/package/ws) 8.x | Node.js has a built-in WebSocket **client** but no WebSocket **server**. KeshavSoft's `ws-primitive-bindings` handles only the browser side, and KeshavSoft's own appointment-notifier repos use `ws` on the server too. This is the only non-KeshavSoft runtime dependency. |

Everything else is plain Node (`http`, `fs`, `path`, `node:test`) and browser APIs (`fetch`, `WebSocket`, Web Audio, Speech Synthesis, `localStorage`). There is no Express, framework, bundler or CSS library.

---

## Architecture

```
┌──────────────────────── Browser ────────────────────────┐            ┌──────────────────────── Node.js (server.js) ───────────────────────┐
│                                                         │            │                                                                    │
│  Doctor desk  /doctor/                                  │   REST     │  src/http/router.js  ──►  src/appointments/routes.js               │
│   bindings.json ─► dom-primitive-bindings ─► actions.js ├──────────► │                              │                                     │
│   (submit / click / input)                     │        │  fetch     │                              ▼                                     │
│                                                │        │            │                 src/appointments/service.js  (business rules)      │
│                                                │        │            │                              │                                     │
│  Display  /display/  (×N screens)              │        │            │                              ▼                                     │
│   socket-bindings.json ─► ws-primitive-bindings│        │            │                 @keshavsoft/kschema ──► data/appointments.json      │
│   actions.js ─► render.js + sound.js           │        │            │                              │                                     │
│        ▲                                       ▼        │            │                         notify()                                   │
│        └───────────── WebSocket /ws ◄──────────┴────────┤ ◄──────────┤  src/realtime/hub.js  (ws)  broadcast { type, data }              │
│                (state · called · presence)              │   push     │                                                                    │
└─────────────────────────────────────────────────────────┘            └────────────────────────────────────────────────────────────────────┘
```

**Design rule:** the browser **sends commands over REST** and **receives updates over WebSocket**. A command has exactly one path in and one path out, which keeps both easy to debug: every command is a plain HTTP request you can replay from `http/appointments.http`.

### What happens when the doctor clicks "Call next patient"

1. `dom-primitive-bindings` receives the click on `#doctor-app` and calls `domActions.onClick`, which reads `data-action="call-next"` and runs `api.callNext()`.
2. `POST /api/appointments/call-next` → `service.callNext()`. This finds the lowest waiting number, marks the current *Called* patient as *Completed*, and sets the new one to *Called* (with `calledAt` and `callCount + 1`), all through `kschema.updateWithChecks` into the JSON file.
3. The route calls `notify({ called })`, and the hub broadcasts two messages to every socket:
   - `{ type: "called", data: { appointment, recall } }`
   - `{ type: "state", data: <snapshot> }`
4. On each display, `ws-primitive-bindings` routes `called` → `onCalled`, which paints the number, flashes the card, plays the chime and speaks the announcement. A guard on `pk:callCount:calledAt` makes sure one call is announced only once. It then routes `state` → `onState`, which updates the lists and counters and caches the snapshot in `localStorage`.
5. The other doctor-desk tabs get the same `state` message and refresh their table.

### Folder structure

```
├── server.js                      entry point: starts the app, prints URLs
├── schema/appointments.json       kschema table definition (pk + validation rules)
├── data/                          appointments.json is created here (git-ignored)
├── src/
│   ├── config.js                  port, folders, time zone (env overridable)
│   ├── app.js                     composition root: service + routes + static + ws hub
│   ├── appointments/
│   │   ├── service.js             business rules on top of kschema (register, call, …, state)
│   │   ├── routes.js              REST endpoint table → service + notify()
│   │   └── validation.js          input normalisation + friendly messages
│   ├── http/
│   │   ├── router.js              tiny declarative router (`/api/appointments/:pk/call`)
│   │   ├── respond.js             JSON responses, body parser (16 KB limit)
│   │   └── static.js              static files + /lib/<keshavsoft-pkg>/ (path-traversal safe)
│   ├── realtime/hub.js            WebSocket server: broadcast, presence, heartbeat
│   └── shared/errors.js           AppError(status, message)
├── public/
│   ├── index.html                 start page
│   ├── assets/css/app.css         all styles (desk light theme, display dark theme)
│   ├── assets/js/api.js           fetch wrapper for the REST API
│   ├── assets/js/socket.js        reconnecting socket built on ws-primitive-bindings
│   ├── assets/js/format.js        escaping + date/time/mobile formatting
│   ├── doctor/                    index.html · bindings.json · socket-bindings.json · actions.js · render.js · index.js
│   └── display/                   index.html · bindings.json · socket-bindings.json · actions.js · render.js · sound.js · index.js
├── tests/                         service.test.js (22) + server.test.js (3, real HTTP + WebSocket)
└── http/appointments.http         ready-to-run REST requests (VS Code REST Client / IntelliJ)
```

---

## REST API and WebSocket messages

| Method | Path | Body | Result |
| --- | --- | --- | --- |
| GET | `/api/health` | | `{ ok, date }` |
| GET | `/api/state` | | Display snapshot `{ date, current, next[], recent[], counts }` |
| GET | `/api/appointments` | `?status=&date=` | Today's appointments (or the given date), sorted by number |
| GET | `/api/appointments/:pk` | | One appointment |
| POST | `/api/appointments` | `{ name, mobile }` | **201** + new appointment |
| PATCH | `/api/appointments/:pk` | `{ name?, mobile? }` | Updated appointment |
| DELETE | `/api/appointments/:pk` | | Deleted appointment |
| POST | `/api/appointments/call-next` | | `{ appointment, recall, completed[] }` |
| POST | `/api/appointments/:pk/call` | | Call (or recall, if already called) |
| POST | `/api/appointments/:pk/recall` | | Announce again (must be *Called*) |
| PATCH | `/api/appointments/:pk/status` | `{ status: "Waiting" \| "Called" \| "Completed" }` | `{ appointment, recall, completed[] }` |

Errors are always `{ "error": "message" }`: **400** for validation, **404** when not found, **409** for a broken status rule or duplicate mobile, **405** for the wrong method, **413** when the body is too large.

**WebSocket** `ws://<host>/ws?role=display|desk`. Every message is `{ type, data }`:

| type | When | data |
| --- | --- | --- |
| `state` | on connect, and after every change | snapshot (same as `GET /api/state`) |
| `called` | an appointment was called or recalled | `{ appointment, recall }` |
| `presence` | a screen connects or disconnects | `{ display: 2, desk: 1 }` |

The server pings every 30 s and drops dead clients (for example a TV that lost Wi-Fi). A client can send `{ "type": "sync" }` to ask for a fresh snapshot.

---

## Data model and status rules

`data/appointments.json`, written by kschema:

```json
[
  {
    "appointmentNo": "A-003",
    "date": "2026-12-12",
    "name": "Mohammed Iqbal",
    "mobile": "7012345678",
    "status": "Called",
    "callCount": 1,
    "createdAt": "2026-12-11T19:51:10.311Z",
    "calledAt": "2026-12-11T19:51:13.402Z",
    "completedAt": null,
    "pk": 3
  }
]
```

```
            Call / Call next                Complete  (or the next patient is called)
 Waiting ───────────────────────► Called ───────────────────────────────────────────► Completed
    ▲                              │  ▲ Recall (callCount + 1, announce again)              │
    └──────── ↩ Waiting ───────────┘  └──┘                                                  │
    └──────────────────────────────── ↩ Reopen ─────────────────────────────────────────────┘
```

- Only **one** appointment is *Called* at a time.
- A *Completed* appointment must be reopened (→ Waiting) before it can be called again.
- One mobile number can have only one *active* (Waiting or Called) appointment per day.
- Numbers restart at `A-001` each day, using the clinic time zone (`CLINIC_TZ`).

---

## Testing

```bash
npm test
```

There are 25 tests on Node's built-in runner (`node:test`), so no test framework is needed. Each test uses a fresh temporary data folder and a controllable clock.

- **`tests/service.test.js`** covers:
  - numbering and the daily reset, plus the time-zone day boundary;
  - JSON file persistence and validation messages;
  - duplicate-mobile rule, edit and delete;
  - call, call-next, recall, complete and requeue, including auto-complete of the previous patient;
  - display state, and rebuilding the state after a "server restart".
- **`tests/server.test.js`** starts the real server on a random port and covers:
  - the REST status codes;
  - **two display sockets** both receiving `called` and `state`, and presence counts;
  - static files, the KeshavSoft `/lib/` modules, and path-traversal attempts (all 404).

I also checked it by hand in the browser: registered patients (valid and invalid), called from the desk with the display open in a second tab, refreshed the display mid-call, edited, completed, and confirmed the duplicate mobile was rejected.

---

## Debugging notes

Problems I hit while integrating the KeshavSoft libraries, and how I fixed them:

1. **kschema config keys differ from its README.** The README shows `loadConfig({ dataPath })`, but v1.18.1 (which exports `src/v18`) reads `cfg.DataPath` in `utils/pathBuilder.js` and `config.SchemaPath` in `config/getSchema.js`. With lowercase keys every insert fails with `The "path" argument must be of type string. Received undefined`. **Fix:** pass `DataPath` and `SchemaPath` (commented in `service.js`).
2. **kschema's `updateWithChecks` validates the whole record you pass.** It validates `{ ...record, pk }`, not the merged row, so sending only `{ status: "Called" }` fails with `appointmentNo is required`. **Fix:** `save(row, changes)` always passes `{ ...row, ...changes }`.
3. **kschema update and delete look records up by a field literally named `pk`** (`data.findIndex(r => r.pk === pk)`, strict equality), and a string id from the URL fails validation with `pk must be number`. **Fix:** the primary-key column in the schema is named `pk`, and ids are converted with `Number()` before reaching kschema.
4. **The kschema API has moved on from its README.** v18 exposes `table.query.*` and `table.mutate.*` (`insertWithChecks`, `filterByColumns`, …) instead of `users.insert()`. I confirmed the API in `src/v18/helpers/buildMutate.js` and `buildQuery.js`.
5. **`ws-primitive-bindings` is not published on npm** (`npm install` returns 404). I install it from KeshavSoft's GitHub. A `github:` spec wrote a `git+ssh://` URL into the lockfile, which fails on machines without GitHub SSH keys. **Fix:** an HTTPS tarball pinned to a commit (`codeload.github.com/…/tar.gz/1fde741`), which needs no git and no SSH.
6. **`dom-primitive-bindings` v9 bindings accept only `{ event, action }`** (no per-element selector, unlike its v7 docs). **Fix:** one delegated `click` action reads `event.target.closest("[data-action]")` and looks the command up in a small `commands` map.
7. **Browser autoplay policy.** An `AudioContext` created without a user gesture starts *suspended*, so a call would be silent until someone touches the screen. **Fix:** the display shows a "Tap anywhere to enable sound" banner until `audioContext.resume()` succeeds. Mute state is remembered in `localStorage`.
8. **Double announcements.** After a reconnect, or when two messages arrive close together, the same call could be announced twice. **Fix:** `onCalled` stores `pk:callCount:calledAt` in `sessionStorage` and skips a call it has already announced. Reconnects send only `state` (never `called`), so a refresh never replays the sound.
9. **Node 20 has no global `WebSocket` client** (it was added in Node 22), so the WebSocket test failed on CI only for Node 20. **Fix:** the test uses `globalThis.WebSocket ?? WebSocket from "ws"`. The app itself never needed it.
10. **Security basics.** Patient names are HTML-escaped before rendering. The static server rejects `..`, encoded traversal (`%2e%2e`, `..%2f`) and null bytes, and only exposes the `src` folders of the two KeshavSoft browser packages. JSON bodies are limited to 16 KB.

---

## Licence

MIT
