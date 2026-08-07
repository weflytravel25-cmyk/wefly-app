import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { api } from "@/src/api/client";
import { useI18n, Lang } from "@/src/i18n";
import { storage } from "@/src/utils/storage";

/**
 * Global auto-translation for user-generated content (trip titles, destinations,
 * descriptions, day highlights, …).
 *
 * - Keeps an in-memory map: `sha1(text) + lang -> translated`.
 * - Warm-persists that cache to AsyncStorage under `wefly_translate_cache_v1`
 *   so refreshes and app relaunches stay instant.
 * - Batches multiple `translate(text)` calls made within the same tick into a
 *   single network round-trip to `/api/i18n/translate`.
 * - Returns the ORIGINAL text synchronously while the translation is in flight
 *   so screens never flash empty.
 *
 * Typical usage:
 *
 *   const items = { title: trip.title, dest: trip.destination };
 *   const tr = useAutoTranslate(items);
 *   <Text>{tr.title}</Text>
 */

type CacheMap = Record<string, string>; // ck -> translated
type LangCache = Partial<Record<Lang, CacheMap>>;

const STORAGE_KEY = "wefly_translate_cache_v1";
const BATCH_DELAY_MS = 60; // Coalesce all translate() calls fired inside one tick

// ---------- Small SHA-1 (matches backend hashlib.sha1) ----------
// Included inline to avoid a native dep — content strings are short so perf is fine.
function sha1Hex(str: string): string {
  function rotl(n: number, s: number) { return (n << s) | (n >>> (32 - s)); }
  const utf8 = unescape(encodeURIComponent(str));
  const bytes = new Array(utf8.length);
  for (let i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i);
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const bitLen = utf8.length * 8;
  for (let i = 7; i >= 0; i--) bytes.push((bitLen >>> (i * 8)) & 0xff);
  const w = new Array(80);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  for (let block = 0; block < bytes.length; block += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = (bytes[block + i * 4] << 24) |
             (bytes[block + i * 4 + 1] << 16) |
             (bytes[block + i * 4 + 2] << 8) |
             (bytes[block + i * 4 + 3]);
    }
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i-3] ^ w[i-8] ^ w[i-14] ^ w[i-16], 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      let f, k;
      if (i < 20)       { f = (b & c) | (~b & d);           k = 0x5a827999; }
      else if (i < 40)  { f = b ^ c ^ d;                    k = 0x6ed9eba1; }
      else if (i < 60)  { f = (b & c) | (b & d) | (c & d);  k = 0x8f1bbcdc; }
      else              { f = b ^ c ^ d;                    k = 0xca62c1d6; }
      const t = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = t;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const toHex = (n: number) => ("00000000" + (n >>> 0).toString(16)).slice(-8);
  return toHex(h0) + toHex(h1) + toHex(h2) + toHex(h3) + toHex(h4);
}

function normalize(t: string): string {
  return (t || "").trim();
}

function isProbablyCodeOrEmpty(t: string): boolean {
  const s = normalize(t);
  if (!s) return true;
  // Pure numeric / very short (1–2 chars) / airport codes → no translation needed
  if (/^[\d\s.,:;/-]+$/.test(s)) return true;
  if (s.length <= 2) return true;
  if (/^[A-Z]{3}$/.test(s)) return true; // IATA
  return false;
}

type TranslateCtx = {
  /** Returns the translated version of `text` if we already have it cached in the
   *  active language; otherwise queues a background fetch AND returns the original. */
  translate: (text: string) => string;
  /** Reactive translated version — component re-renders once the fetch resolves. */
  useTranslated: (text: string) => string;
  /** Batch flavor — call with `{a: '...', b: '...'}` and get `{a: '...', b: '...'}`. */
  useTranslatedMap: (items: Record<string, string | null | undefined>) => Record<string, string>;
  /** Current active language (mirrors i18n.lang). */
  lang: Lang;
};

const Ctx = createContext<TranslateCtx | undefined>(undefined);

export function TranslateProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  const [tick, setTick] = useState(0); // bump when new translations arrive → re-render subscribers

  // In-memory cache indexed by target lang. Lives in a ref so updates don't
  // cause the whole tree to re-render — we call `setTick` explicitly instead.
  const cacheRef = useRef<LangCache>({});

  // Warm cache from AsyncStorage once
  useEffect(() => {
    (async () => {
      try {
        const raw = await storage.getItem<string>(STORAGE_KEY, "");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") cacheRef.current = parsed;
        }
      } catch {}
      setTick((n) => n + 1);
    })();
  }, []);

  const persist = useCallback(async () => {
    try {
      await storage.setItem(STORAGE_KEY, JSON.stringify(cacheRef.current));
    } catch {}
  }, []);

  // Pending queue for the next flush
  const pendingRef = useRef<Set<string>>(new Set()); // set of normalized source texts
  const pendingLangRef = useRef<Lang>(lang);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflightRef = useRef<Set<string>>(new Set()); // ck currently being fetched

  useEffect(() => {
    pendingLangRef.current = lang;
  }, [lang]);

  const flush = useCallback(async () => {
    const target = pendingLangRef.current;
    const texts = Array.from(pendingRef.current);
    pendingRef.current.clear();
    flushTimerRef.current = null;

    if (!texts.length) return;

    // Filter out anything already cached / inflight (double-check)
    const langCache = cacheRef.current[target] || {};
    const toFetch: string[] = [];
    for (const t of texts) {
      const ck = `${sha1Hex(t)}:${target}`;
      if (langCache[ck] || inflightRef.current.has(ck)) continue;
      inflightRef.current.add(ck);
      toFetch.push(t);
    }
    if (!toFetch.length) return;

    // Chunk into parallel batches of ~6 strings each so a single slow LLM call
    // doesn't hold the whole page hostage. Each batch resolves independently
    // and bumps the tick so partial results show up as they arrive.
    const CHUNK = 6;
    const chunks: string[][] = [];
    for (let i = 0; i < toFetch.length; i += CHUNK) chunks.push(toFetch.slice(i, i + CHUNK));

    await Promise.all(
      chunks.map(async (chunk) => {
        try {
          const items = chunk.map((t, i) => ({ key: `k${i}`, text: t }));
          const resp = await api.translate(items, target);
          const nextLangCache = { ...(cacheRef.current[target] || {}) };
          items.forEach((it) => {
            const translated = resp.translations?.[it.key];
            if (translated) {
              const ck = `${sha1Hex(it.text)}:${target}`;
              nextLangCache[ck] = translated;
              inflightRef.current.delete(ck);
            }
          });
          cacheRef.current = { ...cacheRef.current, [target]: nextLangCache };
          setTick((n) => n + 1);
        } catch {
          chunk.forEach((t) => inflightRef.current.delete(`${sha1Hex(t)}:${target}`));
        }
      })
    );

    // Persist once at the end
    persist();
  }, [persist]);

  const enqueue = useCallback((text: string) => {
    pendingRef.current.add(text);
    if (flushTimerRef.current == null) {
      flushTimerRef.current = setTimeout(flush, BATCH_DELAY_MS);
    }
  }, [flush]);

  const translate = useCallback((rawText: string): string => {
    const text = normalize(rawText);
    if (!text || isProbablyCodeOrEmpty(text)) return text;
    const ck = `${sha1Hex(text)}:${lang}`;
    const cached = cacheRef.current[lang]?.[ck];
    if (cached) return cached;
    enqueue(text);
    return text; // return original while we fetch
  }, [lang, enqueue]);

  // Reactive variants — components using these re-render on `tick` bumps
  const useTranslated = useCallback(
    (text: string): string => {
      // tick is captured in the enclosing render; hooks called elsewhere already re-run
      return translate(text);
    },
    [translate]
  );

  const useTranslatedMap = useCallback(
    (items: Record<string, string | null | undefined>): Record<string, string> => {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(items)) {
        out[k] = translate(v || "");
      }
      return out;
    },
    [translate]
  );

  // Re-render subscribers on tick bump — we hide it inside the ctx value so consumers
  // that call `translate()` (or the *Translated variants) automatically get updates.
  const value = useMemo<TranslateCtx & { _tick: number }>(
    () => ({ translate, useTranslated, useTranslatedMap, lang, _tick: tick }),
    [translate, useTranslated, useTranslatedMap, lang, tick]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAutoTranslate() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAutoTranslate must be inside TranslateProvider");
  return ctx;
}

/**
 * Ergonomic hook when you only need to translate ONE string:
 *   const title = useTr(trip.title);
 */
export function useTr(text: string | null | undefined): string {
  const { translate } = useAutoTranslate();
  return translate(text || "");
}

/**
 * Ergonomic hook for many strings at once:
 *   const { title, destination } = useTrMap({ title: t.title, destination: t.destination });
 */
export function useTrMap<T extends Record<string, string | null | undefined>>(
  items: T
): Record<keyof T, string> {
  const { translate } = useAutoTranslate();
  const out = {} as Record<keyof T, string>;
  for (const k of Object.keys(items) as (keyof T)[]) {
    out[k] = translate((items[k] as string) || "");
  }
  return out;
}
