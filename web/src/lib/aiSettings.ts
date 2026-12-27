export type AiProviderId = "gemini" | "openai" | "anthropic" | "xai";

export interface ProviderMeta {
  id: AiProviderId;
  label: string;
  defaultModel: string;
  suggestedModels: readonly string[];
  keyPlaceholder: string;
}

export const PROVIDER_CATALOG: Record<AiProviderId, ProviderMeta> = {
  gemini: {
    id: "gemini",
    label: "Gemini (Google)",
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-3.6-flash", "gemini-3.7-flash"],
    keyPlaceholder: "AIza...",
  },
  openai: {
    id: "openai",
    label: "ChatGPT (OpenAI)",
    defaultModel: "gpt-4.1",
    suggestedModels: ["gpt-4.1", "gpt-4o", "gpt-4.1-mini"],
    keyPlaceholder: "sk-...",
  },
  anthropic: {
    id: "anthropic",
    label: "Claude (Anthropic)",
    defaultModel: "claude-sonnet-4-20250514",
    suggestedModels: ["claude-sonnet-4-20250514", "claude-opus-4-20250514"],
    keyPlaceholder: "sk-ant-...",
  },
  xai: {
    id: "xai",
    label: "Grok (xAI)",
    defaultModel: "grok-2-vision-1212",
    suggestedModels: ["grok-2-vision-1212", "grok-4"],
    keyPlaceholder: "xai-...",
  },
};

export interface AiProviderSettings {
  provider: AiProviderId;
  model: string;
  apiKey: string;
}

const STORAGE_KEY = "diecast_ai_settings_v1";
const CHANGE_EVENT = "diecast-ai-settings-changed";

export function defaultAiSettings(): AiProviderSettings {
  return {
    provider: "gemini",
    model: PROVIDER_CATALOG.gemini.defaultModel,
    apiKey: "",
  };
}

export function parseAiSettings(raw: string | null): AiProviderSettings {
  if (!raw) return defaultAiSettings();
  try {
    const parsed = JSON.parse(raw) as Partial<AiProviderSettings>;
    const provider: AiProviderId =
      parsed.provider && parsed.provider in PROVIDER_CATALOG ? parsed.provider : "gemini";
    return {
      provider,
      model: parsed.model?.trim() || PROVIDER_CATALOG[provider].defaultModel,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
    };
  } catch {
    return defaultAiSettings();
  }
}

export function subscribeAiSettings(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

export function getAiSettingsRawSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getAiSettingsServerSnapshot(): string | null {
  return null;
}

export function loadAiSettings(): AiProviderSettings {
  return parseAiSettings(getAiSettingsRawSnapshot());
}

export function saveAiSettings(settings: AiProviderSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function clearAiSettings(): AiProviderSettings {
  const clean = defaultAiSettings();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new Event(CHANGE_EVENT));
    } catch {
      // Ignore storage errors
    }
  }
  return clean;
}

export function buildAiHeaders(settings?: AiProviderSettings): Record<string, string> {
  const current = settings ?? loadAiSettings();
  const headers: Record<string, string> = {
    "X-AI-Provider": current.provider,
    "X-AI-Model": current.model.trim() || PROVIDER_CATALOG[current.provider].defaultModel,
  };
  if (current.apiKey.trim()) {
    headers["X-AI-Api-Key"] = current.apiKey.trim();
  }
  return headers;
}

export function getClientApiBase(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim().replace(/\/+$/, "");
}

export function getServerApiBase(): string {
  return (
    process.env.BACKEND_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
}

export function apiUrl(path: string): string {
  const base = getClientApiBase();
  if (!base) return path;
  return path.startsWith("/") ? `${base}${path}` : `${base}/${path}`;
}
