import React, { useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TextInput, Pressable,
  ActivityIndicator, KeyboardAvoidingView, Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const VIBES = ["chill", "party", "cultural", "adventure"];

export default function CommunityNew() {
  const { t } = useI18n();
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("2026-06-01");
  const [endDate, setEndDate] = useState("2026-06-07");
  const [maxParticipants, setMaxParticipants] = useState("6");
  const [description, setDescription] = useState("");
  const [vibe, setVibe] = useState("chill");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit =
    title.trim().length >= 3 &&
    destination.trim().length >= 2 &&
    description.trim().length >= 10 &&
    !loading;

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const trip = await api.createCommunityTrip({
        title: title.trim(),
        destination: destination.trim(),
        start_date: startDate,
        end_date: endDate,
        max_participants: Math.max(2, Math.min(30, parseInt(maxParticipants, 10) || 6)),
        description: description.trim(),
        vibe,
      });
      router.replace({ pathname: "/community/[id]", params: { id: trip.trip_id } });
    } catch (e: any) {
      setError(e?.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root} testID="community-new">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.iconBtn} testID="close-btn">
          <Ionicons name="close" size={24} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>{t("community.new.title")}</Text>
        <View style={{ width: 32 }} />
      </SafeAreaView>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Field label={t("community.form.title")}>
            <TextInput
              testID="input-title"
              value={title}
              onChangeText={setTitle}
              placeholder={t("community.form.title.ph")}
              placeholderTextColor={colors.onSurfaceTertiary}
              style={styles.input}
              maxLength={80}
            />
          </Field>

          <Field label={t("community.form.dest")}>
            <TextInput
              testID="input-dest"
              value={destination}
              onChangeText={setDestination}
              placeholder={t("community.form.dest.ph")}
              placeholderTextColor={colors.onSurfaceTertiary}
              style={styles.input}
              autoCapitalize="words"
            />
          </Field>

          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Field label={t("community.form.start")}>
                <TextInput
                  testID="input-start"
                  value={startDate}
                  onChangeText={setStartDate}
                  placeholder="2026-06-01"
                  placeholderTextColor={colors.onSurfaceTertiary}
                  style={[styles.input, { fontFamily: fonts.mono }]}
                />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label={t("community.form.end")}>
                <TextInput
                  testID="input-end"
                  value={endDate}
                  onChangeText={setEndDate}
                  placeholder="2026-06-07"
                  placeholderTextColor={colors.onSurfaceTertiary}
                  style={[styles.input, { fontFamily: fonts.mono }]}
                />
              </Field>
            </View>
          </View>

          <Field label={t("community.form.max")}>
            <TextInput
              testID="input-max"
              value={maxParticipants}
              onChangeText={(v) => setMaxParticipants(v.replace(/[^0-9]/g, ""))}
              keyboardType="number-pad"
              style={styles.input}
              maxLength={2}
            />
          </Field>

          <Field label={t("community.form.vibe")}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
              {VIBES.map((v) => {
                const active = v === vibe;
                return (
                  <Pressable
                    key={v}
                    onPress={() => setVibe(v)}
                    style={[styles.chip, active && styles.chipActive]}
                    testID={`vibe-${v}`}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>
                      {t(`community.vibe.${v}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Field>

          <Field label={t("community.form.description")}>
            <TextInput
              testID="input-desc"
              value={description}
              onChangeText={setDescription}
              placeholder={t("community.form.description.ph")}
              placeholderTextColor={colors.onSurfaceTertiary}
              style={[styles.input, styles.textarea]}
              multiline
              maxLength={1000}
            />
          </Field>

          {error && (
            <View style={styles.errorBox}>
              <Ionicons name="warning-outline" size={16} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={{ height: 100 }} />
        </ScrollView>

        <View style={styles.stickyCta}>
          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            style={({ pressed }) => [
              styles.cta, !canSubmit && styles.ctaDisabled, pressed && canSubmit && { opacity: 0.9 },
            ]}
            testID="submit-btn"
          >
            {loading ? <ActivityIndicator color="#fff" /> : (
              <>
                <Ionicons name="paper-plane" size={16} color="#fff" />
                <Text style={styles.ctaText}>{t("community.form.submit")}</Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.md, paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  iconBtn: { padding: 8 },
  headerTitle: {
    fontFamily: fonts.displayBold, fontSize: 16, fontWeight: "800",
    color: colors.onSurface, letterSpacing: 0.3,
  },
  scroll: { padding: spacing.xl },
  field: { marginBottom: spacing.lg },
  label: {
    fontFamily: fonts.bodyBold, fontSize: 11, letterSpacing: 1.2,
    textTransform: "uppercase", color: colors.onSurfaceTertiary,
    marginBottom: spacing.sm,
  },
  input: {
    fontFamily: fonts.body, fontSize: 15, color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.md, paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  textarea: { minHeight: 110, paddingTop: 12, textAlignVertical: "top" },
  row2: { flexDirection: "row", gap: spacing.md },
  chipsRow: { gap: spacing.sm, paddingRight: spacing.md, flexShrink: 0 },
  chip: {
    height: 36, paddingHorizontal: spacing.md, justifyContent: "center",
    borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.pill,
    flexShrink: 0,
  },
  chipActive: { borderColor: colors.brandPrimary, backgroundColor: colors.brandPrimary },
  chipText: { fontFamily: fonts.bodyBold, fontSize: 13, color: colors.onSurface, fontWeight: "600" },
  chipTextActive: { color: "#fff" },
  errorBox: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#FEF2F2", borderRadius: radius.md,
    padding: spacing.md, marginTop: spacing.md,
  },
  errorText: { color: colors.error, fontFamily: fonts.body, fontSize: 13 },
  stickyCta: {
    padding: spacing.xl, paddingBottom: spacing.xxl,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  cta: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.sm, height: 56, borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary, ...shadows.card,
  },
  ctaDisabled: { backgroundColor: colors.borderStrong },
  ctaText: {
    color: "#fff", fontFamily: fonts.displayBold, fontSize: 15,
    fontWeight: "700", letterSpacing: 0.3,
  },
});
