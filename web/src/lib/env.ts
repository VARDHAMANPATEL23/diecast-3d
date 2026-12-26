import fs from "node:fs";
import path from "node:path";

let envLoaded = false;

function loadRootEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "..", ".env"),
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(/*turbopackIgnore: true*/ candidate)) continue;
    const lines = fs.readFileSync(/*turbopackIgnore: true*/ candidate, "utf-8").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const idx = line.indexOf("=");
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, "");
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
    break;
  }
}

export function getGeminiApiKey(): string | null {
  loadRootEnv();
  for (const name of ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_API"]) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }
  return null;
}

export function getGeminiModel(): string {
  loadRootEnv();
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

export function getLibraryDir(): string {
  if (process.env.LIBRARY_DIR?.trim()) {
    return path.resolve(process.env.LIBRARY_DIR.trim());
  }
  const parentLib = path.resolve(process.cwd(), "..", "library");
  if (fs.existsSync(parentLib)) return parentLib;
  return path.resolve(process.cwd(), "library");
}
