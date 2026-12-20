/**
 * Zero-dependency host wrapper for the Rust/WASM engine (crates/hoverbar-core).
 * - Loaded ONCE in the Background Service Worker (zero WASM memory in tabs).
 * - Uses WebAssembly.instantiateStreaming + 4KB disjoint scratch buffer (zero allocs for small calls).
 * - Uses JS ICU toLowerCase() + UTF-8 safe byte truncation before WASM encoding.
 * - Guards all WASM pointers/bounds and recovers cleanly with re-index flag on RuntimeError.
 */

export interface IndexableBookmark {
  id: string;
  title: string;
  url: string;
  folderPath: string;
}

export interface WasmSearchHit {
  id: string;
  score: number;
}

interface HoverBarWasmExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  dealloc(ptr: number, len: number): void;
  scratch_ptr(): number;
  scratch_cap(): number;
  result_ptr(): number;
  result_len(): number;
  index_bookmarks(ptr: number, len: number): number;
  search_bookmarks(ptr: number, len: number, limit: number): number;
  normalize_url(ptr: number, len: number): number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function sanitizeTsv(s: string): string {
  return s.replace(/[\t\r\n]+/g, " ");
}

function truncateUtf8Bytes(input: string, maxBytes: number): string {
  const encoded = encoder.encode(input);
  if (encoded.length <= maxBytes) return input;
  let end = maxBytes;
  while (end > 0 && (encoded[end] ?? 0) >= 0x80 && (encoded[end] ?? 0) < 0xc0) {
    end--;
  }
  return decoder.decode(encoded.subarray(0, end));
}

/**
 * Pure FNV-1a 32-bit hash in JS (zero WASM FFI crossings during indexing).
 */
export function computeHostnameHue(hostname: string): number {
  let hash = 0x811c9dc5;
  const lower = hostname.toLowerCase();
  for (let i = 0; i < lower.length; i++) {
    hash ^= lower.charCodeAt(i) & 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 360;
}

export class HoverBarWasmEngine {
  private exports: HoverBarWasmExports | null = null;
  private scratchPtr = 0;
  private scratchCap = 0;
  private needsFallbackReindex = false;
  private fallbackEntries: Array<
    IndexableBookmark & { titleL: string; urlL: string; folderL: string }
  > = [];

  isWasmActive(): boolean {
    return this.exports !== null;
  }

  consumeNeedsFallbackReindex(): boolean {
    const val = this.needsFallbackReindex;
    this.needsFallbackReindex = false;
    return val;
  }

  private bindExports(instance: WebAssembly.Instance): boolean {
    const exp = instance.exports as Partial<HoverBarWasmExports>;
    if (
      !exp.memory ||
      typeof exp.alloc !== "function" ||
      typeof exp.dealloc !== "function" ||
      typeof exp.scratch_ptr !== "function" ||
      typeof exp.scratch_cap !== "function" ||
      typeof exp.result_ptr !== "function" ||
      typeof exp.index_bookmarks !== "function" ||
      typeof exp.search_bookmarks !== "function" ||
      typeof exp.normalize_url !== "function"
    ) {
      this.exports = null;
      return false;
    }
    this.exports = exp as HoverBarWasmExports;
    this.scratchPtr = this.exports.scratch_ptr() >>> 0;
    this.scratchCap = this.exports.scratch_cap() >>> 0;
    return true;
  }

  async initFromBytes(wasmBytes: BufferSource): Promise<boolean> {
    try {
      const instantiated = await WebAssembly.instantiate(wasmBytes, {});
      const instance = "instance" in instantiated ? instantiated.instance : instantiated;
      return this.bindExports(instance);
    } catch {
      this.exports = null;
      return false;
    }
  }

  async initFromUrl(wasmUrl: string): Promise<boolean> {
    try {
      const res = await fetch(wasmUrl);
      if (!res.ok) return false;
      if (typeof WebAssembly.instantiateStreaming === "function") {
        try {
          const { instance } = await WebAssembly.instantiateStreaming(res.clone(), {});
          return this.bindExports(instance);
        } catch {
          // Fall back to arrayBuffer if MIME type isn't application/wasm
        }
      }
      const bytes = await res.arrayBuffer();
      return this.initFromBytes(bytes);
    } catch {
      this.exports = null;
      return false;
    }
  }

  indexBookmarks(entries: IndexableBookmark[]): number {
    this.needsFallbackReindex = false;
    const exp = this.exports;
    if (exp) {
      const lines = new Array<string>(entries.length);
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e) continue;
        lines[i] =
          `${sanitizeTsv(e.id)}\t${sanitizeTsv(e.title.toLowerCase())}\t${sanitizeTsv(e.url.toLowerCase())}\t${sanitizeTsv(e.folderPath.toLowerCase())}`;
      }
      const tsv = lines.join("\n");
      const count = this.safeWasmCall(exp, () =>
        this.withUtf8(exp, tsv, (ptr, len) => exp.index_bookmarks(ptr, len) >>> 0),
      );
      if (count !== null) {
        this.fallbackEntries = [];
        return count;
      }
    }

    this.fallbackEntries = entries.map((e) => ({
      ...e,
      titleL: e.title.toLowerCase(),
      urlL: e.url.toLowerCase(),
      folderL: e.folderPath.toLowerCase(),
    }));
    return this.fallbackEntries.length;
  }

  searchBookmarks(query: string, limit = 25): WasmSearchHit[] {
    const trimmed = truncateUtf8Bytes(query.trim().toLowerCase(), 1024);
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    if (!trimmed) return [];

    const exp = this.exports;
    if (exp) {
      const raw = this.safeWasmCall(exp, () => {
        const outLen =
          this.withUtf8(exp, trimmed, (ptr, len) => exp.search_bookmarks(ptr, len, safeLimit)) >>>
          0;
        return outLen > 0 ? this.readResult(exp, outLen) : "";
      });
      if (raw !== null) {
        if (!raw) return [];
        const hits: WasmSearchHit[] = [];
        for (const line of raw.split("\n")) {
          if (!line) continue;
          const tabIdx = line.indexOf("\t");
          if (tabIdx <= 0) continue;
          const id = line.slice(0, tabIdx);
          const score = Number.parseInt(line.slice(tabIdx + 1), 10);
          if (id && Number.isFinite(score)) {
            hits.push({ id, score });
          }
        }
        return hits;
      }
    }

    // Pure TS fallback
    const tokens = trimmed.split(/\s+/).filter(Boolean).slice(0, 16);
    const hits: WasmSearchHit[] = [];
    for (const e of this.fallbackEntries) {
      let score = 0;
      let ok = true;
      for (const t of tokens) {
        if (e.titleL.startsWith(t)) score += 285;
        else if (e.titleL.includes(t)) score += 210;
        else if (e.urlL.includes(t)) score += 120;
        else if (e.folderL.includes(t)) score += 100;
        else {
          ok = false;
          break;
        }
      }
      if (ok && score > 0) hits.push({ id: e.id, score });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, safeLimit);
  }

  hostnameHue(hostname: string): number {
    return computeHostnameHue(hostname);
  }

  normalizeUrl(url: string): string {
    const exp = this.exports;
    if (exp) {
      const res = this.safeWasmCall(exp, () => {
        const outLen = this.withUtf8(exp, url, (ptr, len) => exp.normalize_url(ptr, len)) >>> 0;
        return outLen > 0 ? this.readResult(exp, outLen) : "";
      });
      if (res !== null) return res;
    }
    try {
      const u = new URL(url.trim());
      u.hash = "";
      let path = u.pathname;
      if (path.length > 1 && path.endsWith("/")) path = path.replace(/\/+$/, "");
      else if (path === "/" && !u.search) path = "";
      return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
    } catch {
      return url.trim().toLowerCase();
    }
  }

  private safeWasmCall<T>(exp: HoverBarWasmExports, fn: () => T): T | null {
    try {
      if (this.exports !== exp) return null;
      return fn();
    } catch (err) {
      if (err instanceof WebAssembly.RuntimeError) {
        this.exports = null;
        this.needsFallbackReindex = true;
      }
      return null;
    }
  }

  private withUtf8<T>(
    exp: HoverBarWasmExports,
    text: string,
    fn: (ptr: number, len: number) => T,
  ): T {
    if (text.length === 0) {
      return fn(0, 0);
    }

    if (
      text.length * 3 <= this.scratchCap &&
      this.scratchPtr !== 0 &&
      this.scratchPtr + this.scratchCap <= exp.memory.buffer.byteLength
    ) {
      const view = new Uint8Array(exp.memory.buffer, this.scratchPtr, this.scratchCap);
      const { written } = encoder.encodeInto(text, view);
      return fn(this.scratchPtr, written);
    }

    const bytes = encoder.encode(text);
    const len = bytes.length;
    const ptr = exp.alloc(len) >>> 0;
    if (ptr === 0 || ptr + len > exp.memory.buffer.byteLength) {
      throw new Error("WASM allocation failed or out of bounds");
    }
    try {
      new Uint8Array(exp.memory.buffer, ptr, len).set(bytes);
      return fn(ptr, len);
    } finally {
      exp.dealloc(ptr, len);
    }
  }

  private readResult(exp: HoverBarWasmExports, len: number): string {
    const ptr = exp.result_ptr() >>> 0;
    if (len === 0 || ptr + len > exp.memory.buffer.byteLength) return "";
    const view = new Uint8Array(exp.memory.buffer, ptr, len);
    return decoder.decode(view);
  }
}
