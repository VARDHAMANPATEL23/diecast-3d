"use client";

import { useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    <Card data-ui className="border-border bg-card">
      <CardContent className="flex flex-col gap-3">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
          <Label htmlFor="car-search-input" className="sr-only">
            Search diecast name or model number
          </Label>
          <Input
            id="car-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search casting or code (e.g. JJL13-N7C5, Batmobile)"
            className="h-10 flex-1 text-base"
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={loading || query.trim().length < 2}
              className="h-10 px-4"
            >
              {loading ? "Searching..." : "Search"}
            </Button>
            <Button type="button" variant="secondary" size="lg" asChild className="h-10 cursor-pointer px-4">
              <label>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
                {scanning ? "Reading photo..." : "Scan card"}
              </label>
            </Button>
          </div>
        </form>

        {ocrError ? (
          <Alert variant="destructive">
            <AlertDescription>{ocrError}</AlertDescription>
          </Alert>
        ) : null}

        {ocrResult && ocrResult.candidateLines.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">Detected lines:</span>
            {ocrResult.candidateLines.slice(0, 4).map((line) => (
              <Button
                key={line}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery(line);
                  onSearch(line);
                }}
              >
                {line}
              </Button>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
