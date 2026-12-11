import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

/** All settings in one place; override with environment variables. */
export const config = {
  root,
  port: Number(process.env.PORT) || 3000,
  dataDir: process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, "data"),
  schemaDir: path.join(root, "schema"),
  publicDir: path.join(root, "public"),
  timeZone: process.env.CLINIC_TZ || "Asia/Kolkata"
};
