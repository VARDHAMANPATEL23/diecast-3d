"use client";

import {
  normalizeProviderId,
  PROVIDER_CATALOG,
  type AgentVaultSettings,
  type RoleAssignment,
} from "@/lib/aiSettings";
import {
  callOpenAICompatibleChat,
  resolveOpenAICompatEndpoint,
  type ProviderImageInput,
} from "@/lib/providerClient";

async function fileToVisionPhoto(file: File): Promise<ProviderImageInput | null> {
  const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.byteLength === 0) return null;
  return { bytes: buf, mimeType: mime, isOnlineRef: false };
}

export function dataUrlToVisionPhoto(dataUrl: string): ProviderImageInput | null {
  const match = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const bin = atob(match[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return {
    bytes,
    mimeType: match[1].toLowerCase() as "image/png" | "image/jpeg",
    isOnlineRef: true,
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function callGeminiDirectBrowser(opts: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  photos: ProviderImageInput[];
}): Promise<string> {
  const parts: Array<Record<string, unknown>> = [];
  for (const p of opts.photos.slice(0, 4)) {
    parts.push({
      inlineData: { mimeType: p.mimeType, data: bytesToBase64(p.bytes) },
    });
  }
  parts.push({ text: opts.userPrompt });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    opts.model,
  )}:generateContent?key=${encodeURIComponent(opts.apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.systemPrompt }] },
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) {
    throw new Error(`Gemini direct HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini direct returned empty response.");
  return text;
}

export async function runDirectBrowserPrompt(opts: {
  vault: AgentVaultSettings;
  assignment: RoleAssignment;
  systemPrompt: string;
  userPrompt: string;
  files: File[];
  extraPhotos?: ProviderImageInput[];
}): Promise<{ rawText: string; modelUsed: string; provider: string }> {
  const provider = normalizeProviderId(opts.assignment.provider);
  const meta = PROVIDER_CATALOG[provider];
  if (!meta.directCorsSupported) {
    throw new Error(
      `${meta.label} blocks direct browser CORS requests. Switch Execution mode to Hosted server proxy or pick OpenRouter / Gemini / Groq / Custom URL.`,
    );
  }

  const apiKey = opts.vault.keys[provider]?.trim() || "";
  if (!apiKey && provider !== "custom") {
    throw new Error(`Paste a ${meta.label} API key in your vault to run directly in browser.`);
  }
  const model = opts.assignment.model.trim() || meta.defaultModel;

  const photos: ProviderImageInput[] = [];
  for (const f of opts.files.slice(0, 2)) {
    const p = await fileToVisionPhoto(f);
    if (p) photos.push(p);
  }
  if (opts.extraPhotos) {
    for (const p of opts.extraPhotos.slice(0, 4 - photos.length)) {
      photos.push(p);
    }
  }

  if (provider === "gemini") {
    const rawText = await callGeminiDirectBrowser({
      apiKey,
      model,
      systemPrompt: opts.systemPrompt,
      userPrompt: opts.userPrompt,
      photos,
    });
    return { rawText, modelUsed: model, provider };
  }

  const endpoint = resolveOpenAICompatEndpoint(provider, opts.vault.customBaseUrl);
  const rawText = await callOpenAICompatibleChat({
    baseUrl: endpoint.baseUrl,
    apiKey,
    model,
    systemPrompt: `${opts.systemPrompt}\nRespond ONLY with valid JSON.`,
    userText: opts.userPrompt,
    photos,
    preferJsonObject: provider === "openai" || provider === "xai",
  });
  return { rawText, modelUsed: model, provider };
}
