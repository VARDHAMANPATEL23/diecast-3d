export type AiProviderId =
  | "gemini"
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
  signupUrl: string;
  baseUrl: string | null;
  defaultModel: string;
  suggestedModels: readonly string[];
  keyPlaceholder: string;
  directCorsSupported: boolean;
}

export const PROVIDER_CATALOG: Record<AiProviderId, ProviderMeta> = {
  gemini: {
    id: "gemini",
    label: "Gemini (Google)",
    tier: "free",
    freeNote: "Free tier (no card via Google AI Studio)",
    signupUrl: "https://aistudio.google.com/apikey",
    baseUrl: null,
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-4-helium"],
    keyPlaceholder: "AIza...",
    directCorsSupported: true,
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (:free)",
    tier: "free",
    freeNote: "Free router & open vision models (no card)",
    signupUrl: "https://openrouter.ai/keys",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "nvidia/nemotron-3.5-super-vl:free",
    suggestedModels: [
      "nvidia/nemotron-3.5-super-vl:free",
      "openrouter/free",
      "google/gemma-4-31b-it:free",
      "google/gemma-4-26b-a4b-it:free",
      "z-ai/glm-5.3:free",
    ],
    keyPlaceholder: "sk-or-v1-...",
    directCorsSupported: true,
  },
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    tier: "free",
    freeNote: "Free dev prototyping via build.nvidia.com (Hosted proxy mode)",
    signupUrl: "https://build.nvidia.com/",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    defaultModel: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    suggestedModels: [
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
      "qwen/qwen4-35b-a3b",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      "nvidia/nemotron-3.5-lightning-30b-a3b",
      "poolside/laguna-xs-2.1",
    ],
    keyPlaceholder: "nvapi-...",
    directCorsSupported: false,
  },
  groq: {
    id: "groq",
    label: "Groq",
    tier: "free",
    freeNote: "Ultra-fast LPU free tier (no card)",
    signupUrl: "https://console.groq.com/keys",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    suggestedModels: [
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "meta-llama/llama-4-maverick-17b-128e-instruct",
    ],
    keyPlaceholder: "gsk_...",
    directCorsSupported: true,
  },
  mistral: {
    id: "mistral",
    label: "Mistral",
    tier: "free",
    freeNote: "Free Experiment plan on console.mistral.ai (activate plan in Billing)",
    signupUrl: "https://console.mistral.ai/api-keys",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-medium-latest",
    suggestedModels: ["mistral-medium-latest", "mistral-small-latest", "codestral-latest"],
    keyPlaceholder: "...",
    directCorsSupported: true,
  },
  openai: {
    id: "openai",
    label: "ChatGPT (OpenAI)",
    tier: "paid",
    freeNote: "OpenAI BYOK",
    signupUrl: "https://platform.openai.com/api-keys",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1",
    suggestedModels: ["gpt-4.1", "o3", "gpt-4o"],
    keyPlaceholder: "sk-...",
    directCorsSupported: true,
  },
  anthropic: {
    id: "anthropic",
    label: "Claude (Anthropic)",
    tier: "paid",
    freeNote: "Anthropic BYOK (Hosted proxy or CORS header)",
    signupUrl: "https://console.anthropic.com/settings/keys",
    baseUrl: null,
    defaultModel: "claude-sonnet-4-20250514",
    suggestedModels: ["claude-sonnet-4-20250514", "claude-opus-4-20250514"],
    keyPlaceholder: "sk-ant-...",
    directCorsSupported: false,
  },
  xai: {
    id: "xai",
    label: "Grok (xAI)",
    tier: "paid",
    freeNote: "xAI BYOK",
    signupUrl: "https://console.x.ai/",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4",
    suggestedModels: ["grok-4", "grok-2-vision-1212"],
    keyPlaceholder: "xai-...",
    directCorsSupported: true,
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI URL",
    tier: "free",
    freeNote: "Any OpenAI-compatible API or local Ollama / LM Studio",
    signupUrl: "https://ollama.com/library/qwen2.5vl",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "qwen2.5vl:7b",
    suggestedModels: ["qwen2.5vl:7b", "llama3.2-vision"],
    keyPlaceholder: "Optional / provider token...",
    directCorsSupported: true,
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

export type ExecutionMode = "hosted" | "direct";
export type OrchestratorRole = "vision" | "coder" | "critic";

export interface RoleAssignment {
  provider: AiProviderId;
  model: string;
}

export interface AgentVaultSettings {
  executionMode: ExecutionMode;
  keys: Partial<Record<AiProviderId, string>>;
  customBaseUrl?: string;
  roles: Record<OrchestratorRole, RoleAssignment>;
}

const VAULT_STORAGE_KEY = "diecast_agent_vault_v1";
const VAULT_CHANGE_EVENT = "diecast-agent-vault-changed";

export function defaultFreeRoles(): Record<OrchestratorRole, RoleAssignment> {
  return {
    vision: {
      provider: "gemini",
      model: "gemini-2.5-flash",
    },
    coder: {
      provider: "gemini",
      model: "gemini-2.5-flash",
    },
    critic: {
      provider: "gemini",
      model: "gemini-2.5-flash",
    },
  };
}

export function defaultDirectRoles(): Record<OrchestratorRole, RoleAssignment> {
  return {
    vision: {
      provider: "openrouter",
      model: "nvidia/nemotron-3.5-super-vl:free",
    },
    coder: {
      provider: "gemini",
      model: "gemini-2.5-flash",
    },
    critic: {
      provider: "openrouter",
      model: "nvidia/nemotron-3.5-super-vl:free",
    },
  };
}

export function defaultVaultSettings(): AgentVaultSettings {
  return {
    executionMode: "hosted",
    keys: {},
    customBaseUrl: "http://localhost:11434/v1",
    roles: defaultFreeRoles(),
  };
}

export function parseVaultSettings(raw: string | null): AgentVaultSettings {
  const fallback = defaultVaultSettings();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<AgentVaultSettings>;
    const executionMode: ExecutionMode = parsed.executionMode === "direct" ? "direct" : "hosted";
    const keys: Partial<Record<AiProviderId, string>> = {};
    if (parsed.keys && typeof parsed.keys === "object") {
      for (const [k, v] of Object.entries(parsed.keys)) {
        if (typeof v === "string" && k in PROVIDER_CATALOG) {
          keys[k as AiProviderId] = v;
        }
      }
    }
    const roles = defaultFreeRoles();
    for (const role of ["vision", "coder", "critic"] as const) {
      const candidate = parsed.roles?.[role];
      if (candidate && typeof candidate === "object") {
        const provider = normalizeProviderId(candidate.provider);
        roles[role] = {
          provider,
          model: candidate.model?.trim() || PROVIDER_CATALOG[provider].defaultModel,
        };
      }
    }
    return {
      executionMode,
      keys,
      customBaseUrl:
        typeof parsed.customBaseUrl === "string" ? parsed.customBaseUrl : fallback.customBaseUrl,
      roles,
    };
  } catch {
    return fallback;
  }
}

export function subscribeVaultSettings(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", listener);
  window.addEventListener(VAULT_CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(VAULT_CHANGE_EVENT, listener);
  };
}

export function getVaultRawSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(VAULT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getVaultServerSnapshot(): string | null {
  return null;
}

export function loadVaultSettings(): AgentVaultSettings {
  const vault = parseVaultSettings(getVaultRawSnapshot());
  const legacy = loadAiSettings();
  if (legacy.apiKey.trim() && !vault.keys[legacy.provider]?.trim()) {
    vault.keys[legacy.provider] = legacy.apiKey.trim();
  }
  return vault;
}

export function saveVaultSettings(vault: AgentVaultSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(vault));
    window.dispatchEvent(new Event(VAULT_CHANGE_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearVaultSettings(): AgentVaultSettings {
  const clean = defaultVaultSettings();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(VAULT_STORAGE_KEY);
      window.dispatchEvent(new Event(VAULT_CHANGE_EVENT));
    } catch {
      // Ignore storage errors
    }
  }
  return clean;
}

export function buildRoleHeaders(
  vault: AgentVaultSettings,
  assignment: RoleAssignment,
): Record<string, string> {
  const provider = normalizeProviderId(assignment.provider);
  const headers: Record<string, string> = {
    "X-AI-Provider": provider,
    "X-AI-Model": assignment.model.trim() || PROVIDER_CATALOG[provider].defaultModel,
  };
  const key = vault.keys[provider]?.trim();
  if (key) {
    headers["X-AI-Api-Key"] = key;
  }
  if (provider === "custom" && vault.customBaseUrl?.trim()) {
    headers["X-AI-Base-Url"] = vault.customBaseUrl.trim();
  }
  return headers;
}
