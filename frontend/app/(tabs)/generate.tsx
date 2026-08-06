import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const INTEREST_KEYS = ["food", "nightlife", "culture", "nature", "shopping", "adventure", "history", "art"];

type Stop = { city: string; days: string };

export default function Generate() {
  const router = useRouter();
  const params = useLocalSearchParams<{ prefillDestination?: string }>();
  const { t, lang } = useI18n();

  const [mode, setMode] = useState<"single" | "roadtrip">("single");

  const BUDGETS = [
    { key: "backpacker", label: t("gen.budget.backpacker"), subtitle: "~€50/day" },
    { key: "smart", label: t("gen.budget.smart"), subtitle: "~€120/day" },
    { key: "premium", label: t("gen.budget.premium"), subtitle: "~€250/day" },
  ];

  const [destination, setDestination] = useState("");
  const [departureCity, setDepartureCity] = useState("");
  const [duration, setDuration] = useState("3");
  const [travelDates, setTravelDates] = useState("");
  const [budget, setBudget] = useState("smart");
  const [interests, setInterests] = useState<string[]>(["food", "culture"]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Road trip stops
  const [stops, setStops] = useState<Stop[]>([
    { city: "", days: "2" },
    { city: "", days: "2" },
  ]);

  const updateStop = (idx: number, patch: Partial<Stop>) => {
    setStops((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };
  const addStop = () => {
    if (stops.length >= 6) return;
    setStops((prev) => [...prev, { city: "", days: "2" }]);
  };
  const removeStop = (idx: number) => {
    if (stops.length <= 2) return;
    setStops((prev) => prev.filter((_, i) => i !== idx));
  };

  useEffect(() => {
    if (params.prefillDestination && typeof params.prefillDestination === "string") {
      setDestination(params.prefillDestination);
    }
  }, [params.prefillDestination]);

  const toggleInterest = (k: string) =>
    setInterests((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  const canSubmit = !loading && (
    mode === "single"
      ? destination.trim().length >= 2 && Number(duration) >= 1 && Number(duration) <= 14
      : stops.every((s) => s.city.trim().length >= 2 && Number(s.days) >= 1) && stops.length >= 2
  );

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      let result: any;
      if (mode === "single") {
        result = await api.generate({
          destination: destination.trim(),
          duration_days: Math.min(14, Math.max(1, parseInt(duration, 10) || 3)),
          budget,
          interests,
          departure_city: departureCity.trim() || undefined,
          language: lang,
          travel_dates: travelDates.trim() || undefined,
        });
      } else {
        result = await api.generateRoadTrip({
          stops: stops.map((s) => ({
            city: s.city.trim(),
            days: Math.max(1, Math.min(7, parseInt(s.days, 10) || 2)),
          })),
          budget,
          interests,
          departure_city: departureCity.trim() || stops[0].city.trim(),
          language: lang,
          travel_dates: travelDates.trim() || undefined,
        });
      }
      router.push({ pathname: "/itinerary/[id]", params: { id: result.itinerary_id } });
    } catch (e: any) {
      setError(e?.message || t("gen.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root} testID="generate-screen">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Text style={styles.kicker}>{t("gen.kicker")}</Text>
        <Text style={styles.title}>{t("gen.title")}</Text>
      </SafeAreaView>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Mode selector */}
          <View style={styles.modeSelector}>
            <Pressable
              onPress={() => setMode("single")}
              style={[styles.modeBtn, mode === "single" && styles.modeBtnActive]}
              testID="mode-single"
            >
              <Ionicons name="location" size={14} color={mode === "single" ? colors.onBrandSecondary : colors.onSurfaceTertiary} />
              <Text style={[styles.modeText, mode === "single" && styles.modeTextActive]}>
                {t("roadtrip.single.tab")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode("roadtrip")}
              style={[styles.modeBtn, mode === "roadtrip" && styles.modeBtnActive]}
              testID="mode-roadtrip"
            >
              <Ionicons name="git-network" size={14} color={mode === "roadtrip" ? colors.onBrandSecondary : colors.onSurfaceTertiary} />
              <Text style={[styles.modeText, mode === "roadtrip" && styles.modeTextActive]}>
                {t("roadtrip.tab")}
              </Text>
            </Pressable>
          </View>

          {mode === "single" ? (
            <>
              {/* Destination */}
              <View style={styles.field}>
                <Text style={styles.label}>{t("gen.field.dest")}</Text>
                <View style={styles.inputWrap}>
                  <Ionicons name="location-outline" size={18} color={colors.onSurfaceTertiary} />
                  <TextInput
                    testID="input-destination"
                    value={destination}
                    onChangeText={setDestination}
                    placeholder={t("gen.ph.dest")}
                    placeholderTextColor={colors.onSurfaceTertiary}
                    style={styles.input}
                    autoCapitalize="words"
                  />
                </View>
              </View>

              {/* Duration */}
              <View style={styles.field}>
                <Text style={styles.label}>{t("gen.field.dur")}</Text>
                <View style={styles.inputWrap}>
                  <Ionicons name="calendar-outline" size={18} color={colors.onSurfaceTertiary} />
                  <TextInput
                    testID="input-duration"
                    value={duration}
                    onChangeText={(v) => setDuration(v.replace(/[^0-9]/g, ""))}
                    placeholder="3"
                    placeholderTextColor={colors.onSurfaceTertiary}
                    keyboardType="number-pad"
                    style={styles.input}
                    maxLength={2}
                  />
                </View>
              </View>
            </>
          ) : (
            <View style={styles.field}>
              <Text style={styles.label}>{t("roadtrip.stops")}</Text>
              {stops.map((s, i) => (
                <View key={i} style={styles.stopRow}>
                  <View style={styles.stopNumber}>
                    <Text style={styles.stopNumberText}>{i + 1}</Text>
                  </View>
                  <View style={[styles.inputWrap, { flex: 1, marginRight: spacing.sm }]}>
                    <Ionicons name="pin-outline" size={16} color={colors.onSurfaceTertiary} />
                    <TextInput
                      testID={`stop-city-${i}`}
                      value={s.city}
                      onChangeText={(v) => updateStop(i, { city: v })}
                      placeholder={i === 0 ? "Milan" : i === 1 ? "Vienna" : "Budapest"}
                      placeholderTextColor={colors.onSurfaceTertiary}
                      style={styles.input}
                      autoCapitalize="words"
                    />
                  </View>
                  <View style={[styles.inputWrap, { width: 78 }]}>
                    <TextInput
                      testID={`stop-days-${i}`}
                      value={s.days}
                      onChangeText={(v) => updateStop(i, { days: v.replace(/[^0-9]/g, "") })}
                      keyboardType="number-pad"
                      style={styles.input}
                      maxLength={1}
                    />
                    <Text style={styles.daysUnit}>d</Text>
                  </View>
                  {stops.length > 2 && (
                    <Pressable
                      onPress={() => removeStop(i)}
                      hitSlop={8}
                      style={styles.stopRemove}
                      testID={`stop-remove-${i}`}
                    >
                      <Ionicons name="close" size={16} color={colors.error} />
                    </Pressable>
                  )}
                </View>
              ))}
              {stops.length < 6 && (
                <Pressable
                  onPress={addStop}
                  style={styles.addStopBtn}
                  testID="add-stop-btn"
                >
                  <Ionicons name="add-circle-outline" size={18} color={colors.brandPrimary} />
                  <Text style={styles.addStopText}>{t("roadtrip.add.stop")}</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Departure */}
          <View style={styles.field}>
            <Text style={styles.label}>{t("gen.field.dep")}</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="airplane-outline" size={18} color={colors.onSurfaceTertiary} />
              <TextInput
                testID="input-departure"
                value={departureCity}
                onChangeText={setDepartureCity}
                placeholder={t("gen.ph.dep")}
                placeholderTextColor={colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="words"
              />
            </View>
          </View>

          {/* Travel dates */}
          <View style={styles.field}>
            <Text style={styles.label}>{t("gen.field.dates")}</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="calendar-clear-outline" size={18} color={colors.onSurfaceTertiary} />
              <TextInput
                testID="input-travel-dates"
                value={travelDates}
                onChangeText={setTravelDates}
                placeholder={t("gen.ph.dates")}
                placeholderTextColor={colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="sentences"
              />
            </View>
          </View>

          {/* Budget */}
          <View style={styles.field}>
            <Text style={styles.label}>{t("gen.field.budget")}</Text>
            <View style={styles.segmentRow}>
              {BUDGETS.map((b) => {
                const active = b.key === budget;
                return (
                  <Pressable
                    key={b.key}
                    onPress={() => setBudget(b.key)}
                    style={[styles.segment, active && styles.segmentActive]}
                    testID={`budget-${b.key}`}
                  >
                    <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>
                      {b.label}
                    </Text>
                    <Text style={[styles.segmentSub, active && styles.segmentSubActive]}>
                      {b.subtitle}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Interests */}
          <View style={styles.field}>
            <Text style={styles.label}>{t("gen.field.interests")}</Text>
            <View style={styles.chipsWrap}>
              {INTEREST_KEYS.map((k) => {
                const active = interests.includes(k);
                return (
                  <Pressable
                    key={k}
                    onPress={() => toggleInterest(k)}
                    style={[styles.chip, active && styles.chipActive]}
                    testID={`interest-${k}`}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {t(`gen.interest.${k}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {error && (
            <View style={styles.errorBox} testID="generate-error">
              <Ionicons name="warning-outline" size={16} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={{ height: 140 }} />
        </ScrollView>

        {/* Sticky CTA */}
        <View style={styles.stickyCtaWrap}>
          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            style={({ pressed }) => [
              styles.cta,
              !canSubmit && styles.ctaDisabled,
              pressed && canSubmit && { opacity: 0.9 },
            ]}
            testID="generate-cta"
          >
            {loading ? (
              <>
                <ActivityIndicator color="#fff" />
                <Text style={styles.ctaText}>{t("gen.loading")}</Text>
              </>
            ) : (
              <>
                <Ionicons name={mode === "roadtrip" ? "git-network" : "sparkles"} size={18} color="#fff" />
                <Text style={styles.ctaText}>{mode === "roadtrip" ? t("roadtrip.cta") : t("gen.cta")}</Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  kicker: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
    color: colors.brandSecondary,
    marginTop: spacing.sm,
    marginBottom: 6,
  },
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 30,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: -0.8,
    lineHeight: 34,
  },
  scroll: { padding: spacing.xl, paddingBottom: spacing.xxxl },
  modeSelector: {
    flexDirection: "row",
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.pill,
    padding: 4,
    marginBottom: spacing.lg,
  },
  modeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  modeBtnActive: { backgroundColor: colors.brandSecondary },
  modeText: {
    fontFamily: fonts.displayBold,
    fontSize: 12,
    fontWeight: "700",
    color: colors.onSurfaceTertiary,
    letterSpacing: 0.3,
  },
  modeTextActive: { color: colors.onBrandSecondary },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  stopNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginRight: spacing.sm,
  },
  stopNumberText: {
    color: colors.brandSecondary,
    fontFamily: fonts.displayBold,
    fontSize: 13,
    fontWeight: "800",
  },
  daysUnit: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.onSurfaceTertiary,
    marginLeft: 2,
  },
  stopRemove: {
    marginLeft: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#FEF2F2",
    alignItems: "center",
    justifyContent: "center",
  },
  addStopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderStyle: "dashed",
    alignSelf: "flex-start",
  },
  addStopText: {
    fontFamily: fonts.displayBold,
    fontSize: 13,
    fontWeight: "700",
    color: colors.brandPrimary,
  },
  field: { marginBottom: spacing.xl },
  label: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    color: colors.onSurfaceTertiary,
    marginBottom: spacing.sm,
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
    fontSize: 16,
    color: colors.onSurface,
  },
  segmentRow: { flexDirection: "row", gap: spacing.sm },
  segment: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
  },
  segmentActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  segmentLabel: {
    fontFamily: fonts.displayBold,
    fontSize: 14,
    fontWeight: "700",
    color: colors.onSurface,
  },
  segmentLabelActive: { color: "#fff" },
  segmentSub: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.onSurfaceTertiary,
    marginTop: 4,
    letterSpacing: 0.5,
  },
  segmentSubActive: { color: colors.brandSecondary },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  chipActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  chipText: {
    fontFamily: fonts.bodyBold,
    fontSize: 13,
    color: colors.onSurface,
    fontWeight: "600",
  },
  chipTextActive: { color: "#fff" },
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
  stickyCtaWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: Platform.OS === "ios" ? 96 : 84,
    paddingHorizontal: spacing.xl,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.brandPrimary,
    height: 56,
    borderRadius: radius.pill,
    ...shadows.card,
  },
  ctaDisabled: { backgroundColor: colors.borderStrong },
  ctaText: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
});
