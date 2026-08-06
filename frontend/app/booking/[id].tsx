import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useCurrency } from "@/src/contexts/CurrencyContext";
import { downloadBookingReceipt } from "@/src/utils/downloadReceipt";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

export default function BookingStatus() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { formatPrice } = useCurrency();
  const router = useRouter();
  const [booking, setBooking] = useState<any>(null);
  const [status, setStatus] = useState<"pending" | "paid" | "failed">("pending");
  const [downloading, setDownloading] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!id) return;
    let attempts = 0;
    const poll = async () => {
      try {
        const b = await api.getBooking(String(id));
        setBooking(b);
        if (b.status === "paid") {
          setStatus("paid");
          if (timer.current) clearInterval(timer.current);
        } else if (b.status === "failed") {
          setStatus("failed");
          if (timer.current) clearInterval(timer.current);
        }
      } catch {}
      attempts += 1;
      if (attempts >= 30 && timer.current) clearInterval(timer.current);
    };
    poll();
    timer.current = setInterval(poll, 2500);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [id]);

  const done = status === "paid";
  const failed = status === "failed";

  return (
    <View style={styles.root} testID="booking-status">
      <SafeAreaView edges={["top", "bottom"]} style={styles.safe}>
        <View style={styles.content}>
          <View style={[styles.iconWrap, done && styles.iconOk, failed && styles.iconFail]}>
            {done ? (
              <Ionicons name="checkmark" size={54} color={colors.onBrandSecondary} />
            ) : failed ? (
              <Ionicons name="close" size={54} color="#fff" />
            ) : (
              <ActivityIndicator size="large" color={colors.brandSecondary} />
            )}
          </View>

          <Text style={styles.title}>
            {done
              ? t("packages.booking.confirmed")
              : failed
              ? t("packages.booking.failed")
              : t("packages.booking.pending")}
          </Text>
          {booking?.package_title && (
            <Text style={styles.pkg}>{booking.package_title}</Text>
          )}
          {booking?.amount_eur_cents !== undefined && (
            <Text style={styles.amount}>{formatPrice(booking.amount_eur_cents / 100)}</Text>
          )}
          {booking?.billing_email && (
            <Text style={styles.email}>{booking.billing_email}</Text>
          )}
          <Text style={styles.ref}>REF · {(id || "").slice(-10).toUpperCase()}</Text>
        </View>

        <View style={styles.actions}>
          {done && (
            <>
              <Pressable
                onPress={async () => {
                  if (!id || downloading) return;
                  setDownloading(true);
                  try {
                    await downloadBookingReceipt(String(id));
                  } catch (e: any) {
                    Alert.alert(t("receipt.failed"), e?.message || "");
                  } finally {
                    setDownloading(false);
                  }
                }}
                style={({ pressed }) => [styles.receiptBtn, pressed && { opacity: 0.9 }]}
                testID="receipt-btn"
                disabled={downloading}
              >
                {downloading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="document-text-outline" size={18} color="#fff" />
                )}
                <Text style={styles.receiptBtnText}>
                  {downloading ? t("receipt.downloading") : t("receipt.download")}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.replace("/(tabs)/explore")}
                style={styles.cta}
                testID="continue-btn"
              >
                <Ionicons name="airplane" size={18} color={colors.onBrandSecondary} />
                <Text style={styles.ctaText}>Back to Explore</Text>
              </Pressable>
            </>
          )}
          {failed && (
            <Pressable
              onPress={() => router.back()}
              style={styles.cta}
              testID="retry-btn"
            >
              <Ionicons name="refresh" size={18} color="#fff" />
              <Text style={styles.ctaText}>Try again</Text>
            </Pressable>
          )}
          {!done && !failed && (
            <Text style={styles.hint}>
              We&apos;re confirming the payment. This usually takes a few seconds.
            </Text>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceInverse },
  safe: { flex: 1, padding: spacing.xl, justifyContent: "space-between" },
  content: { flex: 1, alignItems: "center", justifyContent: "center" },
  iconWrap: {
    width: 120, height: 120, borderRadius: 60,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 2, borderColor: "rgba(255,255,255,0.14)",
    alignItems: "center", justifyContent: "center",
    marginBottom: spacing.xl,
  },
  iconOk: { backgroundColor: colors.brandSecondary, borderColor: colors.brandSecondary },
  iconFail: { backgroundColor: colors.error, borderColor: colors.error },
  title: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 26, fontWeight: "800", textAlign: "center",
    marginBottom: spacing.sm,
  },
  pkg: {
    color: colors.brandSecondary, fontFamily: fonts.displayBold,
    fontSize: 15, marginBottom: spacing.md, letterSpacing: 0.4,
  },
  amount: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 40, fontWeight: "800", marginBottom: spacing.md,
  },
  email: {
    color: "rgba(255,255,255,0.7)", fontFamily: fonts.body,
    fontSize: 13, marginBottom: spacing.sm,
  },
  ref: {
    color: "rgba(255,255,255,0.4)", fontFamily: fonts.mono,
    fontSize: 11, letterSpacing: 2,
  },
  actions: { marginBottom: spacing.lg, gap: spacing.sm },
  receiptBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.sm, height: 52, borderRadius: radius.pill,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.25)",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  receiptBtnText: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 14, fontWeight: "700", letterSpacing: 0.3,
  },
  cta: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.sm, height: 56, borderRadius: radius.pill,
    backgroundColor: colors.brandSecondary, ...shadows.card,
  },
  ctaText: {
    color: colors.onBrandSecondary, fontFamily: fonts.displayBold,
    fontSize: 15, fontWeight: "800", letterSpacing: 0.3,
  },
  hint: {
    color: "rgba(255,255,255,0.55)", fontFamily: fonts.body,
    fontSize: 13, textAlign: "center", lineHeight: 20,
  },
});
