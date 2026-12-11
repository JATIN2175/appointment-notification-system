/**
 * Composition root: wires the kschema-backed service, the REST routes, the
 * static file server and the WebSocket hub into one Node http.Server.
 *
 *   Browser (doctor desk) --REST--> routes --> service --> kschema --> data/appointments.json
 *                                     |
 *                                  notify()
 *                                     v
 *   Browser (display screens) <--WebSocket (state / called / presence)-- hub
 */
import http from "node:http";
import path from "node:path";
import { createAppointmentService } from "./appointments/service.js";
import { createAppointmentRoutes } from "./appointments/routes.js";
import { createRouter } from "./http/router.js";
import { createStaticHandler } from "./http/static.js";
import { readJson, sendJson } from "./http/respond.js";
import { createHub } from "./realtime/hub.js";

const BODY_METHODS = new Set(["POST", "PUT", "PATCH"]);

export const createApp = ({ root, dataDir, schemaDir, publicDir, timeZone, now, heartbeatMs }) => {
  const service = createAppointmentService({ dataDir, schemaDir, timeZone, now });

  let hub = null;
  const notify = ({ called } = {}) => {
    if (!hub) return;
    if (called) hub.broadcast("called", called);
    hub.broadcast("state", service.state());
  };

  const route = createRouter(createAppointmentRoutes({ service, notify }));

  const serveStatic = createStaticHandler([
    { prefix: "/", dir: publicDir },
    // KeshavSoft browser libraries, served as native ES modules (see import maps in the HTML pages)
    { prefix: "/lib/ws-primitive-bindings/", dir: path.join(root, "node_modules/ws-primitive-bindings/src") },
    { prefix: "/lib/dom-primitive-bindings/", dir: path.join(root, "node_modules/dom-primitive-bindings/src") }
  ]);

  const handleApi = async (req, res, url) => {
    const match = route(req.method, url.pathname);
    if (!match) return sendJson(res, 404, { error: "Endpoint not found." });
    if (match.methodNotAllowed) return sendJson(res, 405, { error: `Method ${req.method} not allowed.` });

    try {
      const body = BODY_METHODS.has(req.method) ? await readJson(req) : {};
      const result = await match.route.handler({ params: match.params, body, query: url.searchParams });
      sendJson(res, result.status ?? 200, result.body);
    } catch (error) {
      const status = error.status ?? 500;
      if (status >= 500) console.error(error);
      sendJson(res, status, { error: status >= 500 ? "Internal server error." : error.message });
    }
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) return handleApi(req, res, url);
    return serveStatic(req, res, url.pathname);
  });

  hub = createHub({ server, getState: () => service.state(), heartbeatMs });

  const listen = (port) =>
    new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, () => resolve(server.address().port));
    });

  const close = async () => {
    await hub.close();
    await new Promise((resolve) => server.close(() => resolve()));
  };

  return { server, service, hub, listen, close };
};
