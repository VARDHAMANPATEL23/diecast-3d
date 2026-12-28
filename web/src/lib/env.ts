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

const PROVIDER_ENV_KEYS: Record<string, readonly string[]> = {
  gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GEMINI_API"],
  openrouter: ["OPENROUTER_API_KEY"],
  nvidia: ["NVIDIA_API_KEY", "NVAPI_KEY"],
  groq: ["GROQ_API_KEY"],
  mistral: ["MISTRAL_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  anthropic: ["ANTHROPIC_API_KEY"],
  xai: ["XAI_API_KEY"],
  custom: ["CUSTOM_AI_API_KEY"],
};

export function getProviderApiKey(provider: string): string | null {
  loadRootEnv();
  const candidates = PROVIDER_ENV_KEYS[provider] || [];
  for (const name of candidates) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }
  return null;
}

export function getCustomAiBaseUrl(): string | null {
  loadRootEnv();
  const val = process.env.CUSTOM_AI_BASE_URL?.trim();
  return val || null;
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
