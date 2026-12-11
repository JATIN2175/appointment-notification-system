import { AppError } from "../shared/errors.js";

export const sendJson = (res, status, body) => {
  const payload = status === 204 ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(payload);
};

/** Read and parse a JSON request body (max 16 KB). */
export const readJson = (req, limit = 16 * 1024) =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new AppError(413, "Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) return resolve({});
      try {
        const data = JSON.parse(text);
        if (data === null || typeof data !== "object" || Array.isArray(data)) {
          return reject(new AppError(400, "Request body must be a JSON object."));
        }
        resolve(data);
      } catch {
        reject(new AppError(400, "Request body is not valid JSON."));
      }
    });
    req.on("error", reject);
  });
