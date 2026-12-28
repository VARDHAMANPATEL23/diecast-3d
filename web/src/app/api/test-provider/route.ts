import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { PROVIDER_CATALOG, normalizeProviderId } from "@/lib/aiSettings";
import { getCustomAiBaseUrl, getGeminiApiKey, getProviderApiKey } from "@/lib/env";
import {
  callOpenAICompatibleChat,
  resolveOpenAICompatEndpoint,
  sanitizeApiError,
} from "@/lib/providerClient";

export async function POST(request: Request): Promise<NextResponse> {
  const provider = normalizeProviderId(request.headers.get("x-ai-provider"));
  const meta = PROVIDER_CATALOG[provider];
  const requestedModel = request.headers.get("x-ai-model")?.trim() || meta.defaultModel;
  const apiKey = request.headers.get("x-ai-api-key")?.trim() || getProviderApiKey(provider) || "";
  const customBaseUrl =
    request.headers.get("x-ai-base-url")?.trim() ||
    (provider === "custom" ? getCustomAiBaseUrl() || undefined : undefined);
  const t0 = Date.now();

  try {
    let reply = "";
    if (provider === "gemini") {
      const effectiveKey = apiKey || getGeminiApiKey() || "";
      if (!effectiveKey) {
        return NextResponse.json({ ok: false, error: "Gemini API key not configured." }, { status: 400 });
      }
      const ai = new GoogleGenAI({ apiKey: effectiveKey, httpOptions: { timeout: 15_000 } });
      const res = await ai.models.generateContent({
        model: requestedModel,
        contents: "Reply with OK",
      });
      reply = (res.text || "").trim().slice(0, 40);
    } else if (provider === "anthropic") {
      if (!apiKey) {
        return NextResponse.json({ ok: false, error: "API key required for Claude (Anthropic)." }, { status: 400 });
      }
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: requestedModel,
          max_tokens: 64,
          messages: [{ role: "user", content: "Reply with OK" }],
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        throw new Error(`Anthropic HTTP ${res.status}`);
      }
      const data = (await res.json()) as { content?: Array<{ text?: string }> };
      reply = (data.content?.[0]?.text || "OK").trim().slice(0, 40);
    } else {
      const endpoint = resolveOpenAICompatEndpoint(provider, customBaseUrl);
      if (!apiKey && provider !== "custom") {
        return NextResponse.json({ ok: false, error: `API key required for ${meta.label}.` }, { status: 400 });
      }
      reply = await callOpenAICompatibleChat({
        baseUrl: endpoint.baseUrl,
        apiKey,
        model: requestedModel,
        systemPrompt: "You are a connectivity check.",
        userText: "Reply with OK",
        photos: [],
        preferJsonObject: false,
        maxTokens: 256,
        timeoutMs: 30_000,
      });
      reply = reply.trim().slice(0, 40);
    }

    return NextResponse.json(
      {
        ok: true,
        provider,
        model: requestedModel,
        latencyMs: Date.now() - t0,
        reply: reply || "OK",
      },
      { status: 200 },
    );
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Provider connection test failed.";
    return NextResponse.json(
      {
        ok: false,
        provider,
        model: requestedModel,
        error: sanitizeApiError(raw, apiKey),
      },
      { status: 502 },
    );
  }
}
