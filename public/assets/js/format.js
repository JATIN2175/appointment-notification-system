/** Escape text before putting it into innerHTML (patient names are user input). */
export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

const timeFormat = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" });
export const formatTime = (iso) => (iso ? timeFormat.format(new Date(iso)) : "");

const dateFormat = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
export const formatDate = (ymd) => (ymd ? dateFormat.format(new Date(`${ymd}T00:00:00`)) : "");

/** "9876543210" -> "98765 43210" */
export const formatMobile = (mobile) => String(mobile ?? "").replace(/^(\d{5})(\d{5})$/, "$1 $2");

/** Minutes since an ISO time, as "just now" / "4 min" / "1 h 5 min". */
export const since = (iso, now = Date.now()) => {
  if (!iso) return "";
  const minutes = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export const statusClass = (status) => `status-${String(status).toLowerCase()}`;
