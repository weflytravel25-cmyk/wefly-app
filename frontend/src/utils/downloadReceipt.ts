import { Platform, Alert } from "react-native";
import Constants from "expo-constants";
import { getToken } from "@/src/api/client";

/**
 * Backend base URL — mirrors src/api/client.ts logic. Kept here so we don't have to
 * export it publicly.
 */
function getApiBase(): string {
  return (
    process.env.EXPO_PUBLIC_BACKEND_URL ||
    (Constants.expoConfig as any)?.extra?.EXPO_PUBLIC_BACKEND_URL ||
    ""
  );
}

/**
 * Download the PDF receipt for a booking and either trigger a browser download (web)
 * or open the native share sheet (iOS / Android) so the user can save it to Files,
 * mail it, print it, etc.
 *
 * Throws if the booking is not paid yet (409) or does not belong to the user (404).
 */
export async function downloadBookingReceipt(bookingId: string): Promise<void> {
  const base = getApiBase();
  const token = await getToken();
  const url = `${base}/api/bookings/${encodeURIComponent(bookingId)}/receipt.pdf`;

  const res = await fetch(url, {
    method: "GET",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) {
    let msg = `Receipt download failed (${res.status})`;
    try {
      const j = await res.json();
      if (j?.detail) msg = j.detail;
    } catch {}
    throw new Error(msg);
  }
  const blob = await res.blob();
  const filename = `WeFly-receipt-${bookingId}.pdf`;

  if (Platform.OS === "web") {
    // Trigger a browser download using an anchor + object URL
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Release the object URL a moment later
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return;
  }

  // Native: write to cache and share
  try {
    const [{ File, Paths }, Sharing] = await Promise.all([
      import("expo-file-system"),
      import("expo-sharing"),
    ]);
    const cacheDir = (Paths as any).cache?.uri || (Paths as any).cacheDirectory;
    // Convert blob to base64 for cross-platform write
    const b64 = await blobToBase64(blob);
    const path = `${cacheDir}${filename}`;
    // Prefer the modern File API when available (SDK 54+)
    if ((File as any)?.writeBase64Async) {
      const file = new (File as any)(path);
      await file.writeBase64Async(b64);
    } else {
      // Fallback to legacy API
      const FS = await import("expo-file-system/legacy");
      // @ts-ignore
      await (FS as any).writeAsStringAsync(path, b64, { encoding: "base64" });
    }
    const canShare = await (Sharing as any).isAvailableAsync?.();
    if (canShare) {
      await (Sharing as any).shareAsync(path, {
        mimeType: "application/pdf",
        dialogTitle: "WeFly receipt",
        UTI: "com.adobe.pdf",
      });
    } else {
      Alert.alert("Receipt saved", `Saved to ${path}`);
    }
  } catch (e: any) {
    throw new Error(e?.message || "Failed to open receipt");
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const result = String(reader.result || "");
      // strip "data:...;base64," prefix
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}
