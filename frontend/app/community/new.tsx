import React, { useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TextInput, Pressable,
  ActivityIndicator, KeyboardAvoidingView, Platform, Alert,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api, absoluteUrl } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const VIBES = ["chill", "party", "cultural", "adventure"];

type Suggestion = {
  title_suggestion: string;
  description: string;
  highlights: string[];
};

type CoverResp = {
  cover_id: string;
  cover_url: string;
};

export default function CommunityNew() {
  const { t, lang } = useI18n();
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

  // AI helper state
  const [aiHint, setAiHint] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState<Suggestion | null>(null);
  const [appliedTitle, setAppliedTitle] = useState(false);
  const [appliedDesc, setAppliedDesc] = useState(false);

  // AI cover image state
  const [coverLoading, setCoverLoading] = useState(false);
  const [cover, setCover] = useState<CoverResp | null>(null);
  const [coverApplied, setCoverApplied] = useState(true); // auto-applied by default when generated

  const canSubmit =
    title.trim().length >= 3 &&
    destination.trim().length >= 2 &&
    description.trim().length >= 10 &&
    !loading;

  const canAskAi =
    destination.trim().length >= 2 &&
    startDate.trim().length >= 8 &&
    endDate.trim().length >= 8 &&
    !aiLoading;

  const askAi = async () => {
    if (!canAskAi) {
      Alert.alert("", t("community.ai.needs.dest"));
      return;
    }
    setAiLoading(true);
    setCoverLoading(true);
    setAppliedTitle(false);
    setAppliedDesc(false);
    setCover(null);
    setCoverApplied(true);
    // Fire both AI requests in parallel — text is fast, image takes 5-15s.
    const textPromise = api.communityAssistItinerary({
      destination: destination.trim(),
      start_date: startDate.trim(),
      end_date: endDate.trim(),
      vibe,
      hint: aiHint.trim() || undefined,
      language: lang,
    }).then((r) => {
      setAiSuggestion(r);
    }).catch((e: any) => {
      Alert.alert("AI", e?.message || "Failed to generate itinerary");
    }).finally(() => {
      setAiLoading(false);
    });

    const coverPromise = api.communityAssistCover({
      destination: destination.trim(),
      vibe,
      hint: aiHint.trim() || undefined,
    }).then((r) => {
      setCover(r);
    }).catch(() => {
      // Cover is a nice-to-have — silently degrade to default fallback cover
    }).finally(() => {
      setCoverLoading(false);
    });

    await Promise.all([textPromise, coverPromise]);
  };

  const regenerateCover = async () => {
    if (!destination.trim() || coverLoading) return;
    setCoverLoading(true);
    setCover(null);
    try {
      const r = await api.communityAssistCover({
        destination: destination.trim(),
        vibe,
        hint: aiHint.trim() || undefined,
      });
      setCover(r);
      setCoverApplied(true);
    } catch (e: any) {
      Alert.alert("AI", e?.message || "Failed to generate cover");
    } finally {
      setCoverLoading(false);
    }
  };

  const applyTitle = () => {
    if (!aiSuggestion?.title_suggestion) return;
    setTitle(aiSuggestion.title_suggestion);
    setAppliedTitle(true);
  };
  const applyDescription = () => {
    if (!aiSuggestion) return;
    let body = aiSuggestion.description || "";
    if (aiSuggestion.highlights?.length) {
      body += "\n\n" + aiSuggestion.highlights.map((h) => `• ${h}`).join("\n");
    }
    setDescription(body.trim());
    setAppliedDesc(true);
  };
  const applyAll = () => {
    applyTitle();
    applyDescription();
  };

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
        // Include the AI-generated cover if the user kept it applied
        cover_image_url: coverApplied && cover?.cover_url
          ? absoluteUrl(cover.cover_url)
          : undefined,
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

          {/* AI Helper */}
          <View style={styles.aiCard} testID="ai-card">
            <View style={styles.aiHeader}>
              <View style={styles.aiSparkle}>
                <Ionicons name="sparkles" size={14} color={colors.onBrandSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.aiTitle}>{t("community.ai.title")}</Text>
                <Text style={styles.aiSubtitle}>{t("community.ai.sub")}</Text>
              </View>
            </View>

            <TextInput
              testID="ai-hint"
              value={aiHint}
              onChangeText={setAiHint}
              placeholder={t("community.ai.hint.ph")}
              placeholderTextColor={colors.onSurfaceTertiary}
              style={[styles.input, { backgroundColor: "#fff", marginTop: spacing.md }]}
              maxLength={180}
            />

            <Pressable
              onPress={askAi}
              disabled={!canAskAi}
              testID="ai-generate"
              style={({ pressed }) => [
                styles.aiCta,
                !canAskAi && styles.aiCtaDisabled,
                pressed && canAskAi && { opacity: 0.9 },
              ]}
            >
              {aiLoading ? (
                <>
                  <ActivityIndicator size="small" color={colors.onBrandSecondary} />
                  <Text style={styles.aiCtaText}>{t("community.ai.thinking")}</Text>
                </>
              ) : (
                <>
                  <Ionicons name="sparkles" size={14} color={colors.onBrandSecondary} />
                  <Text style={styles.aiCtaText}>
                    {aiSuggestion ? t("community.ai.retry") : t("community.ai.cta")}
                  </Text>
                </>
              )}
            </Pressable>

            {aiSuggestion && (
              <View style={styles.aiOut} testID="ai-suggestion">
                <View style={styles.aiOutBlock}>
                  <View style={styles.aiOutHead}>
                    <Text style={styles.aiOutLabel}>{t("community.ai.title.label")}</Text>
                    <Pressable
                      onPress={applyTitle}
                      hitSlop={8}
                      testID="apply-title"
                      style={styles.applyPill}
                    >
                      <Text style={styles.applyPillText}>
                        {appliedTitle ? t("community.ai.applied") : t("community.ai.apply")}
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={styles.aiOutText}>{aiSuggestion.title_suggestion}</Text>
                </View>

                <View style={styles.aiOutBlock}>
                  <View style={styles.aiOutHead}>
                    <Text style={styles.aiOutLabel}>{t("community.ai.desc.label")}</Text>
                    <Pressable
                      onPress={applyDescription}
                      hitSlop={8}
                      testID="apply-desc"
                      style={styles.applyPill}
                    >
                      <Text style={styles.applyPillText}>
                        {appliedDesc ? t("community.ai.applied") : t("community.ai.apply")}
                      </Text>
                    </Pressable>
                  </View>
                  <Text style={styles.aiOutText}>{aiSuggestion.description}</Text>
                </View>

                {aiSuggestion.highlights?.length ? (
                  <View style={styles.aiOutBlock}>
                    <View style={styles.aiOutHead}>
                      <Text style={styles.aiOutLabel}>{t("community.ai.highlights.label")}</Text>
                    </View>
                    <View style={{ gap: 4 }}>
                      {aiSuggestion.highlights.map((h, i) => (
                        <View key={i} style={styles.hlRow}>
                          <View style={styles.hlDot} />
                          <Text style={styles.hlText}>{h}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                <Pressable
                  onPress={applyAll}
                  testID="apply-all"
                  style={({ pressed }) => [
                    styles.applyAll, pressed && { opacity: 0.85 },
                  ]}
                >
                  <Ionicons name="checkmark-done" size={14} color="#fff" />
                  <Text style={styles.applyAllText}>{t("community.ai.apply.all")}</Text>
                </Pressable>
              </View>
            )}

            {/* Cover image preview */}
            {(coverLoading || cover) && (
              <View style={styles.coverBlock} testID="ai-cover-block">
                <View style={styles.coverHeaderRow}>
                  <Text style={styles.aiOutLabel}>{t("community.ai.cover.label")}</Text>
                  {cover && (
                    <View style={styles.coverActions}>
                      <Pressable
                        onPress={() => setCoverApplied((v) => !v)}
                        style={styles.coverToggle}
                        hitSlop={8}
                        testID="ai-cover-toggle"
                      >
                        <Ionicons
                          name={coverApplied ? "checkbox" : "square-outline"}
                          size={16}
                          color={coverApplied ? colors.brandSecondary : colors.onSurfaceTertiary}
                        />
                        <Text style={styles.coverToggleText}>
                          {coverApplied ? t("community.ai.cover.applied") : t("community.ai.cover.use")}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={regenerateCover}
                        hitSlop={8}
                        disabled={coverLoading}
                        style={styles.coverRegenBtn}
                        testID="ai-cover-regen"
                      >
                        <Ionicons name="refresh" size={12} color={colors.onBrandSecondary} />
                        <Text style={styles.coverRegenText}>{t("community.ai.cover.regen")}</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
                <View style={styles.coverImageWrap}>
                  {coverLoading || !cover ? (
                    <View style={styles.coverLoading}>
                      <ActivityIndicator size="small" color="#fff" />
                      <Text style={styles.coverLoadingText}>{t("community.ai.cover.loading")}</Text>
                    </View>
                  ) : (
                    <>
                      <Image
                        source={{ uri: absoluteUrl(cover.cover_url) }}
                        style={StyleSheet.absoluteFillObject}
                        contentFit="cover"
                        transition={150}
                      />
                      <LinearGradient
                        pointerEvents="none"
                        colors={["rgba(11,17,32,0)", "rgba(11,17,32,0.55)"]}
                        style={StyleSheet.absoluteFillObject}
                      />
                      <View style={styles.coverBadge}>
                        <Ionicons name="sparkles" size={10} color={colors.onBrandSecondary} />
                        <Text style={styles.coverBadgeText}>AI</Text>
                      </View>
                    </>
                  )}
                </View>
              </View>
            )}
          </View>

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

  // AI helper card
  aiCard: {
    backgroundColor: colors.brandTertiary,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    borderWidth: 1, borderColor: "rgba(15, 61, 30, 0.12)",
    ...shadows.soft,
  },
  aiHeader: {
    flexDirection: "row", alignItems: "center", gap: 10,
  },
  aiSparkle: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: colors.brandSecondary,
    alignItems: "center", justifyContent: "center",
  },
  aiTitle: {
    fontFamily: fonts.displayBold, fontWeight: "800",
    color: colors.onBrandTertiary, fontSize: 14, letterSpacing: 0.2,
  },
  aiSubtitle: {
    fontFamily: fonts.body, fontSize: 12,
    color: "rgba(15, 61, 30, 0.72)",
    marginTop: 2,
  },
  aiCta: {
    marginTop: spacing.md,
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, height: 42, borderRadius: radius.pill,
    backgroundColor: colors.brandSecondary,
    borderWidth: 1, borderColor: "rgba(15,61,30,0.18)",
  },
  aiCtaDisabled: {
    backgroundColor: colors.border,
    borderColor: colors.border,
  },
  aiCtaText: {
    fontFamily: fonts.displayBold, fontWeight: "700",
    color: colors.onBrandSecondary,
    letterSpacing: 0.4, fontSize: 13,
  },
  aiOut: { marginTop: spacing.md, gap: spacing.md },
  aiOutBlock: {
    backgroundColor: "#fff",
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1, borderColor: colors.border,
  },
  aiOutHead: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginBottom: 6,
  },
  aiOutLabel: {
    fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.4,
    color: colors.brandPrimary, fontWeight: "700",
  },
  aiOutText: {
    fontFamily: fonts.body, fontSize: 14,
    color: colors.onSurface, lineHeight: 20,
  },
  applyPill: {
    paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSecondary,
  },
  applyPillText: {
    fontFamily: fonts.bodyBold, fontSize: 11,
    color: colors.onBrandSecondary, fontWeight: "800",
  },
  hlRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  hlDot: {
    width: 5, height: 5, borderRadius: 3,
    backgroundColor: colors.brandPrimary, marginTop: 8,
  },
  hlText: {
    fontFamily: fonts.body, fontSize: 13,
    color: colors.onSurface, lineHeight: 19, flex: 1,
  },
  applyAll: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, height: 38, borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
  },
  applyAllText: {
    fontFamily: fonts.displayBold, fontWeight: "800",
    color: "#fff", fontSize: 12, letterSpacing: 0.4,
  },

  // AI Cover block
  coverBlock: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  coverHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
  },
  coverActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  coverToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  coverToggleText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    fontWeight: "700",
    color: colors.onSurface,
    letterSpacing: 0.2,
  },
  coverRegenBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSecondary,
  },
  coverRegenText: {
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    fontWeight: "800",
    color: colors.onBrandSecondary,
    letterSpacing: 0.3,
  },
  coverImageWrap: {
    height: 170,
    borderRadius: radius.md,
    overflow: "hidden",
    backgroundColor: colors.surfaceInverse,
    borderWidth: 1,
    borderColor: colors.border,
    position: "relative",
  },
  coverLoading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  coverLoadingText: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1.4,
    color: "#fff",
  },
  coverBadge: {
    position: "absolute",
    top: spacing.sm,
    right: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.brandSecondary,
  },
  coverBadgeText: {
    fontFamily: fonts.mono,
    fontSize: 9,
    fontWeight: "800",
    color: colors.onBrandSecondary,
    letterSpacing: 1.4,
  },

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
