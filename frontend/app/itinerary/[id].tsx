import React, { useEffect, useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Linking,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import BoardingPassCard from "@/src/components/BoardingPassCard";
import { useI18n } from "@/src/i18n";
import { useCurrency } from "@/src/contexts/CurrencyContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { shareTrip } from "@/src/utils/shareTrip";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const CATEGORY_ICONS: Record<string, any> = {
  food: "restaurant-outline",
  culture: "library-outline",
  nightlife: "wine-outline",
  nature: "leaf-outline",
  transport: "train-outline",
  stay: "bed-outline",
  shopping: "bag-outline",
  activity: "walk-outline",
  history: "book-outline",
  art: "color-palette-outline",
  adventure: "compass-outline",
  tour: "ticket-outline",
  transfer: "car-outline",
};

const PARTNER_COLORS: Record<string, string> = {
  "Booking.com": "#003580",
  "Expedia": "#FDB714",
  "Skyscanner": "#0770E3",
  "GetYourGuide": "#FF5533",
  "FlixBus": "#73D700",
  "GoOpti": "#00A9E0",
  "Tripadvisor": "#00AF87",
  "Amazon": "#FF9900",
  "Revolut": "#0075EB",
  "Saily": "#4C3FC0",
  "NordVPN": "#4687FF",
};

function openUrl(url?: string | null) {
  if (!url) return;
  Linking.openURL(url).catch(() => {});
}

export default function ItineraryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useI18n();
  const { formatPrice } = useCurrency();
  const { translate } = useAutoTranslate();
  const [itin, setItin] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [refineMessage, setRefineMessage] = useState("");
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!id) return;
    api
      .getItinerary(String(id))
      .then((d) => {
        setItin(d);
        setSaved(!!d.saved);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  const toggleSave = async () => {
    if (!itin) return;
    setSaving(true);
    try {
      if (saved) {
        await api.unsave(itin.itinerary_id);
        setSaved(false);
      } else {
        await api.save(itin.itinerary_id);
        setSaved(true);
      }
    } catch (e) {
      console.warn("Save failed", e);
    } finally {
      setSaving(false);
    }
  };

  const submitRefine = async () => {
    if (!itin || refining) return;
    const msg = refineMessage.trim();
    if (msg.length < 2) return;
    setRefineError(null);
    setRefining(true);
    try {
      const updated = await api.refineItinerary(itin.itinerary_id, msg);
      setItin(updated);
      setRefineMessage("");
      // Scroll to top so user sees the updated summary/days
      setTimeout(() => scrollRef.current?.scrollTo({ y: 0, animated: true }), 200);
    } catch (e: any) {
      setRefineError(e?.message || "AI update failed");
    } finally {
      setRefining(false);
    }
  };

  if (loading || !itin) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={colors.brandSecondary} />
        <Text style={styles.loadingText}>{t("gen.loading")}</Text>
      </View>
    );
  }

  const essentials = itin.essentials || [];
  const chatHistory = itin.chat_history || [];

  return (
    <View style={styles.root} testID="itinerary-detail">
      <SafeAreaView edges={["top"]} style={styles.headerBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.iconBtn}
          testID="back-button"
        >
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <Text style={styles.headerTitle}>{t("itin.header")}</Text>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() =>
              shareTrip({
                emoji: "🗺️",
                title: `${itin.destination} · ${itin.duration_days} ${itin.duration_days === 1 ? "day" : "days"}`,
                subtitle: `${itin.origin_code || ""} → ${itin.destination_code || ""} · ${itin.budget?.toUpperCase?.() || ""}${
                  itin.total_estimated_cost_eur ? ` · €${Math.round(itin.total_estimated_cost_eur)}` : ""
                }`,
                path: `/itinerary/${itin.itinerary_id}`,
              })
            }
            hitSlop={12}
            style={styles.iconBtn}
            testID="share-button"
          >
            <Ionicons name="share-outline" size={22} color={colors.onSurface} />
          </Pressable>
          <Pressable
            onPress={toggleSave}
            disabled={saving}
            style={styles.iconBtn}
            testID="save-button"
          >
            <Ionicons
              name={saved ? "bookmark" : "bookmark-outline"}
              size={22}
              color={saved ? colors.brandSecondary : colors.onSurface}
            />
          </Pressable>
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        <BoardingPassCard
          originCode={itin.origin_code}
          destinationCode={itin.destination_code}
          destination={itin.destination}
          duration={itin.duration_days}
          budgetTier={itin.budget}
          totalCost={itin.total_estimated_cost_eur}
          flightNumber={"WF-" + itin.itinerary_id.slice(-4).toUpperCase()}
        />

        {itin.summary ? (
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>{t("itin.summary")}</Text>
            <Text style={styles.summaryText}>{translate(itin.summary)}</Text>
          </View>
        ) : null}

        {/* Trip Essentials */}
        {essentials.length > 0 && (
          <View style={styles.essentialsBlock}>
            <View style={styles.essentialsHead}>
              <Text style={styles.essentialsTitle}>{t("itin.essentials")}</Text>
              <Text style={styles.essentialsSub}>{t("itin.essentials.sub")}</Text>
            </View>
            {essentials.map((e: any, i: number) => (
              <Pressable
                key={i}
                onPress={() => openUrl(e.affiliate_url)}
                style={({ pressed }) => [styles.essentialCard, pressed && { opacity: 0.85 }]}
                testID={`essential-${e.kind}`}
              >
                <View style={[styles.essentialIcon, { backgroundColor: PARTNER_COLORS[e.partner] || colors.brandPrimary }]}>
                  <Ionicons name={e.icon} size={20} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.essentialName}>{translate(e.name)}</Text>
                  <Text style={styles.essentialSubtitle}>{translate(e.subtitle)}</Text>
                  <View style={styles.essentialPartner}>
                    <Text style={styles.essentialPartnerText}>{e.partner}</Text>
                  </View>
                </View>
                <View style={styles.essentialCta}>
                  <Text style={styles.essentialCtaText}>{t("itin.book")}</Text>
                  <Ionicons name="arrow-forward" size={14} color={colors.onSurface} />
                </View>
              </Pressable>
            ))}
          </View>
        )}

        {/* Day-by-day */}
        {itin.days.map((day: any, dIdx: number) => (
          <View key={day.day} style={styles.dayBlock}>
            <View style={styles.dayHeader}>
              <View style={styles.dayBadge}>
                <Text style={styles.dayBadgeText}>{t("itin.day")} {day.day}</Text>
              </View>
              <Text style={styles.dayTitle}>{translate(day.title)}</Text>
            </View>

            <View style={styles.timeline}>
              {day.activities.map((act: any, i: number) => {
                const isFirst = dIdx === 0 && i === 0;
                const iconName = CATEGORY_ICONS[act.category] || "location-outline";
                const hasLink = !!act.affiliate_url;
                return (
                  <View key={i} style={styles.activityRow}>
                    <View style={styles.nodeCol}>
                      <View
                        style={[
                          styles.node,
                          isFirst && { backgroundColor: colors.brandSecondary, borderColor: colors.brandSecondary },
                        ]}
                      />
                      {i !== day.activities.length - 1 && <View style={styles.dashedVert} />}
                    </View>

                    <Pressable
                      onPress={() => hasLink && openUrl(act.affiliate_url)}
                      disabled={!hasLink}
                      style={({ pressed }) => [
                        styles.activityCard,
                        pressed && hasLink && { opacity: 0.88 },
                      ]}
                      testID={`activity-${day.day}-${i}`}
                    >
                      <View style={styles.actHeader}>
                        <Text style={styles.actTime}>{act.time}</Text>
                        <View style={styles.actCategoryChip}>
                          <Ionicons name={iconName} size={11} color={colors.onSurfaceTertiary} />
                          <Text style={styles.actCategoryText}>
                            {act.category?.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.actTitle}>{translate(act.title)}</Text>
                      <Text style={styles.actDesc}>{translate(act.description)}</Text>
                      <View style={styles.actFooter}>
                        {act.location ? (
                          <View style={styles.actLoc}>
                            <Ionicons name="location" size={12} color={colors.onSurfaceTertiary} />
                            <Text style={styles.actLocText}>{translate(act.location)}</Text>
                          </View>
                        ) : (
                          <View />
                        )}
                        {act.estimated_cost_eur !== undefined && (
                          <Text style={styles.actCost}>{formatPrice(act.estimated_cost_eur)}</Text>
                        )}
                      </View>

                      {act.partner ? (
                        <View style={[styles.actPartner, { borderColor: PARTNER_COLORS[act.partner] || colors.brandPrimary }]}>
                          <View style={[styles.actPartnerDot, { backgroundColor: PARTNER_COLORS[act.partner] || colors.brandPrimary }]} />
                          <Text style={styles.actPartnerText}>
                            {t("itin.book")} · {act.partner}
                          </Text>
                          <Ionicons name="open-outline" size={12} color={colors.onSurfaceTertiary} />
                        </View>
                      ) : null}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        ))}

        <View style={styles.footerNote}>
          <Ionicons name="sparkles" size={14} color={colors.brandSecondary} />
          <Text style={styles.footerText}>{t("itin.footer")}</Text>
        </View>

        {chatHistory.length > 0 && (
          <View style={styles.chatHistoryBlock}>
            <Text style={styles.chatHistoryLabel}>
              {t("itin.refine.title").toUpperCase()} · {chatHistory.length / 2}
            </Text>
            {chatHistory.map((m: any, i: number) => (
              <View
                key={i}
                style={[
                  styles.chatBubble,
                  m.role === "user" ? styles.chatBubbleUser : styles.chatBubbleAi,
                ]}
              >
                {m.role === "assistant" && (
                  <Ionicons name="sparkles" size={12} color={colors.brandSecondary} style={{ marginRight: 6 }} />
                )}
                <Text style={[
                  styles.chatBubbleText,
                  m.role === "user" ? styles.chatBubbleTextUser : styles.chatBubbleTextAi,
                ]}>
                  {m.content}
                </Text>
              </View>
            ))}
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

        {/* Sticky AI refine bar */}
        <View style={styles.refineBarWrap}>
          {refineError && (
            <View style={styles.refineErrorBox}>
              <Ionicons name="warning-outline" size={12} color={colors.error} />
              <Text style={styles.refineErrorText}>{refineError}</Text>
            </View>
          )}
          <View style={styles.refineBar}>
            <View style={styles.refineIcon}>
              <Ionicons name="sparkles" size={16} color={colors.brandSecondary} />
            </View>
            <TextInput
              value={refineMessage}
              onChangeText={setRefineMessage}
              placeholder={t("itin.refine.ph")}
              placeholderTextColor={colors.onSurfaceTertiary}
              style={styles.refineInput}
              editable={!refining}
              multiline
              maxLength={500}
              testID="refine-input"
              onSubmitEditing={submitRefine}
              blurOnSubmit
            />
            <Pressable
              onPress={submitRefine}
              disabled={refining || refineMessage.trim().length < 2}
              style={({ pressed }) => [
                styles.refineSendBtn,
                (refining || refineMessage.trim().length < 2) && styles.refineSendBtnDisabled,
                pressed && { opacity: 0.85 },
              ]}
              testID="refine-send"
            >
              {refining ? (
                <ActivityIndicator size="small" color={colors.onBrandSecondary} />
              ) : (
                <Ionicons name="arrow-up" size={18} color={colors.onBrandSecondary} />
              )}
            </Pressable>
          </View>
          {refining && (
            <Text style={styles.refineThinking}>{t("itin.refine.thinking")}</Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  loadingRoot: {
    flex: 1,
    backgroundColor: colors.surfaceInverse,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  loadingText: {
    color: colors.brandSecondary,
    fontFamily: fonts.mono,
    fontSize: 12,
    letterSpacing: 2,
  },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  iconBtn: { padding: 8 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 2 },
  headerTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
    letterSpacing: 0.3,
  },
  scroll: { padding: spacing.xl },
  summaryBox: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    backgroundColor: colors.surfaceInverse,
    borderRadius: radius.lg,
  },
  summaryLabel: {
    color: colors.brandSecondary,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 2,
    marginBottom: 6,
  },
  summaryText: {
    color: "#fff",
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },

  // Essentials
  essentialsBlock: { marginTop: spacing.xxl },
  essentialsHead: { marginBottom: spacing.md },
  essentialsTitle: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
    color: colors.brandSecondary,
    marginBottom: 4,
  },
  essentialsSub: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.onSurfaceTertiary,
  },
  essentialCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    ...shadows.soft,
  },
  essentialIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  essentialName: {
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
  },
  essentialSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
  },
  essentialPartner: {
    alignSelf: "flex-start",
    marginTop: 6,
    backgroundColor: colors.surfaceTertiary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  essentialPartnerText: {
    fontFamily: fonts.mono,
    fontSize: 9,
    letterSpacing: 1,
    color: colors.onSurfaceTertiary,
  },
  essentialCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    backgroundColor: colors.brandSecondary,
    borderRadius: radius.pill,
  },
  essentialCtaText: {
    fontFamily: fonts.displayBold,
    fontSize: 11,
    fontWeight: "800",
    color: colors.onBrandSecondary,
    letterSpacing: 0.5,
  },

  // Days
  dayBlock: { marginTop: spacing.xxl },
  dayHeader: { marginBottom: spacing.md },
  dayBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.sm,
    marginBottom: 8,
  },
  dayBadgeText: {
    fontFamily: fonts.displayBold,
    fontSize: 11,
    fontWeight: "800",
    color: colors.onBrandSecondary,
    letterSpacing: 1.5,
  },
  dayTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 20,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  timeline: { marginTop: spacing.sm },
  activityRow: { flexDirection: "row" },
  nodeCol: {
    width: 24,
    alignItems: "center",
    paddingTop: spacing.md,
  },
  node: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.brandPrimary,
    zIndex: 1,
  },
  dashedVert: {
    flex: 1,
    width: 0,
    borderLeftWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
    marginTop: 4,
  },
  activityCard: {
    flex: 1,
    marginLeft: spacing.sm,
    marginBottom: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    ...shadows.soft,
  },
  actHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  actTime: {
    fontFamily: fonts.mono,
    fontSize: 12,
    color: colors.brandPrimary,
    letterSpacing: 1,
    fontWeight: "700",
  },
  actCategoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.surfaceTertiary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  actCategoryText: {
    fontFamily: fonts.mono,
    fontSize: 9,
    color: colors.onSurfaceTertiary,
    letterSpacing: 1.2,
  },
  actTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
    marginBottom: 4,
  },
  actDesc: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.onSurfaceSecondary,
    lineHeight: 18,
  },
  actFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.sm,
  },
  actLoc: { flexDirection: "row", alignItems: "center", gap: 4, flex: 1 },
  actLocText: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.onSurfaceTertiary,
  },
  actCost: {
    fontFamily: fonts.displayBold,
    fontSize: 14,
    fontWeight: "800",
    color: colors.brandPrimary,
  },
  actPartner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    borderStyle: "dashed",
  },
  actPartnerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  actPartnerText: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 11,
    color: colors.onSurfaceSecondary,
    letterSpacing: 0.3,
    fontWeight: "700",
  },
  footerNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: spacing.xl,
  },
  footerText: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.onSurfaceTertiary,
    letterSpacing: 1,
    textAlign: "center",
  },

  // Chat history
  chatHistoryBlock: {
    marginTop: spacing.xxl,
    padding: spacing.md,
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.lg,
  },
  chatHistoryLabel: {
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.6,
    color: colors.brandSecondary,
    marginBottom: spacing.sm,
  },
  chatBubble: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
  },
  chatBubbleUser: {
    backgroundColor: colors.brandPrimary,
    alignSelf: "flex-end",
    maxWidth: "88%",
  },
  chatBubbleAi: {
    backgroundColor: colors.surfaceSecondary,
    alignSelf: "flex-start",
    maxWidth: "88%",
    borderWidth: 1,
    borderColor: colors.brandTertiary,
  },
  chatBubbleText: {
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    flexShrink: 1,
  },
  chatBubbleTextUser: { color: "#fff" },
  chatBubbleTextAi: { color: colors.onSurface },

  // Refine bar
  refineBarWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: Platform.OS === "ios" ? 28 : spacing.md,
  },
  refineBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  refineIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  refineInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.onSurface,
    minHeight: 32,
    maxHeight: 100,
    paddingTop: 6,
    paddingBottom: 6,
    paddingHorizontal: 4,
  },
  refineSendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brandSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  refineSendBtnDisabled: {
    backgroundColor: colors.borderStrong,
  },
  refineThinking: {
    fontFamily: fonts.mono,
    fontSize: 10.5,
    color: colors.brandSecondary,
    marginTop: 6,
    letterSpacing: 0.6,
    textAlign: "center",
  },
  refineErrorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FEF2F2",
    borderRadius: radius.sm,
    padding: 6,
    marginBottom: 6,
  },
  refineErrorText: {
    color: colors.error,
    fontFamily: fonts.body,
    fontSize: 12,
    flex: 1,
  },
});
