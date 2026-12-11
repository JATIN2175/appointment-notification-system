/**
 * Doctor desk behaviour. Wired by index.js through:
 *   - dom-primitive-bindings  (domActions:    submit / click / input on #doctor-app)
 *   - ws-primitive-bindings   (socketActions: open / state / called / presence / close)
 */
import { api } from "/assets/js/api.js";
import { formatDate } from "/assets/js/format.js";
import { renderTabs, renderStats, renderRows, renderNow, renderIssued } from "./render.js";

const $ = (id) => document.getElementById(id);

const view = {
  rows: [],
  summary: null,
  filter: "all",
  query: "",
  editingPk: null,
  flashPk: null
};

// ------------------------------------------------------------------ render --

const paintTable = () => {
  $("rows").innerHTML = renderRows(view.rows, view);
  if (view.flashPk) setTimeout(() => (view.flashPk = null), 1700); // highlight a new/changed row once
};

const paintSummary = () => {
  const s = view.summary;
  if (!s) return;
  $("today").textContent = formatDate(s.date);
  $("stats").innerHTML = renderStats(s.counts);
  $("tabs").innerHTML = renderTabs(view.filter, s.counts);

  const current = s.current;
  $("now-body").innerHTML = renderNow(current);
  const pill = $("now-pill");
  pill.hidden = !current;
  if (current) {
    pill.className = `pill status-${current.status.toLowerCase()}`;
    pill.textContent = current.status;
  }
  const isCalled = current?.status === "Called";
  $("recall-current").disabled = !isCalled;
  $("complete-current").disabled = !isCalled;
  $("call-next").disabled = s.counts.waiting === 0;
  $("next-hint").textContent = s.next.length
    ? `Next: ${s.next[0].appointmentNo} · ${s.next[0].name}${s.counts.waiting > 1 ? ` (+${s.counts.waiting - 1} more waiting)` : ""}`
    : "No patients waiting.";
};

const toast = (message, kind = "") => {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  $("toasts").append(el);
  setTimeout(() => el.remove(), 3800);
};

// ------------------------------------------------------------------- data --

const refresh = async () => {
  try {
    const [rows, summary] = await Promise.all([api.list(), api.state()]);
    view.rows = rows;
    view.summary = summary;
    paintSummary();
    paintTable();
  } catch (error) {
    toast(`Could not load appointments: ${error.message}`, "error");
  }
};

let refreshTimer = null;
const scheduleRefresh = () => {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 60);
};

/** Run an API call with busy state on the clicked button and error toasts. */
const run = async (button, task, successMessage) => {
  if (button) button.disabled = true;
  try {
    const result = await task();
    if (successMessage) toast(typeof successMessage === "function" ? successMessage(result) : successMessage, "success");
    await refresh();
    return result;
  } catch (error) {
    toast(error.message, "error");
    if (button) button.disabled = false;
    return null;
  }
};

const findRow = (pk) => view.rows.find((r) => r.pk === Number(pk));

// ------------------------------------------------------------------- form --

const form = () => $("register-form");

const setFormError = (message) => {
  const box = $("form-error");
  box.textContent = message || "";
  box.hidden = !message;
  const field = /mobile/i.test(message || "") ? "mobile" : /name/i.test(message || "") ? "name" : null;
  for (const input of form().querySelectorAll(".input")) {
    input.setAttribute("aria-invalid", String(input.name === field));
  }
};

const startEdit = (row) => {
  view.editingPk = row.pk;
  form().elements.name.value = row.name;
  form().elements.mobile.value = row.mobile;
  $("form-title").textContent = `Edit ${row.appointmentNo}`;
  $("submit-btn").textContent = "Save changes";
  $("cancel-edit").hidden = false;
  $("issued").hidden = true;
  setFormError("");
  form().elements.name.focus();
};

const resetForm = () => {
  view.editingPk = null;
  form().reset();
  $("form-title").textContent = "Register patient";
  $("submit-btn").textContent = "Register & issue number";
  $("cancel-edit").hidden = true;
  setFormError("");
};

/** Quick client-side check for instant feedback; the server (kschema schema) is the authority. */
const validateClient = ({ name, mobile }) => {
  if (name.trim().length < 2) return "Patient name must be at least 2 characters.";
  const digits = mobile.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  if (!/^[6-9]\d{9}$/.test(digits)) return "Enter a valid 10-digit mobile number (starting with 6, 7, 8 or 9).";
  return "";
};

// ----------------------------------------------------------- click routes --

const commands = {
  filter: (el) => {
    view.filter = el.dataset.filter;
    paintSummary();
    paintTable();
  },
  "cancel-edit": () => resetForm(),
  "call-next": (el) =>
    run(el, () => api.callNext(), (r) => `Called ${r.appointment.appointmentNo} · ${r.appointment.name}`),
  "recall-current": (el) => {
    const current = view.summary?.current;
    if (current) run(el, () => api.recall(current.pk), `Announced ${current.appointmentNo} again`);
  },
  "complete-current": (el) => {
    const current = view.summary?.current;
    if (current) run(el, () => api.setStatus(current.pk, "Completed"), `${current.appointmentNo} completed`);
  },
  call: (el) => run(el, () => api.call(el.dataset.pk), (r) => `Called ${r.appointment.appointmentNo} · ${r.appointment.name}`),
  recall: (el) => run(el, () => api.recall(el.dataset.pk), (r) => `Announced ${r.appointment.appointmentNo} again`),
  complete: (el) => run(el, () => api.setStatus(el.dataset.pk, "Completed"), (r) => `${r.appointment.appointmentNo} completed`),
  requeue: (el) => run(el, () => api.setStatus(el.dataset.pk, "Waiting"), (r) => `${r.appointment.appointmentNo} moved back to waiting`),
  edit: (el) => {
    const row = findRow(el.dataset.pk);
    if (row) startEdit(row);
  },
  delete: (el) => {
    const row = findRow(el.dataset.pk);
    if (!row || !confirm(`Delete appointment ${row.appointmentNo} (${row.name})?`)) return;
    if (view.editingPk === row.pk) resetForm();
    run(el, () => api.remove(row.pk), `${row.appointmentNo} deleted`);
  }
};

// ---------------------------------------------------------------- exports --

export const domActions = {
  onSubmit: async (event) => {
    if (event.target.id !== "register-form") return;
    event.preventDefault();

    const input = { name: form().elements.name.value, mobile: form().elements.mobile.value };
    const problem = validateClient(input);
    setFormError(problem);
    if (problem) return;

    const button = $("submit-btn");
    button.disabled = true;
    try {
      if (view.editingPk) {
        const saved = await api.update(view.editingPk, input);
        toast(`${saved.appointmentNo} updated`, "success");
        view.flashPk = saved.pk;
        resetForm();
      } else {
        const created = await api.register(input);
        $("issued").innerHTML = renderIssued(created);
        $("issued").hidden = false;
        view.flashPk = created.pk;
        form().reset();
        toast(`Appointment ${created.appointmentNo} issued to ${created.name}`, "success");
      }
      await refresh();
      form().elements.name.focus();
    } catch (error) {
      setFormError(error.message);
    } finally {
      button.disabled = false;
    }
  },

  onClick: (event) => {
    const el = event.target.closest("[data-action]");
    if (!el || el.disabled) return;
    commands[el.dataset.action]?.(el, event);
  },

  onInput: (event) => {
    if (event.target.id === "search") {
      view.query = event.target.value;
      paintTable();
    } else if (event.target.closest("#register-form")) {
      setFormError("");
    }
  }
};

export const socketActions = {
  onOpen: () => {
    const conn = $("conn");
    conn.dataset.state = "online";
    conn.textContent = "Live";
    scheduleRefresh(); // catch up on anything missed while disconnected
  },
  onState: (message) => {
    view.summary = message.data;
    paintSummary();
    scheduleRefresh();
  },
  onCalled: (message) => {
    view.flashPk = message.data.appointment.pk;
  },
  onPresence: (message) => {
    const n = message.data.display;
    $("displays").textContent = `📺 ${n} display${n === 1 ? "" : "s"}`;
  },
  onClose: () => {
    const conn = $("conn");
    conn.dataset.state = "offline";
    conn.textContent = "Reconnecting…";
  }
};

export const init = () => {
  refresh();
  // keep the "Waiting 12 min" labels fresh
  setInterval(paintTable, 30_000);
  form().elements.name.focus();
};
