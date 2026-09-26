const { spawn } = require("child_process");
const path = require("path");

const tsxBin = path.resolve(__dirname, "../node_modules/.bin/tsx");
const serverTs = path.resolve(__dirname, "../server.ts");

const child = spawn(process.execPath, [tsxBin, serverTs], {
  stdio: "inherit",
  env: process.env,
});

child.on("exit", (code, signal) => {
  process.exit(code !== null ? code : signal ? 1 : 0);
});

process.on("SIGINT", () => child.kill("SIGINT"));
process.on("SIGTERM", () => child.kill("SIGTERM"));
