import React, { useCallback, useMemo, useState } from "react";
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
import { DateRangePicker } from "@/src/components/DateRangePicker";

type TripType = "one_way" | "round_trip";
type CabinClass = "economy" | "premium_economy" | "business" | "first";

const CABIN_CLASSES: { value: CabinClass; icon: any }[] = [
  { value: "economy", icon: "airplane-outline" },
  { value: "premium_economy", icon: "airplane" },
  { value: "business", icon: "briefcase-outline" },
  { value: "first", icon: "diamond-outline" },
];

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

function fmtDate(iso: string, lang: string): string {
  try {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(
      { it: "it-IT", en: "en-GB", es: "es-ES", fr: "fr-FR", de: "de-DE" }[lang] || "en-GB",
      { day: "numeric", month: "short", year: "numeric" }
    );
  } catch {
    return iso;
  }
}

export default function Flights() {
  const router = useRouter();
  const { t, lang } = useI18n();
  const { user } = useAuth();

  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [tripType, setTripType] = useState<TripType>("round_trip");
  const [cabinClass, setCabinClass] = useState<CabinClass>("economy");
  const [departureDate, setDepartureDate] = useState<string | null>(null);
  const [returnDate, setReturnDate] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [watchAdded, setWatchAdded] = useState(false);

  const canSubmit =
    origin.trim().length >= 2 &&
    destination.trim().length >= 2 &&
    !!departureDate &&
    (tripType === "one_way" || !!returnDate) &&
    !loading;

  const submit = useCallback(async () => {
    setError(null);
    setLoading(true);
    setWatchAdded(false);
    try {
      const r = await api.monitorFlight({
        origin_city: origin.trim(),
        destination_city: destination.trim(),
        trip_type: tripType,
        cabin_class: cabinClass,
        departure_date: departureDate || undefined,
        return_date: tripType === "round_trip" ? returnDate || undefined : undefined,
        language: lang,
      });
      setData(r);
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setLoading(false);
    }
  }, [origin, destination, tripType, cabinClass, departureDate, returnDate, lang]);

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
        trip_type: data.trip_type,
        cabin_class: data.cabin_class,
        departure_date: data.departure_date || undefined,
        return_date: data.return_date || undefined,
        target_price_eur: data.lowest_price_eur,
      });
      setWatchAdded(true);
    } catch {}
  }, [data, user]);

  const datesLabel = useMemo(() => {
    if (!departureDate)
      return tripType === "one_way"
        ? t("flights.form.dates.pick.oneway")
        : t("flights.form.dates.pick");
    if (tripType === "one_way") return fmtDate(departureDate, lang);
    if (!returnDate) return `${fmtDate(departureDate, lang)} → …`;
    return `${fmtDate(departureDate, lang)} → ${fmtDate(returnDate, lang)}`;
  }, [departureDate, returnDate, tripType, lang, t]);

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
          {/* Trip type toggle */}
          <View style={styles.toggleRow} testID="trip-type-toggle">
            <Pressable
              onPress={() => {
                setTripType("round_trip");
              }}
              style={[styles.toggleBtn, tripType === "round_trip" && styles.toggleBtnActive]}
              testID="trip-type-round"
            >
              <Ionicons
                name="swap-horizontal"
                size={14}
                color={tripType === "round_trip" ? "#fff" : colors.onSurfaceTertiary}
              />
              <Text style={[styles.toggleText, tripType === "round_trip" && styles.toggleTextActive]}>
                {t("flights.form.trip.round")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setTripType("one_way");
                setReturnDate(null);
              }}
              style={[styles.toggleBtn, tripType === "one_way" && styles.toggleBtnActive]}
              testID="trip-type-oneway"
            >
              <Ionicons
                name="arrow-forward"
                size={14}
                color={tripType === "one_way" ? "#fff" : colors.onSurfaceTertiary}
              />
              <Text style={[styles.toggleText, tripType === "one_way" && styles.toggleTextActive]}>
                {t("flights.form.trip.oneway")}
              </Text>
            </Pressable>
          </View>

          {/* Origin */}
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

          {/* Destination */}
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

          {/* Cabin class */}
          <View style={styles.field}>
            <Text style={styles.label}>{t("flights.form.cabin")}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.cabinRow}
              testID="cabin-class-row"
            >
              {CABIN_CLASSES.map((c) => {
                const active = c.value === cabinClass;
                return (
                  <Pressable
                    key={c.value}
                    onPress={() => setCabinClass(c.value)}
                    style={[styles.cabinChip, active && styles.cabinChipActive]}
                    testID={`cabin-${c.value}`}
                  >
                    <Ionicons
                      name={c.icon}
                      size={13}
                      color={active ? "#fff" : colors.onSurfaceTertiary}
                    />
                    <Text style={[styles.cabinChipText, active && styles.cabinChipTextActive]}>
                      {t(`flights.cabin.${c.value}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Date picker trigger */}
          <View style={styles.field}>
            <Text style={styles.label}>{t("flights.form.dates")}</Text>
            <Pressable
              onPress={() => setPickerOpen(true)}
              style={styles.datePicker}
              testID="date-picker-open"
            >
              <View style={styles.datePickerLeft}>
                <Ionicons name="calendar" size={18} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.datePickerText,
                      !departureDate && { color: colors.onSurfaceTertiary },
                    ]}
                    numberOfLines={1}
                  >
                    {datesLabel}
                  </Text>
                  {tripType === "round_trip" && departureDate && returnDate ? (
                    <Text style={styles.datePickerSub}>
                      {t("flights.duration", { n: Math.max(1, daysDiff(departureDate, returnDate)) })}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceTertiary} />
            </Pressable>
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
              {/* Route + trip meta */}
              <View style={styles.routePill}>
                <Text style={styles.routeCode}>{data.origin_code}</Text>
                <View style={styles.routeDivider}>
                  <View style={styles.routeDots} />
                  <Ionicons name="airplane" size={14} color={colors.brandSecondary} style={{ transform: [{ rotate: "90deg" }] }} />
                  <View style={styles.routeDots} />
                </View>
                <Text style={styles.routeCode}>{data.destination_code}</Text>
              </View>

              {/* Trip meta row */}
              <View style={styles.metaRow}>
                {data.cabin_class ? (
                  <View style={[styles.metaChip, styles.metaChipCabin]}>
                    <Ionicons name="briefcase-outline" size={12} color={colors.onBrandSecondary} />
                    <Text style={[styles.metaChipText, { color: colors.onBrandSecondary }]}>
                      {t(`flights.cabin.${data.cabin_class}`)}
                    </Text>
                  </View>
                ) : null}
                {data.departure_date ? (
                  <View style={styles.metaChip}>
                    <Ionicons name="calendar-outline" size={12} color={colors.brandPrimary} />
                    <Text style={styles.metaChipText}>
                      {fmtDate(data.departure_date, lang)}
                      {data.return_date ? ` → ${fmtDate(data.return_date, lang)}` : ""}
                    </Text>
                  </View>
                ) : null}
                {typeof data.days_until_departure === "number" && data.days_until_departure >= 0 ? (
                  <View style={styles.metaChip}>
                    <Ionicons name="time-outline" size={12} color={colors.brandPrimary} />
                    <Text style={styles.metaChipText}>
                      {data.days_until_departure === 0
                        ? t("flights.days.until.today")
                        : t("flights.days.until", { n: data.days_until_departure })}
                    </Text>
                  </View>
                ) : null}
                {data.duration_days ? (
                  <View style={styles.metaChip}>
                    <Ionicons name="moon-outline" size={12} color={colors.brandPrimary} />
                    <Text style={styles.metaChipText}>
                      {t("flights.duration", { n: data.duration_days })}
                    </Text>
                  </View>
                ) : null}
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
                  </View>
                );
              })()}

              {/* Advice cards */}
              {(data.recommendation?.best_day_of_week || data.recommendation?.best_booking_window) ? (
                <View style={styles.adviceGrid}>
                  {data.recommendation?.best_day_of_week ? (
                    <View style={styles.adviceCard}>
                      <View style={styles.adviceIconWrap}>
                        <Ionicons name="airplane" size={14} color={colors.onBrandSecondary} style={{ transform: [{ rotate: "45deg" }] }} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.adviceLabel}>{t("flights.result.dow")}</Text>
                        <Text style={styles.adviceText}>{data.recommendation.best_day_of_week}</Text>
                      </View>
                    </View>
                  ) : null}
                  {data.recommendation?.best_booking_window ? (
                    <View style={styles.adviceCard}>
                      <View style={styles.adviceIconWrap}>
                        <Ionicons name="hourglass-outline" size={14} color={colors.onBrandSecondary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.adviceLabel}>{t("flights.result.window")}</Text>
                        <Text style={styles.adviceText}>{data.recommendation.best_booking_window}</Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Price cards */}
              <View style={styles.priceRow}>
                <View style={[styles.priceCard, styles.priceCardMain]}>
                  <Text style={styles.priceLabelInverse}>
                    {t("flights.result.current").toUpperCase()}
                  </Text>
                  <Text style={styles.priceValueInverse}>€{Math.round(data.current_price_eur)}</Text>
                  <Text style={styles.priceCaption}>
                    {t("flights.result.avg")}: €{Math.round(data.average_price_eur)}
                  </Text>
                </View>
                <View style={{ flex: 1, gap: spacing.sm }}>
                  <View style={styles.priceMini}>
                    <Text style={styles.priceMiniLabel}>{t("flights.result.low")}</Text>
                    <Text style={[styles.priceMiniValue, { color: "#10B981" }]}>€{Math.round(data.lowest_price_eur)}</Text>
                  </View>
                  <View style={styles.priceMini}>
                    <Text style={styles.priceMiniLabel}>{t("flights.result.high")}</Text>
                    <Text style={[styles.priceMiniValue, { color: "#EF4444" }]}>€{Math.round(data.highest_price_eur)}</Text>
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

      {/* Calendar modal */}
      <DateRangePicker
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        mode={tripType === "one_way" ? "single" : "range"}
        initialStart={departureDate || undefined}
        initialEnd={returnDate || undefined}
        onConfirm={(start, end) => {
          setDepartureDate(start);
          setReturnDate(end || null);
          setPickerOpen(false);
        }}
      />
    </View>
  );
}

function daysDiff(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  const A = new Date(ya, ma - 1, da).getTime();
  const B = new Date(yb, mb - 1, db).getTime();
  return Math.round((B - A) / (1000 * 60 * 60 * 24));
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

  // Trip type toggle
  toggleRow: {
    flexDirection: "row",
    gap: 4,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  toggleBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 40,
    borderRadius: radius.pill,
  },
  toggleBtnActive: {
    backgroundColor: colors.brandPrimary,
  },
  toggleText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: colors.onSurfaceTertiary,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  toggleTextActive: {
    color: "#fff",
  },

  // Cabin class chips
  cabinRow: {
    gap: 6,
    paddingRight: spacing.md,
    flexShrink: 0,
  },
  cabinChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    flexShrink: 0,
  },
  cabinChipActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  cabinChipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: colors.onSurface,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  cabinChipTextActive: {
    color: "#fff",
  },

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

  // Date picker button
  datePicker: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    minHeight: 60,
  },
  datePickerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flex: 1,
  },
  datePickerText: {
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: colors.onSurface,
    fontWeight: "700",
  },
  datePickerSub: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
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

  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTertiary,
  },
  metaChipCabin: {
    backgroundColor: colors.brandSecondary,
  },
  metaChipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    fontWeight: "700",
    color: colors.onBrandTertiary,
    letterSpacing: 0.2,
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
  recReasons: { gap: 6 },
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

  // Advice cards
  adviceGrid: {
    flexDirection: "row",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  adviceCard: {
    flexBasis: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.brandTertiary,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: "rgba(15, 61, 30, 0.12)",
  },
  adviceIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.brandSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  adviceLabel: {
    fontFamily: fonts.mono,
    fontSize: 9,
    letterSpacing: 1.2,
    color: colors.brandPrimary,
    fontWeight: "700",
    marginBottom: 2,
  },
  adviceText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: colors.onSurface,
    fontWeight: "700",
    lineHeight: 17,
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
  priceCaption: {
    color: "rgba(255,255,255,0.55)",
    fontFamily: fonts.body,
    fontSize: 11,
    marginTop: 4,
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
