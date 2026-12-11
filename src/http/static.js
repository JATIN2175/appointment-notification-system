/**
 * Minimal static file server (GET/HEAD) with directory-traversal protection.
 *
 * `mounts` maps URL prefixes to folders. Besides /public it exposes the
 * browser builds of two KeshavSoft packages straight from node_modules, so
 * the pages can `import { bindWs } from "ws-primitive-bindings"` through an
 * import map without any bundler.
 */
import fs from "node:fs";
import path from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg"
};

const notFound = (res) => {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
};

export const createStaticHandler = (mounts) => {
  // Longest prefix first so "/lib/x/" wins over "/".
  const ordered = [...mounts]
    .map((m) => ({ ...m, dir: path.resolve(m.dir) }))
    .sort((a, b) => b.prefix.length - a.prefix.length);

  return (req, res, pathname) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      return res.end();
    }

    const mount = ordered.find((m) => pathname.startsWith(m.prefix));
    if (!mount) return notFound(res);

    let relative;
    try {
      relative = decodeURIComponent(pathname.slice(mount.prefix.length));
    } catch {
      return notFound(res);
    }
    if (relative.includes("\0")) return notFound(res);

    let filePath = path.resolve(mount.dir, "." + path.posix.sep + relative);
    if (filePath !== mount.dir && !filePath.startsWith(mount.dir + path.sep)) return notFound(res);

    fs.stat(filePath, (err, stat) => {
      if (!err && stat.isDirectory()) {
        if (!pathname.endsWith("/")) {
          res.writeHead(301, { Location: pathname + "/" });
          return res.end();
        }
        filePath = path.join(filePath, "index.html");
        return fs.stat(filePath, (err2, stat2) => (err2 ? notFound(res) : stream(stat2)));
      }
      if (err) return notFound(res);
      stream(stat);
    });

    function stream(stat) {
      if (!stat.isFile()) return notFound(res);
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": stat.size,
        "Cache-Control": "no-cache"
      });
      if (req.method === "HEAD") return res.end();
      fs.createReadStream(filePath).pipe(res);
    }
  };
};
