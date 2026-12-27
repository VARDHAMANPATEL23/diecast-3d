const DEFAULT_WIKI_BASE = "https://hotwheels.fandom.com/api.php";
const USER_AGENT = "Diecast3DViewer/1.0 (+https://github.com/local/diecast-3d-viewer)";
const TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MIN_INTERVAL_MS = 1_000;

export type WikiErrorCode = "INVALID_QUERY" | "TIMEOUT" | "UPSTREAM_ERROR" | "NOT_FOUND";

export class WikiError extends Error {
  readonly code: WikiErrorCode;

  constructor(code: WikiErrorCode, message: string) {
    super(message);
    this.name = "WikiError";
    this.code = code;
  }
}

export interface WikiSearchResult {
  pageId: number;
  title: string;
  snippet: string;
  sourceUrl: string;
}

export interface WikiCarDetails {
  title: string;
  name: string;
  series: string | null;
  modelNumber: string | null;
  color: string | null;
  wheelType: string | null;
  year: string | null;
  designer: string | null;
  summary: string;
  thumbnailUrl: string | null;
  sourceUrl: string;
  attribution: string;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const searchCache = new Map<string, CacheEntry<WikiSearchResult[]>>();
const detailCache = new Map<string, CacheEntry<WikiCarDetails>>();
let lastRequestAt = 0;

export function clearWikiCache(): void {
  searchCache.clear();
  detailCache.clear();
  lastRequestAt = 0;
}

function isTestEnvironment(): boolean {
  return process.env["NODE_ENV"] === "test" || process.env["DIECAST_E2E_TEST"] === "1";
}

function getWikiBaseUrl(): string {
  const override = process.env["WIKI_BASE_URL"];
  if (isTestEnvironment() && override) {
    const parsed = new URL(override);
    if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
      return override;
    }
  }
  return DEFAULT_WIKI_BASE;
}

async function rateLimitWait(): Promise<void> {
  if (isTestEnvironment() && !process.env.WIKI_ENFORCE_RATE_LIMIT) {
    return;
  }
  const now = Date.now();
  const elapsed = now - lastRequestAt;
  if (elapsed < MIN_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_INTERVAL_MS - elapsed));
  }
  lastRequestAt = Date.now();
}

async function wikiFetchJson(params: Record<string, string>): Promise<unknown> {
  await rateLimitWait();
  const url = new URL(getWikiBaseUrl());
  url.searchParams.set("format", "json");
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const errName = err && typeof err === "object" && "name" in err ? String(err.name) : "";
    if (errName === "TimeoutError" || errName === "AbortError") {
      throw new WikiError("TIMEOUT", "Hot Wheels Wiki request timed out.");
    }
    throw new WikiError("UPSTREAM_ERROR", `Hot Wheels Wiki network error: ${String(err)}`);
  }

  if (!res.ok) {
    throw new WikiError("UPSTREAM_ERROR", `Hot Wheels Wiki returned HTTP ${res.status}.`);
  }

  try {
    return await res.json();
  } catch {
    throw new WikiError("UPSTREAM_ERROR", "Hot Wheels Wiki returned invalid JSON.");
  }
}

export function stripToPlainText(input: string): string {
  return input
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/\{\{[^{}]*\}\}/g, " ")
    .replace(/'''?/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function pageUrlForTitle(title: string): string {
  return `https://hotwheels.fandom.com/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}

export async function searchCars(rawQuery: string): Promise<WikiSearchResult[]> {
  const q = rawQuery.trim();
  if (q.length < 2 || q.length > 100) {
    throw new WikiError("INVALID_QUERY", "Search query must be between 2 and 100 characters.");
  }

  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const data = (await wikiFetchJson({
    action: "query",
    list: "search",
    srsearch: q,
    srlimit: "10",
  })) as {
    query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
  };

  const results: WikiSearchResult[] = (data.query?.search ?? []).map((item) => ({
    pageId: item.pageid,
    title: stripToPlainText(item.title),
    snippet: stripToPlainText(item.snippet ?? ""),
    sourceUrl: pageUrlForTitle(item.title),
  }));

  searchCache.set(cacheKey, { value: results, expiresAt: Date.now() + CACHE_TTL_MS });
  return results;
}

function parseInfoboxFields(wikitext: string): Record<string, string> {
  const fields: Record<string, string> = {};
  const lines = wikitext.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\|\s*([a-zA-Z0-9_ -]+?)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1].trim().toLowerCase().replace(/\s+/g, "_");
    const val = stripToPlainText(match[2]);
    if (val && !(key in fields)) {
      fields[key] = val;
    }
  }
  return fields;
}

function extractSummary(wikitext: string): string {
  const withoutTemplates = wikitext
    .replace(/\{\{[\s\S]*?\}\}/g, " ")
    .replace(/\{\|[\s\S]*?\|\}/g, " ")
    .replace(/==+\s*[^=]+\s*==+/g, " ");
  const plain = stripToPlainText(withoutTemplates);
  return plain.slice(0, 480);
}

export async function getCar(rawTitle: string): Promise<WikiCarDetails> {
  const title = rawTitle.trim();
  if (title.length < 1 || title.length > 150) {
    throw new WikiError("INVALID_QUERY", "Car title is invalid.");
  }

  const cacheKey = title.toLowerCase();
  const cached = detailCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const parseData = (await wikiFetchJson({
    action: "parse",
    page: title,
    prop: "wikitext|images",
  })) as {
    error?: { code?: string; info?: string };
    parse?: { title?: string; wikitext?: { "*"?: string } };
  };

  if (parseData.error || !parseData.parse) {
    throw new WikiError("NOT_FOUND", parseData.error?.info || `Page '${title}' not found.`);
  }

  const canonicalTitle = stripToPlainText(parseData.parse.title || title);
  const wikitext = parseData.parse.wikitext?.["*"] || "";
  const fields = parseInfoboxFields(wikitext);

  let thumbnailUrl: string | null = null;
  try {
    const thumbData = (await wikiFetchJson({
      action: "query",
      titles: canonicalTitle,
      prop: "pageimages",
      pithumbsize: "600",
    })) as {
      query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
    };
    const pages = thumbData.query?.pages ? Object.values(thumbData.query.pages) : [];
    thumbnailUrl = pages[0]?.thumbnail?.source ?? null;
  } catch {
    thumbnailUrl = null;
  }

  const details: WikiCarDetails = {
    title: canonicalTitle,
    name: fields.name || canonicalTitle,
    series: fields.series || fields.debut_series || null,
    modelNumber: fields.number || fields["toy#"] || fields.toy_num || fields.model || null,
    color: fields.color || fields.body_color || null,
    wheelType: fields.wheel_type || fields.wheels || null,
    year: fields.year || fields.years || fields.debut_year || null,
    designer: fields.designer || null,
    summary: extractSummary(wikitext),
    thumbnailUrl,
    sourceUrl: pageUrlForTitle(canonicalTitle),
    attribution: "Source: Hot Wheels Wiki (Fandom), licensed under CC BY-SA.",
  };

  detailCache.set(cacheKey, { value: details, expiresAt: Date.now() + CACHE_TTL_MS });
  return details;
}

async function fetchBingImageUrls(query: string): Promise<string[]> {
  try {
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(`${query} diecast car`)}&form=HDRSC2`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const body = await res.text();
    const out: string[] = [];
    for (const match of body.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/g)) {
      const clean = match[1].replace(/&amp;/g, "&").trim();
      const low = clean.toLowerCase();
      if (/logo|favicon|sprite|avatar|\.svg|\.gif/.test(low)) continue;
      if (!out.includes(clean)) out.push(clean);
      if (out.length >= 10) break;
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Look up real-world automobile exterior dimensions via Wikipedia and convert to 1:64 diecast mm
 * so the 3D builder can ground proportions on authentic OEM length/width/height/wheelbase.
 */
export async function lookupVehicleDimensionsHint(query: string): Promise<string | null> {
  const clean = query
    .replace(/\b(hot\s*wheels|drift\s*car|supertruck|edition|anniversary|diecast|1:64)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length < 3 || isTestEnvironment()) return null;
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(clean)}&srlimit=2&format=json`;
    const sRes = await fetch(searchUrl, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5_000),
    });
    if (!sRes.ok) return null;
    const sData = (await sRes.json()) as { query?: { search?: Array<{ title?: string }> } };
    const title = sData.query?.search?.[0]?.title;
    if (!title) return null;

    const revUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(title)}&format=json`;
    const rRes = await fetch(revUrl, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(5_000),
    });
    if (!rRes.ok) return null;
    const rData = (await rRes.json()) as {
      query?: { pages?: Record<string, { revisions?: Array<{ slots?: { main?: { "*"?: string } } }> }> };
    };
    const rawText = Object.values(rData.query?.pages ?? {})[0]?.revisions?.[0]?.slots?.main?.["*"] || "";
    if (!rawText) return null;

    const extractMm = (field: string): number | null => {
      const m = rawText.match(new RegExp(`\\|\\s*${field}\\s*=\\s*([^\\n]+)`, "i"));
      if (!m) return null;
      const val = m[1];
      const mmMatch = val.match(/(\d{3,4}(?:,\d{3})?)\s*mm/i);
      if (mmMatch) return parseInt(mmMatch[1].replace(/,/g, ""), 10);
      const inMatch = val.match(/(\d{2,3}(?:\.\d+)?)\s*in/i);
      if (inMatch) return Math.round(parseFloat(inMatch[1]) * 25.4);
      const cvtIn = val.match(/convert\|(\d+(?:\.\d+)?)\|in/i);
      if (cvtIn) return Math.round(parseFloat(cvtIn[1]) * 25.4);
      const cvtMm = val.match(/convert\|(\d+(?:\.\d+)?)\|mm/i);
      if (cvtMm) return Math.round(parseFloat(cvtMm[1]));
      return null;
    };

    const lenMm = extractMm("length");
    const widMm = extractMm("width");
    const hgtMm = extractMm("height");
    const wbMm = extractMm("wheelbase");
    if (!lenMm && !widMm && !hgtMm) return null;

    const to164 = (v: number | null) => (v ? `${(v / 64).toFixed(1)}mm (real ${v}mm)` : "n/a");
    return `Real vehicle '${title}' 1:64 scale targets: length=${to164(lenMm)}, width=${to164(widMm)}, height=${to164(hgtMm)}, wheelbase=${to164(wbMm)}. Add widebody/splitter margin only where visible in photos.`;
  } catch {
    return null;
  }
}

export async function fetchWikiReferencePhotos(
  query: string,
  maxImages = 4,
): Promise<Array<{ bytes: Uint8Array; mimeType: "image/jpeg" | "image/png" }>> {
  const clean = query.trim();
  if (clean.length < 2 || isTestEnvironment()) return [];
  try {
    const urls = await fetchBingImageUrls(clean);
    const stripped = clean
      .replace(/\b(hot\s*wheels|premium|pop\s*culture|80th|anniversary|edition|diecast|1:64)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    let hits = await searchCars(clean).catch(() => []);
    if (hits.length === 0 && stripped.length >= 3) {
      hits = await searchCars(stripped).catch(() => []);
    }
    if (hits.length > 0) {
      const title = hits[0].title;
      const pageData = (await wikiFetchJson({
        action: "query",
        titles: title,
        prop: "pageimages|images",
        pithumbsize: "900",
        imlimit: "12",
      })) as {
        query?: {
          pages?: Record<
            string,
            { thumbnail?: { source?: string }; images?: Array<{ title?: string }> }
          >;
        };
      };

      const page = Object.values(pageData.query?.pages ?? {})[0];
      if (page) {
        if (page.thumbnail?.source?.startsWith("http") && !urls.includes(page.thumbnail.source)) {
          urls.push(page.thumbnail.source);
        }
        const fileTitles = (page.images ?? [])
          .map((i) => i.title)
          .filter(
            (t): t is string =>
              Boolean(t) &&
              /\.(jpe?g|png)$/i.test(t!) &&
              !/logo|icon/i.test(t!),
          )
          .slice(0, 6);

        if (fileTitles.length > 0) {
          const infoData = (await wikiFetchJson({
            action: "query",
            titles: fileTitles.join("|"),
            prop: "imageinfo",
            iiprop: "url",
          })) as {
            query?: { pages?: Record<string, { imageinfo?: Array<{ url?: string }> }> };
          };
          for (const p of Object.values(infoData.query?.pages ?? {})) {
            const u = p.imageinfo?.[0]?.url;
            if (u && u.startsWith("http") && !urls.includes(u)) urls.push(u);
          }
        }
      }
    }

    const out: Array<{ bytes: Uint8Array; mimeType: "image/jpeg" | "image/png" }> = [];
    for (const url of urls) {
      if (out.length >= maxImages) break;
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }).catch(() => null);
      if (!res || !res.ok) continue;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length < 4096) continue;
      if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        out.push({ bytes: buf, mimeType: "image/jpeg" });
      } else if (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47
      ) {
        out.push({ bytes: buf, mimeType: "image/png" });
      }
    }
    return out;
  } catch {
    return [];
  }
}
