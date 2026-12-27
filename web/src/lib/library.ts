import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getLibraryDir } from "@/lib/env";

export const SLUG_PATTERN = /^[a-z0-9-]{1,64}$/;

export interface ManifestPart {
  name: string;
  recolorable: boolean;
}

export interface CarManifest {
  schemaVersion: 1;
  slug: string;
  name: string;
  casting: string;
  modelNumber: string;
  dimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
  parts: ManifestPart[];
  glbPath: string;
  sourcePhotoCount: number;
  createdAt: string;
  generator?: string;
}

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

export function slugify(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return clean || "diecast-car";
}

export function parseManifest(raw: unknown): CarManifest {
  if (!raw || typeof raw !== "object") {
    throw new Error("Manifest must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    throw new Error(`Unsupported manifest schemaVersion: ${String(obj.schemaVersion)}`);
  }
  if (typeof obj.slug !== "string" || !isValidSlug(obj.slug)) {
    throw new Error(`Invalid manifest slug: ${String(obj.slug)}`);
  }
  if (typeof obj.name !== "string" || !obj.name.trim()) {
    throw new Error("Manifest missing car name.");
  }
  const dims = obj.dimensionsMm as Record<string, unknown> | undefined;
  if (
    !dims ||
    typeof dims.length !== "number" ||
    typeof dims.width !== "number" ||
    typeof dims.height !== "number"
  ) {
    throw new Error("Manifest missing dimensionsMm.");
  }
  if (!Array.isArray(obj.parts) || obj.parts.length === 0) {
    throw new Error("Manifest must contain at least one part.");
  }
  const parts: ManifestPart[] = obj.parts.map((p) => {
    const part = p as Record<string, unknown>;
    if (typeof part?.name !== "string" || typeof part?.recolorable !== "boolean") {
      throw new Error("Invalid manifest part entry.");
    }
    return { name: part.name, recolorable: part.recolorable };
  });

  return {
    schemaVersion: 1,
    slug: obj.slug,
    name: obj.name,
    casting: typeof obj.casting === "string" ? obj.casting : obj.name,
    modelNumber: typeof obj.modelNumber === "string" ? obj.modelNumber : "",
    dimensionsMm: {
      length: dims.length,
      width: dims.width,
      height: dims.height,
    },
    parts,
    glbPath: typeof obj.glbPath === "string" ? obj.glbPath : "model.glb",
    sourcePhotoCount: typeof obj.sourcePhotoCount === "number" ? obj.sourcePhotoCount : 0,
    createdAt: typeof obj.createdAt === "string" ? obj.createdAt : new Date().toISOString(),
    generator: typeof obj.generator === "string" ? obj.generator : "gemini-api",
  };
}

export function listLibraryModels(libraryDir = getLibraryDir()): CarManifest[] {
  if (!fs.existsSync(libraryDir)) return [];
  const entries = fs.readdirSync(libraryDir, { withFileTypes: true });
  const manifests: CarManifest[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || !isValidSlug(entry.name)) continue;
    const manifestPath = path.join(libraryDir, entry.name, "manifest.json");
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const parsed = parseManifest(JSON.parse(fs.readFileSync(manifestPath, "utf-8")));
      manifests.push(parsed);
    } catch {
      // Ignore malformed directory entries
    }
  }
  return manifests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function readLibraryManifest(slug: string, libraryDir = getLibraryDir()): CarManifest | null {
  if (!isValidSlug(slug)) {
    throw new Error("INVALID_SLUG");
  }
  const manifestPath = path.join(libraryDir, slug, "manifest.json");
  if (!fs.existsSync(manifestPath)) return null;
  return parseManifest(JSON.parse(fs.readFileSync(manifestPath, "utf-8")));
}

export function readLibraryGlb(slug: string, libraryDir = getLibraryDir()): Buffer | null {
  if (!isValidSlug(slug)) {
    throw new Error("INVALID_SLUG");
  }
  const manifest = readLibraryManifest(slug, libraryDir);
  if (!manifest) return null;
  const glbPath = path.resolve(libraryDir, slug, manifest.glbPath);
  const expectedBase = path.resolve(libraryDir, slug) + path.sep;
  if (!glbPath.startsWith(expectedBase) || !fs.existsSync(glbPath)) {
    return null;
  }
  return fs.readFileSync(glbPath);
}

export function writeLibraryModelAtomic(
  slug: string,
  manifest: CarManifest,
  glbBytes: Uint8Array,
  libraryDir = getLibraryDir(),
  builderCode?: string,
): void {
  if (!isValidSlug(slug)) {
    throw new Error("INVALID_SLUG");
  }
  parseManifest(manifest);
  fs.mkdirSync(libraryDir, { recursive: true });
  const tmpDir = path.join(libraryDir, `.tmp-${slug}-${crypto.randomUUID().slice(0, 8)}`);
  const targetDir = path.join(libraryDir, slug);
  try {
    fs.mkdirSync(tmpDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, manifest.glbPath), glbBytes);
    fs.writeFileSync(path.join(tmpDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf-8");
    if (builderCode && builderCode.trim()) {
      fs.writeFileSync(path.join(tmpDir, "builder.js"), builderCode.trim() + "\n", "utf-8");
    }
    if (fs.existsSync(targetDir)) {
      fs.rmSync(targetDir, { recursive: true, force: true });
    }
    fs.renameSync(tmpDir, targetDir);
  } finally {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}
