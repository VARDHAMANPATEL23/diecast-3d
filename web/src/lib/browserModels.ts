"use client";

import type { CarManifest } from "@/lib/library";

interface StoredBrowserCar {
  manifest: CarManifest;
  glbBase64: string;
  builderCode?: string;
}

const INDEX_KEY = "diecast_browser_models_index_v1";
const DB_NAME = "diecast_browser_models_db";
const STORE_NAME = "cars";
const CHANGE_EVENT = "diecast-browser-models-changed";

export function subscribeBrowserModels(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

export function getBrowserModelsSnapshot(): string {
  if (typeof window === "undefined") return "{}";
  try {
    return window.localStorage.getItem(INDEX_KEY) || "{}";
  } catch {
    return "{}";
  }
}

export function getBrowserModelsServerSnapshot(): string {
  return "{}";
}

export function parseBrowserModelsIndex(raw: string): CarManifest[] {
  try {
    const parsed = JSON.parse(raw) as Record<string, CarManifest>;
    if (!parsed || typeof parsed !== "object") return [];
    return Object.values(parsed).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  } catch {
    return [];
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "slug" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readManifestIndex(): Record<string, CarManifest> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CarManifest>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeManifestIndex(index: Record<string, CarManifest>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(index));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Ignore storage quota issues
  }
}

export async function saveBrowserModel(
  manifest: CarManifest,
  glbBytes: Uint8Array,
  builderCode?: string,
): Promise<void> {
  const index = readManifestIndex();
  index[manifest.slug] = manifest;
  writeManifestIndex(index);

  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put({
          slug: manifest.slug,
          manifest,
          glbBytes: glbBytes.slice(),
          builderCode,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    return;
  }

  // Fallback for environments without IndexedDB (e.g. unit test DOM shims)
  try {
    const fallback: StoredBrowserCar = {
      manifest,
      glbBase64: toBase64(glbBytes),
      builderCode,
    };
    window.localStorage.setItem(`diecast_browser_glb_${manifest.slug}`, JSON.stringify(fallback));
  } catch {
    // Ignore quota failure
  }
}

export function listBrowserModels(): CarManifest[] {
  const values = Object.values(readManifestIndex());
  return values.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function getBrowserModelManifest(slug: string): CarManifest | null {
  return readManifestIndex()[slug] ?? null;
}

export async function getBrowserModelBytes(slug: string): Promise<Uint8Array | null> {
  const db = await openDb();
  if (db) {
    const record = await new Promise<{ glbBytes?: Uint8Array } | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(slug);
        req.onsuccess = () => resolve((req.result as { glbBytes?: Uint8Array }) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (record?.glbBytes instanceof Uint8Array) {
      return record.glbBytes;
    }
  }

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(`diecast_browser_glb_${slug}`);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredBrowserCar;
        if (parsed.glbBase64) return fromBase64(parsed.glbBase64);
      }
    } catch {
      return null;
    }
  }
  return null;
}

export async function getBrowserModelBlobUrl(slug: string): Promise<string | null> {
  const bytes = await getBrowserModelBytes(slug);
  if (!bytes || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
    return null;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return URL.createObjectURL(new Blob([copy.buffer], { type: "model/gltf-binary" }));
}
