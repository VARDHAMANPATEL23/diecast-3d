export type AiProviderId =
  | "gemini"
  | "github"
  | "openrouter"
  | "nvidia"
  | "groq"
  | "mistral"
  | "openai"
  | "anthropic"
  | "xai"
  | "custom";

export interface ProviderMeta {
  id: AiProviderId;
  label: string;
  tier: "free" | "paid";
  freeNote: string;
  baseUrl: string | null;
  defaultModel: string;
  suggestedModels: readonly string[];
  keyPlaceholder: string;
}

export const PROVIDER_CATALOG: Record<AiProviderId, ProviderMeta> = {
  gemini: {
    id: "gemini",
    label: "Gemini (Google)",
    tier: "free",
    freeNote: "Free tier (no card via Google AI Studio)",
    baseUrl: null,
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-4-helium"],
    keyPlaceholder: "AIza...",
  },
  github: {
    id: "github",
    label: "GitHub Models",
    tier: "free",
    freeNote: "Free GPT-4o / Llama Vision via GitHub PAT (no card)",
    baseUrl: "https://models.inference.ai.azure.com",
    defaultModel: "gpt-4o",
    suggestedModels: ["gpt-4o", "Llama-3.2-90B-Vision-Instruct", "Phi-4-multimodal-instruct"],
    keyPlaceholder: "github_pat_... / ghp_...",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (:free)",
    tier: "free",
    freeNote: "Free router & open vision models (no card)",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "openrouter/free",
    suggestedModels: [
      "openrouter/free",
      "nvidia/nemotron-nano-12b-v2-vl:free",
      "qwen/qwen2.5-vl-72b-instruct:free",
    ],
    keyPlaceholder: "sk-or-v1-...",
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    tier: "free",
    freeNote: "Free dev prototyping via build.nvidia.com (no card)",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    defaultModel: "meta/llama-3.2-90b-vision-instruct",
    suggestedModels: [
      "meta/llama-3.2-90b-vision-instruct",
      "qwen/qwen2.5-vl-7b-instruct",
      "nvidia/nemotron-3.5-super-vl",
    ],
    keyPlaceholder: "nvapi-...",
  },
  groq: {
    id: "groq",
    label: "Groq",
    tier: "free",
    freeNote: "Ultra-fast LPU free tier (no card)",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    suggestedModels: [
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "meta-llama/llama-4-maverick-17b-128e-instruct",
    ],
    keyPlaceholder: "gsk_...",
  },
  mistral: {
    id: "mistral",
    label: "Mistral",
    tier: "free",
    freeNote: "Free experiment console tier (no card)",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "pixtral-large-latest",
    suggestedModels: ["pixtral-large-latest", "pixtral-12b-2409", "mistral-small-latest"],
    keyPlaceholder: "...",
  },
  openai: {
    id: "openai",
    label: "ChatGPT (OpenAI)",
    tier: "paid",
    freeNote: "OpenAI BYOK",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1",
    suggestedModels: ["gpt-4.1", "o3", "gpt-4o"],
    keyPlaceholder: "sk-...",
  },
  anthropic: {
    id: "anthropic",
    label: "Claude (Anthropic)",
    tier: "paid",
    freeNote: "Anthropic BYOK",
    baseUrl: null,
    defaultModel: "claude-sonnet-4-20250514",
    suggestedModels: ["claude-sonnet-4-20250514", "claude-opus-4-20250514"],
    keyPlaceholder: "sk-ant-...",
  },
  xai: {
    id: "xai",
    label: "Grok (xAI)",
    tier: "paid",
    freeNote: "xAI BYOK",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4",
    suggestedModels: ["grok-4", "grok-2-vision-1212"],
    keyPlaceholder: "xai-...",
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI URL",
    tier: "free",
    freeNote: "Any OpenAI-compatible API or local Ollama / LM Studio",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5vl:7b",
    suggestedModels: ["qwen2.5vl:7b", "llama3.2-vision"],
    keyPlaceholder: "Optional / provider token...",
  },
};

export interface AiProviderSettings {
  provider: AiProviderId;
  model: string;
  apiKey: string;
  customBaseUrl?: string;
}

const STORAGE_KEY = "diecast_ai_settings_v1";
const CHANGE_EVENT = "diecast-ai-settings-changed";

export function defaultAiSettings(): AiProviderSettings {
  return {
    provider: "gemini",
    model: PROVIDER_CATALOG.gemini.defaultModel,
    apiKey: "",
    customBaseUrl: "",
  };
}

export function normalizeProviderId(rawProvider?: string | null): AiProviderId {
  const low = (rawProvider || "gemini").trim().toLowerCase();
  if (low === "chatgpt") return "openai";
  if (low === "claude") return "anthropic";
  if (low === "grok") return "xai";
  return low in PROVIDER_CATALOG ? (low as AiProviderId) : "gemini";
}

export function parseAiSettings(raw: string | null): AiProviderSettings {
  if (!raw) return defaultAiSettings();
  try {
    const parsed = JSON.parse(raw) as Partial<AiProviderSettings>;
    const provider = normalizeProviderId(parsed.provider);
    return {
      provider,
      model: parsed.model?.trim() || PROVIDER_CATALOG[provider].defaultModel,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      customBaseUrl: typeof parsed.customBaseUrl === "string" ? parsed.customBaseUrl : "",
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
  if (current.provider === "custom" && current.customBaseUrl?.trim()) {
    headers["X-AI-Base-Url"] = current.customBaseUrl.trim();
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
