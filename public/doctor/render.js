/** Pure render helpers for the doctor desk: data in, HTML out. */
import { escapeHtml as e, formatMobile, formatTime, since, statusClass } from "/assets/js/format.js";

export const FILTERS = [
  { key: "all", label: "All" },
  { key: "Waiting", label: "Waiting" },
  { key: "Called", label: "Called" },
  { key: "Completed", label: "Completed" }
];

export const renderTabs = (filter, counts = {}) =>
  FILTERS.map((f) => {
    const n = f.key === "all" ? counts.total : counts[f.key.toLowerCase()];
    return `<button type="button" class="tab" data-action="filter" data-filter="${f.key}" aria-pressed="${f.key === filter}">${f.label}<span class="count">${n ?? 0}</span></button>`;
  }).join("");

export const renderStats = (counts = {}) =>
  [
    ["total", "Registered today", counts.total],
    ["waiting", "Waiting", counts.waiting],
    ["called", "With doctor", counts.called],
    ["completed", "Completed", counts.completed]
  ]
    .map(([cls, label, n]) => `<div class="stat ${cls}"><b>${n ?? 0}</b><span>${label}</span></div>`)
    .join("");

const rowActions = (a) => {
  const pk = a.pk;
  switch (a.status) {
    case "Waiting":
      return `
        <button class="btn btn-call btn-sm" data-action="call" data-pk="${pk}">📣 Call</button>
        <button class="btn btn-ghost btn-sm" data-action="edit" data-pk="${pk}">Edit</button>
        <button class="btn btn-danger btn-sm" data-action="delete" data-pk="${pk}" aria-label="Delete ${e(a.appointmentNo)}">Delete</button>`;
    case "Called":
      return `
        <button class="btn btn-ghost btn-sm" data-action="recall" data-pk="${pk}">🔔 Recall</button>
        <button class="btn btn-done btn-sm" data-action="complete" data-pk="${pk}">✓ Complete</button>
        <button class="btn btn-ghost btn-sm" data-action="requeue" data-pk="${pk}" title="Move back to the waiting list">↩ Waiting</button>`;
    default:
      return `
        <button class="btn btn-ghost btn-sm" data-action="requeue" data-pk="${pk}" title="Move back to the waiting list">↩ Reopen</button>
        <button class="btn btn-danger btn-sm" data-action="delete" data-pk="${pk}" aria-label="Delete ${e(a.appointmentNo)}">Delete</button>`;
  }
};

const timeLabel = (a) => {
  if (a.status === "Completed") return `Done ${formatTime(a.completedAt)}`;
  if (a.status === "Called") return `Called ${formatTime(a.calledAt)}${a.callCount > 1 ? ` · ×${a.callCount}` : ""}`;
  return `Waiting ${since(a.createdAt)}`;
};

export const renderRows = (rows, { filter, query, flashPk }) => {
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (a) =>
      (filter === "all" || a.status === filter) &&
      (!q || a.name.toLowerCase().includes(q) || a.appointmentNo.toLowerCase().includes(q) || a.mobile.includes(q.replace(/\s/g, "")))
  );

  if (!visible.length) {
    const message = rows.length ? "No appointments match this filter." : "Register the first patient using the form.";
    return `<tr><td colspan="6" class="empty"><b>${rows.length ? "Nothing here" : "No appointments yet"}</b>${message}</td></tr>`;
  }

  return visible
    .map(
      (a) => `
      <tr class="is-${a.status.toLowerCase()}${a.pk === flashPk ? " is-flash" : ""}" data-pk="${a.pk}">
        <td class="token-cell">${e(a.appointmentNo)}</td>
        <td class="name-cell"><b>${e(a.name)}</b><small>Registered ${formatTime(a.createdAt)}</small></td>
        <td class="col-mobile">${e(formatMobile(a.mobile))}</td>
        <td><span class="pill ${statusClass(a.status)}">${e(a.status)}</span></td>
        <td class="col-time">${e(timeLabel(a))}</td>
        <td><div class="actions">${rowActions(a)}</div></td>
      </tr>`
    )
    .join("");
};

export const renderNow = (current) => {
  if (!current) return `<p class="now-empty">No one has been called yet.</p>`;
  const meta =
    current.status === "Completed"
      ? `Completed at ${formatTime(current.completedAt)}`
      : `Called at ${formatTime(current.calledAt)}${current.callCount > 1 ? ` · called ${current.callCount} times` : ""}`;
  return `
    <div class="now-token">${e(current.appointmentNo)}</div>
    <div class="now-name">${e(current.name)}</div>
    <div class="now-meta">${e(meta)}</div>`;
};

export const renderIssued = (a) => `
  <div class="token">${e(a.appointmentNo)}</div>
  <p><b>${e(a.name)}</b> is registered.<br />Please share appointment number <b>${e(a.appointmentNo)}</b> with the patient.</p>`;
