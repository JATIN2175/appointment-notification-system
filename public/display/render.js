/** Pure render helpers for the display screen. */
import { escapeHtml as e, formatTime } from "/assets/js/format.js";

export const nowCard = (current) => {
  if (!current) {
    return { empty: true, token: "— — —", name: "Please wait for your number", status: null, sub: "" };
  }
  const sub =
    current.status === "Completed"
      ? `Consultation completed at ${formatTime(current.completedAt)} · next number will be called shortly`
      : current.status === "Called"
        ? `Please proceed to the doctor · called at ${formatTime(current.calledAt)}`
        : "";
  return { empty: false, token: current.appointmentNo, name: current.name, status: current.status, sub };
};

export const listItems = (rows, emptyText, showTime = false) =>
  rows.length
    ? rows
        .map(
          (a) =>
            `<li><span class="t">${e(a.appointmentNo)}</span><span class="n">${e(a.name)}</span>${
              showTime ? `<span class="s">${e(formatTime(a.calledAt))}</span>` : ""
            }</li>`
        )
        .join("")
    : `<li class="muted">${e(emptyText)}</li>`;

export const counts = (c = {}) =>
  `<span><b>${c.waiting ?? 0}</b>waiting</span><span><b>${c.completed ?? 0}</b>completed</span>`;
