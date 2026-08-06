import React, { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, TextInput,
  ActivityIndicator, KeyboardAvoidingView, Platform, Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useAuth } from "@/src/contexts/AuthContext";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const ACTION_STYLES: Record<string, { bg: string; text: string; icon: any }> = {
  BUY_NOW: { bg: "#10B981", text: "#062E1A", icon: "flash" },
  WAIT: { bg: "#F59E0B", text: "#3D2500", icon: "time-outline" },
  WATCH: { bg: colors.brandPrimary, text: "#fff", icon: "eye-outline" },
};

const TREND_STYLES: Record<string, { color: string; icon: any }> = {
  rising: { color: "#EF4444", icon: "trending-up" },
  falling: { color: "#10B981", icon: "trending-down" },
  stable: { color: "#64748B", icon: "remove" },
};

export default function Flights() {
  const router = useRouter();
  const { t, lang } = useI18n();
  const { user } = useAuth();

  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [month, setMonth] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [watchAdded, setWatchAdded] = useState(false);

  const canSubmit =
    origin.trim().length >= 2 &&
    destination.trim().length >= 2 &&
    month.trim().length >= 3 &&
    !loading;

  const submit = useCallback(async () => {
    setError(null);
    setLoading(true);
    setWatchAdded(false);
    try {
      const r = await api.monitorFlight({
        origin_city: origin.trim(),
        destination_city: destination.trim(),
        travel_month: month.trim(),
        language: lang,
      });
      setData(r);
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setLoading(false);
    }
  }, [origin, destination, month, lang]);

  const openGoogleFlights = () => {
    const url = data?.google_flights_url || data?.skyscanner_url;
    if (url) Linking.openURL(url).catch(() => {});
  };

  const addToWatchlist = useCallback(async () => {
    if (!data || !user) return;
    try {
      await api.addFlightWatch({
        origin_city: data.origin_city,
        destination_city: data.destination_city,
        travel_month: data.travel_month,
        target_price_eur: data.lowest_price_eur,
      });
      setWatchAdded(true);
    } catch {}
  }, [data, user]);

  return (
    <View style={styles.root} testID="flights-screen">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.iconBtn}
          testID="back-button"
        >
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>WEFLY · AI</Text>
          <Text style={styles.title}>{t("flights.title")}</Text>
          <Text style={styles.subtitle}>{t("flights.subtitle")}</Text>
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Form */}
          <View style={styles.field}>
            <Text style={styles.label}>{t("flights.form.origin")}</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="airplane-outline" size={16} color={colors.onSurfaceTertiary} style={{ transform: [{ rotate: "-45deg" }] }} />
              <TextInput
                testID="input-origin"
                value={origin}
                onChangeText={setOrigin}
                placeholder={t("flights.form.origin.ph")}
                placeholderTextColor={colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="words"
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{t("flights.form.destination")}</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="airplane-outline" size={16} color={colors.onSurfaceTertiary} style={{ transform: [{ rotate: "45deg" }] }} />
              <TextInput
                testID="input-destination"
                value={destination}
                onChangeText={setDestination}
                placeholder={t("flights.form.destination.ph")}
                placeholderTextColor={colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="words"
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{t("flights.form.month")}</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="calendar-clear-outline" size={16} color={colors.onSurfaceTertiary} />
              <TextInput
                testID="input-month"
                value={month}
                onChangeText={setMonth}
                placeholder={t("flights.form.month.ph")}
                placeholderTextColor={colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="sentences"
              />
            </View>
          </View>

          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            style={({ pressed }) => [
              styles.cta,
              !canSubmit && styles.ctaDisabled,
              pressed && canSubmit && { opacity: 0.9 },
            ]}
            testID="flights-cta"
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color="#fff" />
                <Text style={styles.ctaText}>{t("flights.form.cta")}</Text>
              </>
            )}
          </Pressable>

          {error && (
            <View style={styles.errorBox}>
              <Ionicons name="warning-outline" size={16} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Result */}
          {data && !loading && (
            <View style={styles.result}>
              {/* Route pill */}
              <View style={styles.routePill}>
                <Text style={styles.routeCode}>{data.origin_code}</Text>
                <View style={styles.routeDivider}>
                  <View style={styles.routeDots} />
                  <Ionicons name="airplane" size={14} color={colors.brandSecondary} style={{ transform: [{ rotate: "90deg" }] }} />
                  <View style={styles.routeDots} />
                </View>
                <Text style={styles.routeCode}>{data.destination_code}</Text>
              </View>

              {/* Recommendation card */}
              {(() => {
                const rec = data.recommendation;
                const st = ACTION_STYLES[rec.action] || ACTION_STYLES.WATCH;
                return (
                  <View style={[styles.recCard, { backgroundColor: st.bg }]}>
                    <View style={styles.recHeaderRow}>
                      <View style={styles.recActionPill}>
                        <Ionicons name={st.icon} size={12} color={st.text} />
                        <Text style={[styles.recActionText, { color: st.text }]}>
                          {t(`flights.action.${rec.action}`)}
                        </Text>
                      </View>
                      <View style={styles.recTrendRow}>
                        <Ionicons
                          name={TREND_STYLES[data.trend]?.icon || "remove"}
                          size={14}
                          color={st.text}
                        />
                        <Text style={[styles.recTrendText, { color: st.text }]}>
                          {t(`flights.trend.${data.trend}`)}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.recHeadline, { color: st.text }]}>{rec.headline}</Text>
                    {rec.reasons?.length > 0 && (
                      <View style={styles.recReasons}>
                        {rec.reasons.map((r: string, i: number) => (
                          <View key={i} style={styles.reasonRow}>
                            <View style={[styles.reasonDot, { backgroundColor: st.text, opacity: 0.6 }]} />
                            <Text style={[styles.reasonText, { color: st.text }]}>{r}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                    {rec.best_day_hint ? (
                      <View style={styles.hintRow}>
                        <Ionicons name="bulb-outline" size={12} color={st.text} />
                        <Text style={[styles.hintText, { color: st.text }]}>
                          {t("flights.result.best.day")}: {rec.best_day_hint}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })()}

              {/* Price cards */}
              <View style={styles.priceRow}>
                <View style={[styles.priceCard, styles.priceCardMain]}>
                  <Text style={styles.priceLabelInverse}>
                    {t("flights.result.current").toUpperCase()}
                  </Text>
                  <Text style={styles.priceValueInverse}>€{Math.round(data.current_price_eur)}</Text>
                </View>
                <View style={{ flex: 1, gap: spacing.sm }}>
                  <View style={styles.priceMini}>
                    <Text style={styles.priceMiniLabel}>{t("flights.result.low")}</Text>
                    <Text style={styles.priceMiniValue}>€{Math.round(data.lowest_price_eur)}</Text>
                  </View>
                  <View style={styles.priceMini}>
                    <Text style={styles.priceMiniLabel}>{t("flights.result.high")}</Text>
                    <Text style={styles.priceMiniValue}>€{Math.round(data.highest_price_eur)}</Text>
                  </View>
                </View>
              </View>

              {/* Chart */}
              <View style={styles.chartCard}>
                <Text style={styles.chartTitle}>{t("flights.result.history")}</Text>
                <PriceChart
                  history={data.history}
                  lowest={data.lowest_price_eur}
                  highest={data.highest_price_eur}
                  current={data.current_price_eur}
                  avg={data.average_price_eur}
                />
                <View style={styles.chartLegend}>
                  <Text style={styles.chartLegendText}>-29d</Text>
                  <Text style={styles.chartLegendText}>
                    {t("flights.result.avg")}: €{Math.round(data.average_price_eur)}
                  </Text>
                  <Text style={styles.chartLegendText}>Today</Text>
                </View>
              </View>

              {/* Actions */}
              <Pressable
                onPress={openGoogleFlights}
                style={({ pressed }) => [styles.actionMain, pressed && { opacity: 0.9 }]}
                testID="google-flights-btn"
              >
                <Ionicons name="search" size={18} color="#fff" />
                <Text style={styles.actionMainText}>{t("flights.book.cta")}</Text>
                <Ionicons name="open-outline" size={16} color="#fff" />
              </Pressable>

              {user && (
                <Pressable
                  onPress={addToWatchlist}
                  disabled={watchAdded}
                  style={({ pressed }) => [
                    styles.actionSecondary,
                    watchAdded && styles.actionAdded,
                    pressed && !watchAdded && { opacity: 0.85 },
                  ]}
                  testID="add-watchlist-btn"
                >
                  <Ionicons
                    name={watchAdded ? "checkmark-circle" : "notifications-outline"}
                    size={16}
                    color={watchAdded ? colors.brandSecondary : colors.onSurface}
                  />
                  <Text style={styles.actionSecondaryText}>
                    {watchAdded ? t("flights.watch.added") : t("flights.watch.add")}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          <View style={{ height: 80 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// Simple bar chart component
function PriceChart({
  history,
  lowest,
  highest,
  current,
  avg,
}: {
  history: { day_offset: number; price_eur: number }[];
  lowest: number;
  highest: number;
  current: number;
  avg: number;
}) {
  const range = Math.max(1, highest - lowest);

  return (
    <View style={chartStyles.wrap}>
      {/* Avg line */}
      <View
        style={[
          chartStyles.avgLine,
          { bottom: `${((avg - lowest) / range) * 100}%` },
        ]}
      />
      <View style={chartStyles.bars}>
        {history.map((h, i) => {
          const pct = ((h.price_eur - lowest) / range) * 100;
          const isCurrent = i === history.length - 1;
          const isLow = Math.abs(h.price_eur - lowest) < 0.01;
          const barColor = isCurrent
            ? colors.brandPrimary
            : isLow
            ? colors.brandSecondary
            : "#CBD5E1";
          return (
            <View
              key={i}
              style={[
                chartStyles.bar,
                { height: `${Math.max(6, pct + 8)}%`, backgroundColor: barColor },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  wrap: { height: 110, position: "relative", marginTop: spacing.md, marginBottom: spacing.xs },
  avgLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.brandSecondary,
    zIndex: 1,
  },
  bars: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: "100%",
    gap: 2,
  },
  bar: {
    flex: 1,
    borderRadius: 2,
    minHeight: 6,
  },
});

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  iconBtn: { padding: 8, marginRight: 4 },
  kicker: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
    color: colors.brandSecondary,
    marginBottom: 2,
  },
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
  },
  scroll: { padding: spacing.xl },
  field: { marginBottom: spacing.md },
  label: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: colors.onSurfaceTertiary,
    marginBottom: spacing.xs,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    height: 52,
  },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.onSurface,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
    marginTop: spacing.md,
    ...shadows.card,
  },
  ctaDisabled: { backgroundColor: colors.borderStrong },
  ctaText: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FEF2F2",
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  errorText: { color: colors.error, fontFamily: fonts.body, fontSize: 13 },

  result: { marginTop: spacing.xl, gap: spacing.md },
  routePill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  routeCode: {
    fontFamily: fonts.displayBold,
    fontSize: 28,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: 2,
  },
  routeDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
  },
  routeDots: {
    height: 2,
    width: 20,
    borderRadius: 1,
    backgroundColor: colors.borderStrong,
  },

  recCard: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadows.card,
  },
  recHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  recActionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.25)",
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  recActionText: {
    fontFamily: fonts.displayBold,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  recTrendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  recTrendText: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 0.5,
    fontWeight: "700",
  },
  recHeadline: {
    fontFamily: fonts.displayBold,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
    lineHeight: 26,
    marginBottom: spacing.md,
  },
  recReasons: { gap: 6, marginBottom: spacing.sm },
  reasonRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  reasonDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 7,
  },
  reasonText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 13.5,
    lineHeight: 19,
  },
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.2)",
    borderStyle: "dashed",
  },
  hintText: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    fontWeight: "700",
    flex: 1,
  },

  priceRow: { flexDirection: "row", gap: spacing.sm },
  priceCard: {
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  priceCardMain: {
    flex: 1.5,
    backgroundColor: colors.surfaceInverse,
    justifyContent: "center",
  },
  priceLabelInverse: {
    color: colors.brandSecondary,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.4,
    marginBottom: 4,
  },
  priceValueInverse: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 40,
    fontWeight: "800",
    letterSpacing: -1,
  },
  priceMini: {
    flex: 1,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  priceMiniLabel: {
    fontFamily: fonts.mono,
    fontSize: 9,
    letterSpacing: 1.2,
    color: colors.onSurfaceTertiary,
    marginBottom: 2,
  },
  priceMiniValue: {
    fontFamily: fonts.displayBold,
    fontSize: 18,
    fontWeight: "800",
    color: colors.onSurface,
  },

  chartCard: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chartTitle: {
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.6,
    color: colors.onSurfaceTertiary,
  },
  chartLegend: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.sm,
  },
  chartLegendText: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.onSurfaceTertiary,
    letterSpacing: 0.5,
  },

  actionMain: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 54,
    borderRadius: radius.pill,
    backgroundColor: "#0770E3",
    ...shadows.card,
  },
  actionMainText: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
    flex: 1,
    textAlign: "center",
  },
  actionSecondary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionSecondaryText: {
    color: colors.onSurface,
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    fontWeight: "700",
  },
  actionAdded: { borderColor: colors.brandSecondary, backgroundColor: colors.brandTertiary },
});
