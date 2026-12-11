import os from "node:os";
import { config } from "./src/config.js";
import { createApp } from "./src/app.js";

const app = createApp(config);
const port = await app.listen(config.port);

const lanAddresses = Object.values(os.networkInterfaces())
  .flat()
  .filter((net) => net && net.family === "IPv4" && !net.internal)
  .map((net) => net.address);

console.log(`\nAppointment system running`);
console.log(`  Doctor desk : http://localhost:${port}/doctor/`);
console.log(`  Display     : http://localhost:${port}/display/`);
for (const ip of lanAddresses) console.log(`  On your LAN : http://${ip}:${port}/display/  (open on a TV / second screen)`);
console.log(`  Data file   : ${config.dataDir}${process.platform === "win32" ? "\\" : "/"}appointments.json\n`);

const shutdown = async () => {
  await app.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
