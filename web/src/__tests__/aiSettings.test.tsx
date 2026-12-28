import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { POST as testProviderPost } from "@/app/api/test-provider/route";
import { AiProviderSettingsPanel } from "@/components/AiProviderSettings";
import {
  apiUrl,
  buildAiHeaders,
  clearAiSettings,
  loadAiSettings,
  saveAiSettings,
} from "@/lib/aiSettings";
import {
  callOpenAICompatibleChat,
  extractJsonPayload,
  resolveOpenAICompatEndpoint,
  sanitizeApiError,
  selectPhotosForVisionProvider,
} from "@/lib/providerClient";

describe("BYOK multi-provider settings", () => {
  afterEach(() => {
    cleanup();
    clearAiSettings();
    vi.unstubAllEnvs();
  });

  it("persists provider, model, and custom API key cleanly into request headers", () => {
    saveAiSettings({
      provider: "anthropic",
      model: "claude-sonnet-4-20250514",
      apiKey: "sk-ant-test-key",
    });

    const loaded = loadAiSettings();
    expect(loaded.provider).toBe("anthropic");
    expect(buildAiHeaders(loaded)).toEqual({
      "X-AI-Provider": "anthropic",
      "X-AI-Model": "claude-sonnet-4-20250514",
      "X-AI-Api-Key": "sk-ant-test-key",
    });
  });

  it("resolves relative paths locally and prefixes NEXT_PUBLIC_API_BASE_URL when configured", () => {
    expect(apiUrl("/api/models")).toBe("/api/models");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://diecast-backend.onrender.com/");
    expect(apiUrl("/api/models")).toBe("https://diecast-backend.onrender.com/api/models");
  });

  it("lets the user switch providers and enter or clear an API key in the UI", () => {
    render(<AiProviderSettingsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /API key & model/i }));

    fireEvent.click(screen.getByRole("button", { name: /Grok \(xAI\)/i }));
    const keyInput = screen.getByLabelText(/Your Grok \(xAI\) API key/i) as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: "xai-user-token" } });

    expect(loadAiSettings().provider).toBe("xai");
    expect(loadAiSettings().apiKey).toBe("xai-user-token");

    fireEvent.click(screen.getByRole("button", { name: /^Clear$/i }));
    expect(loadAiSettings().apiKey).toBe("");
  });

  it("validates custom OpenAI endpoints cleanly and forwards free-provider headers", async () => {
    saveAiSettings({
      provider: "custom",
      model: "qwen2.5vl:7b",
      apiKey: "local-key",
      customBaseUrl: "http://localhost:11434/v1/",
    });
    expect(buildAiHeaders(loadAiSettings())).toEqual({
      "X-AI-Provider": "custom",
      "X-AI-Model": "qwen2.5vl:7b",
      "X-AI-Api-Key": "local-key",
      "X-AI-Base-Url": "http://localhost:11434/v1/",
    });

    expect(resolveOpenAICompatEndpoint("openrouter").baseUrl).toBe("https://openrouter.ai/api/v1");
    expect(resolveOpenAICompatEndpoint("nvidia").baseUrl).toBe("https://integrate.api.nvidia.com/v1");
    expect(resolveOpenAICompatEndpoint("groq").baseUrl).toBe("https://api.groq.com/openai/v1");
    expect(resolveOpenAICompatEndpoint("mistral").baseUrl).toBe("https://api.mistral.ai/v1");

    expect(() => resolveOpenAICompatEndpoint("custom", "http://169.254.169.254/latest")).toThrow();
    expect(() => resolveOpenAICompatEndpoint("custom", "https://192.168.1.10/v1")).toThrow();
    expect(resolveOpenAICompatEndpoint("custom", "http://localhost:11434/v1/").baseUrl).toBe(
      "http://localhost:11434/v1",
    );

    expect(extractJsonPayload("Here is the JSON:\n```json\n{\"ok\":true}\n```")).toBe("{\"ok\":true}");
    expect(sanitizeApiError("Bad ghp_1234567890abcdefghij", "ghp_1234567890abcdefghij")).not.toContain("ghp_");

    const capped = selectPhotosForVisionProvider(
      [
        { bytes: new Uint8Array([1]), mimeType: "image/jpeg", isOnlineRef: true },
        { bytes: new Uint8Array([2]), mimeType: "image/jpeg", isOnlineRef: false },
        { bytes: new Uint8Array([3]), mimeType: "image/jpeg", isOnlineRef: false },
        { bytes: new Uint8Array([4]), mimeType: "image/jpeg", isOnlineRef: true },
        { bytes: new Uint8Array([5]), mimeType: "image/jpeg", isOnlineRef: true },
      ],
      4,
    );
    expect(capped).toHaveLength(4);
    expect(capped[0].isOnlineRef).toBe(false);
    expect(capped[1].isOnlineRef).toBe(false);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("response_format unsupported", { status: 400 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "{\"ok\":1}" } }] }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const reply = await callOpenAICompatibleChat({
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "sk-or-test-key-123456",
      model: "openrouter/free",
      systemPrompt: "Sys",
      userText: "Hi",
      photos: [],
      preferJsonObject: true,
    });
    expect(reply).toBe("{\"ok\":1}");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it("tests POST /api/test-provider validation, live check, and key redaction", async () => {
    const missingKeyRes = await testProviderPost(
      new Request("http://localhost:3000/api/test-provider", {
        method: "POST",
        headers: { "x-ai-provider": "groq", "x-ai-model": "meta-llama/llama-4-scout-17b-16e-instruct" },
      }),
    );
    expect(missingKeyRes.status).toBe(400);
    const missingBody = (await missingKeyRes.json()) as { ok: boolean; error?: string };
    expect(missingBody.ok).toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 }),
      ),
    );
    const okRes = await testProviderPost(
      new Request("http://localhost:3000/api/test-provider", {
        method: "POST",
        headers: {
          "x-ai-provider": "openrouter",
          "x-ai-model": "openrouter/free",
          "x-ai-api-key": "sk-or-test-key-secret",
        },
      }),
    );
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as { ok: boolean; provider: string; reply: string };
    expect(okBody.ok).toBe(true);
    expect(okBody.provider).toBe("openrouter");
    expect(okBody.reply).toBe("OK");
    vi.unstubAllGlobals();

    vi.stubEnv("GROQ_API_KEY", "gsk_from_env_12345");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 }),
      ),
    );
    const envRes = await testProviderPost(
      new Request("http://localhost:3000/api/test-provider", {
        method: "POST",
        headers: { "x-ai-provider": "groq" },
      }),
    );
    expect(envRes.status).toBe(200);
    vi.unstubAllGlobals();
  });

  it("renders direct key portal link for selected provider", () => {
    render(<AiProviderSettingsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /API key & model/i }));
    fireEvent.click(screen.getByRole("button", { name: /NVIDIA NIM/i }));
    const link = screen.getByRole("link", { name: /Get NVIDIA NIM key/i });
    expect(link.getAttribute("href")).toBe("https://build.nvidia.com/");
    expect(link.getAttribute("target")).toBe("_blank");
  });
});
