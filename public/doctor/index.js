/**
 * Doctor desk orchestrator (KeshavSoft "3-file standard"):
 *   bindings.json / socket-bindings.json  -> the blueprint (which event -> which action)
 *   actions.js                             -> the behaviour
 *   index.js (this file)                   -> the wiring
 */
import { bindEvents } from "dom-primitive-bindings";
import domBindings from "./bindings.json" with { type: "json" };
import socketBindings from "./socket-bindings.json" with { type: "json" };
import { domActions, socketActions, init } from "./actions.js";
import { connectSocket } from "/assets/js/socket.js";

// One delegated listener per event type on #doctor-app handles every button, form and input.
bindEvents("doctor-app", domBindings, domActions);

// Live updates: other desks/tabs and the display stay in sync through WebSocket.
connectSocket({ role: "desk", bindings: socketBindings, actions: socketActions });

init();
