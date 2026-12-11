/**
 * REST endpoints. Each handler returns { status?, body } and, after a change,
 * calls `notify()` so every connected screen gets the new state over
 * WebSocket.
 *
 *   GET    /api/health
 *   GET    /api/state                       snapshot for the display screen
 *   GET    /api/appointments?status=&date=  list (today by default)
 *   GET    /api/appointments/:pk
 *   POST   /api/appointments                register { name, mobile }
 *   PATCH  /api/appointments/:pk            edit { name?, mobile? }
 *   DELETE /api/appointments/:pk
 *   POST   /api/appointments/call-next      call the first waiting patient
 *   POST   /api/appointments/:pk/call       call (or recall) a patient
 *   POST   /api/appointments/:pk/recall     re-announce the current patient
 *   PATCH  /api/appointments/:pk/status     { status: Waiting|Called|Completed }
 */
import { STATUSES } from "./service.js";
import { AppError } from "../shared/errors.js";

export const createAppointmentRoutes = ({ service, notify }) => {
  /** Broadcast after a call: plays the sound on displays, then sends state. */
  const afterCall = (result) => {
    notify({ called: { appointment: result.appointment, recall: result.recall } });
    return { body: result };
  };

  return [
    { method: "GET", path: "/api/health", handler: () => ({ body: { ok: true, date: service.today() } }) },

    { method: "GET", path: "/api/state", handler: () => ({ body: service.state() }) },

    {
      method: "GET",
      path: "/api/appointments",
      handler: ({ query }) => {
        const status = query.get("status") || undefined;
        if (status && !STATUSES.includes(status)) throw new AppError(400, "Unknown status filter.");
        const date = query.get("date") || undefined;
        if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError(400, "date must be YYYY-MM-DD.");
        return { body: service.list({ status, date }) };
      }
    },

    { method: "GET", path: "/api/appointments/:pk", handler: ({ params }) => ({ body: service.get(params.pk) }) },

    {
      method: "POST",
      path: "/api/appointments",
      handler: ({ body }) => {
        const appointment = service.register(body);
        notify();
        return { status: 201, body: appointment };
      }
    },

    {
      method: "PATCH",
      path: "/api/appointments/:pk",
      handler: ({ params, body }) => {
        const appointment = service.update(params.pk, body);
        notify();
        return { body: appointment };
      }
    },

    {
      method: "DELETE",
      path: "/api/appointments/:pk",
      handler: ({ params }) => {
        const deleted = service.remove(params.pk);
        notify();
        return { body: deleted };
      }
    },

    { method: "POST", path: "/api/appointments/call-next", handler: () => afterCall(service.callNext()) },

    { method: "POST", path: "/api/appointments/:pk/call", handler: ({ params }) => afterCall(service.call(params.pk)) },

    { method: "POST", path: "/api/appointments/:pk/recall", handler: ({ params }) => afterCall(service.recall(params.pk)) },

    {
      method: "PATCH",
      path: "/api/appointments/:pk/status",
      handler: ({ params, body }) => {
        const result = service.setStatus(params.pk, body.status);
        if (body.status === "Called") return afterCall(result);
        notify();
        return { body: result };
      }
    }
  ];
};
