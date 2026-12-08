// Launcher for `next` that works on machines where Windows Application Control
// blocks Next's native compiler (next-swc.*.node). If the native binary can't load,
// we point Next at the bundled WebAssembly compiler instead. Usage: node scripts/next.mjs dev
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const env = { ...process.env };

try {
  require(`@next/swc-${process.platform}-${process.arch}${process.platform === "win32" ? "-msvc" : process.platform === "linux" ? "-gnu" : ""}`);
} catch {
  try {
    env.NEXT_TEST_WASM_DIR = path.dirname(require.resolve("@next/swc-wasm-nodejs/package.json"));
    console.log("[webintentos] Native SWC unavailable; using WebAssembly compiler (slower first compile).");
  } catch {
    console.warn("[webintentos] Native SWC unavailable and @next/swc-wasm-nodejs not installed.");
  }
}

const nextBin = require.resolve("next/dist/bin/next");
const child = spawn(process.execPath, [nextBin, ...process.argv.slice(2)], { stdio: "inherit", env });
child.on("exit", (code) => process.exit(code ?? 0));
// Make sure stopping the launcher also stops Next (otherwise an orphan keeps port 3000).
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  process.on(sig, () => {
    child.kill(sig);
    setTimeout(() => process.exit(0), 1500).unref();
  });
}
process.on("exit", () => { if (child.exitCode === null) child.kill(); });
