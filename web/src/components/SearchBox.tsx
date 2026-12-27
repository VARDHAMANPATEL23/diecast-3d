"use client";

import { useRef, useState } from "react";
import { apiUrl, buildAiHeaders } from "@/lib/aiSettings";
import type { OcrExtractionResult } from "@/lib/gemini";

interface SearchBoxProps {
  initialQuery?: string;
  onSearch: (query: string) => void;
  loading?: boolean;
}

export function SearchBox({ initialQuery = "", onSearch, loading = false }: SearchBoxProps) {
  const [query, setQuery] = useState(initialQuery);
  const [ocrResult, setOcrResult] = useState<OcrExtractionResult | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = query.trim();
    if (clean.length >= 2) {
      onSearch(clean);
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanning(true);
    setOcrError(null);
    setOcrResult(null);
    try {
      const form = new FormData();
      form.append("image", file);
      const res = await fetch(apiUrl("/api/ocr"), {
        method: "POST",
        headers: buildAiHeaders(),
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setOcrError(data.error || data.detail || "Could not read photo.");
        return;
      }
      setOcrResult(data);
      const best = data.detectedName || data.detectedModelNumber || data.candidateLines?.[0];
      if (best) {
        setQuery(best);
        onSearch(best);
      }
    } catch {
      setOcrError("Network error while scanning photo.");
    } finally {
      setScanning(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div data-ui className="ui-panel flex flex-col gap-3 p-4">
      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="car-search-input" className="sr-only">
          Search diecast name or model number
        </label>
        <input
          id="car-search-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search casting or code (e.g. JJL13-N7C5, Batmobile)"
          className="ui-input flex-1 px-3.5 py-2.5 text-[16px]"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={loading || query.trim().length < 2}
            className="ui-btn px-4 py-2.5 text-[14px] font-medium disabled:opacity-50"
          >
            {loading ? "Searching..." : "Search"}
          </button>
          <label className="ui-btn-ghost flex cursor-pointer items-center px-3.5 py-2.5 text-[14px] font-medium">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png"
              onChange={handlePhotoChange}
              className="sr-only"
            />
            {scanning ? "Reading photo..." : "Scan card"}
          </label>
        </div>
      </form>

      {ocrError ? (
        <p className="text-[14px] text-[#f0a899]" role="alert">
          {ocrError}
        </p>
      ) : null}

      {ocrResult && ocrResult.candidateLines.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-[14px]">
          <span className="text-[var(--muted)]">Detected lines:</span>
          {ocrResult.candidateLines.slice(0, 4).map((line) => (
            <button
              key={line}
              type="button"
              onClick={() => {
                setQuery(line);
                onSearch(line);
              }}
              className="ui-swatch px-2.5 py-1 text-[14px]"
            >
              {line}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
