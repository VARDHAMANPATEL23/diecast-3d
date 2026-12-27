import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AiProviderSettingsPanel } from "@/components/AiProviderSettings";
import {
  apiUrl,
  buildAiHeaders,
  clearAiSettings,
  loadAiSettings,
  saveAiSettings,
} from "@/lib/aiSettings";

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
});
