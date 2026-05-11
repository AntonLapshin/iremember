import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { load as parseYaml } from "js-yaml";
import { log } from "./logger.js";
import { Config, ConfigSchema } from "./types.js";

const CONFIG_FILE_ENV = "IREMEMBER_CONFIG";

function findConfigPath(): string {
  if (process.env[CONFIG_FILE_ENV]) {
    const explicit = resolve(process.cwd(), process.env[CONFIG_FILE_ENV]!);
    if (existsSync(explicit)) return explicit;
    return resolve(process.env[CONFIG_FILE_ENV]!);
  }

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd(), "config.yaml"),
    resolve(process.cwd(), "iremember", "config.yaml"),
    resolve(scriptDir, "..", "..", "..", "config.yaml"),
    resolve(scriptDir, "..", "config.yaml"),
  ];

  for (const p of candidates) {
    if (existsSync(p)) return p;
  }

  return candidates[0];
}

let cachedConfig: Config | null = null;

export function loadConfig(): Config {
  if (cachedConfig) return cachedConfig;
  const configPath = findConfigPath();
  log(`[iremember] Looking for config at: ${configPath}`);
  let raw: unknown;
  try {
    const content = readFileSync(configPath, "utf-8");
    raw = parseYaml(content);
  } catch (err) {
    log(`[iremember] Failed to read config at ${configPath}:`, err);
    throw new Error(`Cannot load config: ${configPath}`);
  }
  const result = ConfigSchema.safeParse(raw);
  if (!result.success) {
    log("[iremember] Invalid config:", result.error.format());
    throw new Error("Invalid config.yaml");
  }
  log(`[iremember] Config loaded from ${configPath}`);
  cachedConfig = result.data;
  return cachedConfig;
}

export function getConfig(): Config {
  if (!cachedConfig) return loadConfig();
  return cachedConfig;
}
