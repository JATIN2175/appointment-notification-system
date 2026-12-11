/**
 * Tiny declarative router: routes are plain objects
 *   { method: "POST", path: "/api/appointments/:pk/call", handler }
 * Path params are captured with named groups; `:pk` only matches digits so
 * "/api/appointments/call-next" never collides with "/api/appointments/:pk".
 */
const PARAM_PATTERNS = { pk: "\\d+" };

const compile = (path) =>
  new RegExp(
    "^" +
      path.replace(/:(\w+)/g, (_, name) => `(?<${name}>${PARAM_PATTERNS[name] ?? "[^/]+"})`) +
      "/?$"
  );

export const createRouter = (routes) => {
  const compiled = routes.map((route) => ({ ...route, pattern: compile(route.path) }));

  return (method, pathname) => {
    let pathMatched = false;
    for (const route of compiled) {
      const match = route.pattern.exec(pathname);
      if (!match) continue;
      pathMatched = true;
      if (route.method === method) return { route, params: match.groups ?? {} };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  };
};
