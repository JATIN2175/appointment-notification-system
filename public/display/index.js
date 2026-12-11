/**
 * Display screen orchestrator (KeshavSoft "3-file standard").
 * Open /display/ on any number of screens; each one is an independent
 * WebSocket client that receives the same broadcasts.
 */
import { bindEvents } from "dom-primitive-bindings";
import domBindings from "./bindings.json" with { type: "json" };
import socketBindings from "./socket-bindings.json" with { type: "json" };
import { domActions, socketActions, init } from "./actions.js";
import { connectSocket } from "/assets/js/socket.js";

bindEvents("display-app", domBindings, domActions);
connectSocket({ role: "display", bindings: socketBindings, actions: socketActions });
init();
