import { PROVIDER_CATALOG, normalizeProviderId, type AiProviderId } from "@/lib/aiSettings";

export interface ProviderImageInput {
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png";
  isOnlineRef?: boolean;
}

export function sanitizeApiError(message: string, apiKey?: string): string {
  let clean = message;
  if (apiKey && apiKey.trim().length >= 6) {
    clean = clean.replaceAll(apiKey.trim(), "[REDACTED]");
  }
  clean = clean.replace(
    /\b(AIza[0-9A-Za-z_-]{16,}|sk-[A-Za-z0-9_-]{16,}|xai-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|gsk_[A-Za-z0-9]{16,}|nvapi-[A-Za-z0-9_-]{16,})\b/g,
    "[REDACTED]",
  );
  return clean;
}

/**
 * Strip markdown fences and locate outermost JSON object `{...}` when an
 * open-weight model includes surrounding commentary.
 */
export function extractJsonPayload(raw: string): string {
  let text = raw.trim();
  if (text.startsWith("```")) {
    const lines = text.split(/\r?\n/);
    if (lines[0]?.startsWith("```")) lines.shift();
    if (lines[lines.length - 1]?.trim() === "```") lines.pop();
    text = lines.join("\n").trim();
  }
  if (!text.startsWith("{")) {
    const first = text.indexOf("{");
    const last = text.lastIndexOf("}");
    if (first >= 0 && last > first) {
      text = text.slice(first, last + 1);
    }
  }
  return text;
}

/**
 * Resolve & SSRF-validate the OpenAI-compatible base URL for a given provider.
 */
export function resolveOpenAICompatEndpoint(
  rawProvider?: string | null,
  customBaseUrl?: string | null,
): { providerId: AiProviderId; baseUrl: string; defaultModel: string } {
  const id = normalizeProviderId(rawProvider);
  const meta = PROVIDER_CATALOG[id];
  if (id !== "custom") {
    if (!meta.baseUrl) {
      throw new Error(`Provider '${id}' uses its native SDK rather than OpenAI chat completions.`);
    }
    return { providerId: id, baseUrl: meta.baseUrl, defaultModel: meta.defaultModel };
  }

  const candidate = (customBaseUrl || meta.baseUrl || "").trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Custom API base URL must be a valid URL (e.g. https://... or http://localhost:11434/v1).");
  }
  const host = parsed.hostname.toLowerCase();
  const isLocal = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !isLocal) {
    throw new Error("Custom API base URL must use https:// (or http://localhost for local Ollama/LM Studio).");
  }
  if (
    !isLocal &&
    (/^(10\.|192\.168\.|169\.254\.|127\.|0\.)/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith(".internal") ||
      host.endsWith(".local"))
  ) {
    throw new Error("Custom API base URL cannot target internal/private network addresses.");
  }
  return { providerId: "custom", baseUrl: parsed.toString().replace(/\/+$/, ""), defaultModel: meta.defaultModel };
}

/**
 * Prioritize user-uploaded photos first and cap total image count at 4 so free
 * open-weight vision providers (Groq / NVIDIA / OpenRouter / GitHub Models)
 * stay comfortably inside payload limits.
 */
export function selectPhotosForVisionProvider(
  photos: ProviderImageInput[],
  maxTotal = 4,
): ProviderImageInput[] {
  const userPhotos = photos.filter((p) => !p.isOnlineRef);
  const refs = photos.filter((p) => p.isOnlineRef);
  return [...userPhotos, ...refs].slice(0, maxTotal);
}

export async function callOpenAICompatibleChat(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userText: string;
  photos: ProviderImageInput[];
  preferJsonObject?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const boundedPhotos = selectPhotosForVisionProvider(opts.photos, 4);
  const content: Array<Record<string, unknown>> = [
    { type: "text", text: opts.userText },
    ...boundedPhotos.map((p) => ({
      type: "image_url",
      image_url: { url: `data:${p.mimeType};base64,${Buffer.from(p.bytes).toString("base64")}` },
    })),
  ];

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (opts.apiKey.trim()) {
    headers.Authorization = `Bearer ${opts.apiKey.trim()}`;
  }
  if (opts.baseUrl.includes("openrouter.ai")) {
    headers["HTTP-Referer"] = "https://github.com/diecast-3d-viewer";
    headers["X-Title"] = "Diecast 3D Viewer";
  }

  const sendRequest = async (useResponseFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: opts.model,
      messages: [
        { role: "system", content: opts.systemPrompt },
        { role: "user", content },
      ],
    };
    if (opts.maxTokens) body.max_tokens = opts.maxTokens;
    if (useResponseFormat) body.response_format = { type: "json_object" };

    return fetch(`${opts.baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
    });
  };

  let res = await sendRequest(Boolean(opts.preferJsonObject));
  // Many open-weight vision providers reject `response_format: { type: "json_object" }` with 400/422; retry seamlessly without it.
  if (!res.ok && opts.preferJsonObject && (res.status === 400 || res.status === 422)) {
    res = await sendRequest(false);
  }
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    const hint = sanitizeApiError(errBody.slice(0, 180), opts.apiKey);
    throw new Error(`Provider HTTP ${res.status}${hint ? `: ${hint}` : ""}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
  };
  const msgContent = data.choices?.[0]?.message?.content;
  const text = Array.isArray(msgContent)
    ? msgContent.map((part) => part?.text || "").join("\n")
    : msgContent;
  if (!text || !text.trim()) {
    throw new Error("Provider returned an empty response.");
  }
  return extractJsonPayload(text);
}
