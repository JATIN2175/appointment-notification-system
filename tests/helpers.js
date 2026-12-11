import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));
export const schemaDir = path.join(root, "schema");

/** Fresh temporary data folder for each test, so tests never touch data/. */
export const tempDataDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "appointments-test-"));

/** A controllable clock: starts at 10:00 IST on 12 Dec 2026, advance with tick(ms). */
export const fakeClock = (start = "2026-12-12T04:30:00.000Z") => {
  let t = new Date(start).getTime();
  return { now: () => new Date(t), tick: (ms = 60_000) => (t += ms), set: (iso) => (t = new Date(iso).getTime()) };
};
