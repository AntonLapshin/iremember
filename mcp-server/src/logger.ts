import { appendFileSync } from "node:fs";

const DEBUG_ENV = "IREMEMBER_DEBUG";
const LOG_FILE_ENV = "IREMEMBER_LOG_FILE";

let logFilePath: string | null = null;

function isDebug(): boolean {
  return process.env[DEBUG_ENV] === "true" || process.env[DEBUG_ENV] === "1";
}

function getLogFile(): string | null {
  if (logFilePath !== null) return logFilePath;
  logFilePath = process.env[LOG_FILE_ENV] || null;
  return logFilePath;
}

function timestamp(): string {
  return new Date().toISOString();
}

export function log(...args: unknown[]): void {
  if (!isDebug()) return;

  const msg = `[${timestamp()}] ${args
    .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
    .join(" ")}`;

  const lf = getLogFile();
  if (lf) {
    try {
      appendFileSync(lf, msg + "\n");
    } catch {
      process.stderr.write(msg + "\n");
    }
  } else {
    process.stderr.write(msg + "\n");
  }
}
