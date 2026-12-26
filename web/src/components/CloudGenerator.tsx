"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CarManifest } from "@/lib/library";

interface CloudGeneratorProps {
  defaultName?: string;
  defaultModelNumber?: string;
  defaultSlug?: string;
  onGenerated?: (manifest: CarManifest) => void;
}

export function CloudGenerator({
  defaultName = "THE DARK KNIGHT BATMOBILE",
  defaultModelNumber = "JJL13-N7C5",
  defaultSlug = "",
  onGenerated,
}: CloudGeneratorProps) {
  const router = useRouter();
  const [name, setName] = useState(defaultName);
  const [modelNumber, setModelNumber] = useState(defaultModelNumber);
  const [mode, setMode] = useState<"spec" | "photos">("spec");
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setStatus("Sending casting & photos to Gemini API...");
    try {
      const form = new FormData();
      if (name.trim()) form.append("name", name.trim());
      if (modelNumber.trim()) form.append("modelNumber", modelNumber.trim());
      if (defaultSlug.trim()) form.append("slug", defaultSlug.trim());
      for (const f of files) {
        form.append("photos", f);
      }

      const res = await fetch("/api/generate", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gemini 3D generation failed.");
        setStatus(null);
        return;
      }
      setStatus("Compiled glTF 2.0 binary mesh.");
      if (onGenerated) {
        onGenerated(data.manifest);
      } else {
        router.push(`/car/${data.manifest.slug}`);
      }
    } catch {
      setError("Network error calling /api/generate.");
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form data-ui onSubmit={handleSubmit} className="ui-dialog flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[16px] font-medium text-[var(--ink)]">Build 3D model via Gemini</span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setMode("spec")}
            className={`px-2.5 py-1 text-[14px] font-medium ${mode === "spec" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Casting code
          </button>
          <button
            type="button"
            onClick={() => setMode("photos")}
            className={`px-2.5 py-1 text-[14px] font-medium ${mode === "photos" ? "ui-btn" : "ui-btn-ghost"}`}
          >
            Upload photos
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="gen-car-name" className="text-[14px] text-[var(--muted)]">
          Diecast car name
        </label>
        <input
          id="gen-car-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. THE DARK KNIGHT BATMOBILE"
          className="ui-input px-3 py-2 text-[16px]"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="gen-model-no" className="text-[14px] text-[var(--muted)]">
          Product / casting number
        </label>
        <input
          id="gen-model-no"
          type="text"
          value={modelNumber}
          onChange={(e) => setModelNumber(e.target.value)}
          placeholder="e.g. JJL13-N7C5"
          className="ui-input px-3 py-2 text-[16px]"
        />
      </div>

      {mode === "photos" ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="gen-photos" className="text-[14px] text-[var(--muted)]">
            Car angles (JPG or PNG, up to 8 MB each)
          </label>
          <input
            id="gen-photos"
            type="file"
            multiple
            accept="image/jpeg,image/png"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            className="ui-input px-3 py-2 text-[14px]"
          />
          {files.length > 0 ? (
            <span className="text-[14px] text-[var(--muted)]">{files.length} photo(s) attached</span>
          ) : null}
        </div>
      ) : null}

      <button
        type="submit"
        disabled={busy || (!name.trim() && !modelNumber.trim() && files.length === 0)}
        className="ui-btn h-12 w-full text-[16px] font-medium disabled:opacity-50"
      >
        {busy ? "Generating 3D GLB..." : "Generate 3D Model"}
      </button>

      {status ? <p className="text-[14px] text-[var(--accent)]">{status}</p> : null}
      {error ? (
        <p className="text-[14px] text-[#f0a899]" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
