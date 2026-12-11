/**
 * Display screen behaviour.
 *
 * Recovery after refresh: on load the screen paints the last snapshot it saw
 * (localStorage), then fetches /api/state, and the WebSocket sends a fresh
 * "state" on every (re)connect. The server rebuilds the current appointment
 * from the JSON file, so even a server restart loses nothing.
 */
import { api } from "/assets/js/api.js";
import { formatDate } from "/assets/js/format.js";
import { nowCard, listItems, counts } from "./render.js";
import { announce, chime, isMuted, isUnlocked, setMuted, unlock } from "./sound.js";

const $ = (id) => document.getElementById(id);
const CACHE_KEY = "display:lastState";
const ANNOUNCED_KEY = "display:lastAnnounced";

// ------------------------------------------------------------------ render --

const paintNow = (current) => {
  const card = nowCard(current);
  $("now").classList.toggle("is-empty", card.empty);
  $("now-token").textContent = card.token;
  $("now-name").textContent = card.name;
  $("now-sub").textContent = card.sub;
  const status = $("now-status");
  status.hidden = !card.status;
  if (card.status) {
    status.className = `pill d-status status-${card.status.toLowerCase()}`;
    status.textContent = card.status === "Called" ? "Now calling" : card.status;
  }
  document.title = card.empty ? "Now Calling · Display" : `${card.token} · ${card.status}`;
};

const paint = (state) => {
  if (!state) return;
  $("d-date").textContent = formatDate(state.date);
  paintNow(state.current);
  $("next-list").innerHTML = listItems(state.next.slice(0, 4), "No one waiting");
  $("recent-list").innerHTML = listItems(state.recent.slice(0, 4), "—", true);
  $("counts").innerHTML = counts(state.counts);
};

const paintSoundUi = () => {
  const muted = isMuted();
  const toggle = $("sound-toggle");
  toggle.textContent = muted ? "🔕 Sound off" : "🔔 Sound on";
  toggle.setAttribute("aria-pressed", String(!muted));
  $("sound-banner").hidden = muted || isUnlocked();
};

const flash = () => {
  const card = $("now");
  card.classList.remove("is-announcing");
  void card.offsetWidth; // restart the CSS animation
  card.classList.add("is-announcing");
};

const tickClock = () => {
  $("clock").textContent = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
};

// ------------------------------------------------------------------- state --

const applyState = (state) => {
  paint(state);
  localStorage.setItem(CACHE_KEY, JSON.stringify(state));
};

const loadState = async () => {
  try {
    applyState(await api.state());
  } catch {
    /* offline: keep showing the cached snapshot until the socket reconnects */
  }
};

// ----------------------------------------------------------------- exports --

export const domActions = {
  onClick: async (event) => {
    await unlock(); // any tap on the screen unlocks audio (browser autoplay policy)
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "toggle-sound") setMuted(!isMuted());
    if (action === "fullscreen") {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
    }
    paintSoundUi();
  }
};

export const socketActions = {
  onOpen: () => {
    $("conn").dataset.state = "online";
    $("conn").textContent = "Live";
  },
  onState: (message) => applyState(message.data),
  onCalled: (message) => {
    const { appointment } = message.data;
    // One announcement per call, even if the same event arrives twice.
    const key = `${appointment.pk}:${appointment.callCount}:${appointment.calledAt}`;
    if (sessionStorage.getItem(ANNOUNCED_KEY) === key) return;
    sessionStorage.setItem(ANNOUNCED_KEY, key);

    paintNow(appointment);
    flash();
    if (chime()) announce(appointment);
    paintSoundUi();
  },
  onClose: () => {
    $("conn").dataset.state = "offline";
    $("conn").textContent = "Reconnecting…";
  }
};

export const init = () => {
  const cached = localStorage.getItem(CACHE_KEY);
  if (cached) {
    try {
      paint(JSON.parse(cached));
    } catch {
      localStorage.removeItem(CACHE_KEY);
    }
  }
  loadState();
  tickClock();
  setInterval(tickClock, 1000);
  paintSoundUi();
  // Some browsers (kiosk mode, autoplay allowed) don't need a tap at all.
  unlock().then(paintSoundUi);
};
