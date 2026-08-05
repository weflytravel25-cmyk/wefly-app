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
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const BUDGETS = [
  { key: "backpacker", label: "Backpacker", subtitle: "~€50/day" },
  { key: "smart", label: "Smart", subtitle: "~€120/day" },
  { key: "premium", label: "Premium", subtitle: "~€250/day" },
];

const INTERESTS = [
  { key: "food", label: "Food" },
  { key: "nightlife", label: "Nightlife" },
  { key: "culture", label: "Culture" },
  { key: "nature", label: "Nature" },
  { key: "shopping", label: "Shopping" },
  { key: "adventure", label: "Adventure" },
  { key: "history", label: "History" },
  { key: "art", label: "Art" },
];

export default function Generate() {
  const router = useRouter();
  const params = useLocalSearchParams<{ prefillDestination?: string }>();

  const [destination, setDestination] = useState("");
  const [departureCity, setDepartureCity] = useState("");
  const [duration, setDuration] = useState("3");
  const [budget, setBudget] = useState("smart");
  const [interests, setInterests] = useState<string[]>(["food", "culture"]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (params.prefillDestination && typeof params.prefillDestination === "string") {
      setDestination(params.prefillDestination);
    }
  }, [params.prefillDestination]);

  const toggleInterest = (k: string) =>
    setInterests((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  const canSubmit =
    destination.trim().length >= 2 &&
    Number(duration) >= 1 &&
    Number(duration) <= 14 &&
    !loading;

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const result = await api.generate({
        destination: destination.trim(),
        duration_days: Math.min(14, Math.max(1, parseInt(duration, 10) || 3)),
        budget,
        interests,
        departure_city: departureCity.trim() || undefined,
      });
      router.push({ pathname: "/itinerary/[id]", params: { id: result.itinerary_id } });
    } catch (e: any) {
      setError(e?.message || "Turbulence detected. Retry.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root} testID="generate-screen">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Text style={styles.kicker}>WEFLY · AI FLIGHT PLANNER</Text>
        <Text style={styles.title}>Design your{"\n"}next trip.</Text>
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
          {/* Destination */}
          <View style={styles.field}>
            <Text style={styles.label}>Destination</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="location-outline" size={18} color={colors.onSurfaceTertiary} />
              <TextInput
                testID="input-destination"
                value={destination}
                onChangeText={setDestination}
                placeholder="e.g. Lisbon, Tokyo, Barcelona"
                placeholderTextColor={colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="words"
              />
            </View>
          </View>

          {/* Departure */}
          <View style={styles.field}>
            <Text style={styles.label}>Departure city (optional)</Text>
            <View style={styles.inputWrap}>
              <Ionicons name="airplane-outline" size={18} color={colors.onSurfaceTertiary} />
              <TextInput
                testID="input-departure"
                value={departureCity}
                onChangeText={setDepartureCity}
                placeholder="e.g. Milan"
                placeholderTextColor={colors.onSurfaceTertiary}
                style={styles.input}
                autoCapitalize="words"
              />
            </View>
          </View>

          {/* Duration */}
          <View style={styles.field}>
            <Text style={styles.label}>Duration (days)</Text>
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

          {/* Budget */}
          <View style={styles.field}>
            <Text style={styles.label}>Cabin class (budget)</Text>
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
            <Text style={styles.label}>Interests</Text>
            <View style={styles.chipsWrap}>
              {INTERESTS.map((i) => {
                const active = interests.includes(i.key);
                return (
                  <Pressable
                    key={i.key}
                    onPress={() => toggleInterest(i.key)}
                    style={[styles.chip, active && styles.chipActive]}
                    testID={`interest-${i.key}`}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {i.label}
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
                <Text style={styles.ctaText}>Calculating route…</Text>
              </>
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color="#fff" />
                <Text style={styles.ctaText}>Generate Flight Plan</Text>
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
