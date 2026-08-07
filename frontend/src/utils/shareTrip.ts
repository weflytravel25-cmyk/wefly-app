import { Share, Platform, Alert } from "react-native";
import * as Clipboard from "expo-clipboard";

/**
 * Cross-platform share sheet for a WeFly trip.
 *
 * - iOS / Android: native `Share.share` which opens the OS action sheet.
 * - Web (Metro preview): uses `navigator.share` when available (mobile browsers);
 *   otherwise falls back to writing the URL to the clipboard and showing an alert.
 *
 * `path` is a route inside the app (e.g. "/packages/amalfi-coast-7"). We build a
 * public preview URL from `EXPO_PUBLIC_BACKEND_URL` (proxy origin) so people who
 * open the link on a phone or laptop land on the correct screen.
 */
export type ShareTripOpts = {
  title: string;
  subtitle?: string;
  path: string;
  emoji?: string;
};

function publicOriginFromBackend(): string {
  // EXPO_PUBLIC_BACKEND_URL is the preview URL that proxies both `/` (frontend)
  // and `/api/*` (backend) — perfect for sharing links.
  const raw = process.env.EXPO_PUBLIC_BACKEND_URL || "";
  return raw.replace(/\/+$/, "");
}

export function buildShareUrl(path: string): string {
  const origin = publicOriginFromBackend();
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${origin}${p}`;
}

export async function shareTrip(opts: ShareTripOpts): Promise<boolean> {
  const url = buildShareUrl(opts.path);
  const heading = `${opts.emoji ? opts.emoji + " " : ""}${opts.title}`;
  const bodyLines: string[] = [heading];
  if (opts.subtitle) bodyLines.push(opts.subtitle);
  bodyLines.push("", "Join me on WeFly:", url);
  const message = bodyLines.join("\n");

  try {
    if (Platform.OS === "web") {
      // Prefer the Web Share API when available (mobile Safari/Chrome).
      const nav: any = typeof navigator !== "undefined" ? navigator : null;
      if (nav?.share) {
        await nav.share({ title: opts.title, text: message, url });
        return true;
      }
      // Fallback: copy the URL to the clipboard and let the user know.
      await Clipboard.setStringAsync(url);
      Alert.alert("Link copied", url);
      return true;
    }
    // Native (iOS + Android)
    const res = await Share.share(
      Platform.OS === "ios"
        ? { message, url }
        : { message, title: opts.title },
      { dialogTitle: opts.title, subject: opts.title }
    );
    return res.action !== Share.dismissedAction;
  } catch (e: any) {
    // Silent cancel — Share throws on user cancel on iOS Safari
    if (e?.name === "AbortError") return false;
    Alert.alert("Share failed", e?.message || "Unable to share this trip.");
    return false;
  }
}
