/** Thin fetch wrapper around the REST API. Throws Error(message) on non-2xx. */
const request = async (method, url, body) => {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
};

const base = "/api/appointments";

export const api = {
  state: () => request("GET", "/api/state"),
  list: () => request("GET", base),
  register: (input) => request("POST", base, input),
  update: (pk, input) => request("PATCH", `${base}/${pk}`, input),
  remove: (pk) => request("DELETE", `${base}/${pk}`),
  call: (pk) => request("POST", `${base}/${pk}/call`),
  callNext: () => request("POST", `${base}/call-next`),
  recall: (pk) => request("POST", `${base}/${pk}/recall`),
  setStatus: (pk, status) => request("PATCH", `${base}/${pk}/status`, { status })
};
