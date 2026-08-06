import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import { storage } from "@/src/utils/storage";

/**
 * Currency preference (persisted in AsyncStorage). All prices in the app are
 * authoritatively stored in EUR on the backend; we convert on the client side
 * using static mid-2026 exchange rates. Real production apps should refresh
 * these rates daily from an FX API — for now the rates are hardcoded.
 */
export type CurrencyCode =
  | "EUR" | "USD" | "GBP" | "CHF"
  | "JPY" | "CAD" | "AUD" | "SEK";

export type CurrencyInfo = {
  code: CurrencyCode;
  label: string;
  symbol: string;
  flag: string;
  /** How many `code` units equal 1 EUR (multiply amountEur to convert). */
  rateFromEur: number;
  /** Number of fractional digits typical for this currency. */
  fractionDigits: number;
};

export const CURRENCIES: CurrencyInfo[] = [
  { code: "EUR", label: "Euro", symbol: "€", flag: "🇪🇺", rateFromEur: 1.0, fractionDigits: 0 },
  { code: "USD", label: "US Dollar", symbol: "$", flag: "🇺🇸", rateFromEur: 1.08, fractionDigits: 0 },
  { code: "GBP", label: "British Pound", symbol: "£", flag: "🇬🇧", rateFromEur: 0.85, fractionDigits: 0 },
  { code: "CHF", label: "Swiss Franc", symbol: "CHF", flag: "🇨🇭", rateFromEur: 0.95, fractionDigits: 0 },
  { code: "JPY", label: "Japanese Yen", symbol: "¥", flag: "🇯🇵", rateFromEur: 168, fractionDigits: 0 },
  { code: "CAD", label: "Canadian Dollar", symbol: "CA$", flag: "🇨🇦", rateFromEur: 1.48, fractionDigits: 0 },
  { code: "AUD", label: "Australian Dollar", symbol: "A$", flag: "🇦🇺", rateFromEur: 1.65, fractionDigits: 0 },
  { code: "SEK", label: "Swedish Krona", symbol: "kr", flag: "🇸🇪", rateFromEur: 11.5, fractionDigits: 0 },
];

export const CURRENCY_KEY = "wefly_currency";

type CurrencyCtx = {
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  info: CurrencyInfo;
  /** Convert an EUR amount and format it with currency symbol. */
  formatPrice: (amountEur: number, opts?: { compact?: boolean }) => string;
  /** Convert an EUR amount and return raw (rounded) number in target currency. */
  convert: (amountEur: number) => number;
};

const Ctx = createContext<CurrencyCtx | undefined>(undefined);

function isCurrencyCode(x: string | null | undefined): x is CurrencyCode {
  return !!x && CURRENCIES.some((c) => c.code === x);
}

function formatSymbol(info: CurrencyInfo, amount: number): string {
  const rounded = Number(amount.toFixed(info.fractionDigits));
  const intl = new Intl.NumberFormat("en", {
    minimumFractionDigits: info.fractionDigits,
    maximumFractionDigits: info.fractionDigits,
  });
  const num = intl.format(rounded);
  // €/$/£/¥ go BEFORE the number; multi-letter codes go AFTER with a space.
  if (info.symbol.length <= 2 && !/[a-zA-Z]/.test(info.symbol[0])) {
    return `${info.symbol}${num}`;
  }
  return `${num} ${info.symbol}`;
}

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [currency, setCurrencyState] = useState<CurrencyCode>("EUR");

  useEffect(() => {
    (async () => {
      const stored = await storage.getItem<string>(CURRENCY_KEY, "");
      if (isCurrencyCode(stored)) setCurrencyState(stored);
    })();
  }, []);

  const setCurrency = useCallback((c: CurrencyCode) => {
    setCurrencyState(c);
    storage.setItem(CURRENCY_KEY, c);
  }, []);

  const info = useMemo<CurrencyInfo>(
    () => CURRENCIES.find((c) => c.code === currency) || CURRENCIES[0],
    [currency],
  );

  const convert = useCallback(
    (amountEur: number) => {
      const n = Number.isFinite(amountEur) ? amountEur : 0;
      return Math.round(n * info.rateFromEur);
    },
    [info.rateFromEur],
  );

  const formatPrice = useCallback(
    (amountEur: number) => {
      const converted = convert(amountEur);
      return formatSymbol(info, converted);
    },
    [convert, info],
  );

  const value = useMemo<CurrencyCtx>(
    () => ({ currency, setCurrency, info, formatPrice, convert }),
    [currency, setCurrency, info, formatPrice, convert],
  );

  // Do not gate rendering behind currency load — default EUR is safe.
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCurrency(): CurrencyCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCurrency must be inside CurrencyProvider");
  return ctx;
}
