import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import BoardingPassCard from "@/src/components/BoardingPassCard";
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
};

export default function ItineraryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [itin, setItin] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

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

  if (loading || !itin) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={colors.brandSecondary} />
        <Text style={styles.loadingText}>Calculating route…</Text>
      </View>
    );
  }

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
        <Text style={styles.headerTitle}>Flight plan</Text>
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
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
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
            <Text style={styles.summaryLabel}>YOUR TRIP</Text>
            <Text style={styles.summaryText}>{itin.summary}</Text>
          </View>
        ) : null}

        {itin.days.map((day: any, dIdx: number) => (
          <View key={day.day} style={styles.dayBlock}>
            <View style={styles.dayHeader}>
              <View style={styles.dayBadge}>
                <Text style={styles.dayBadgeText}>DAY {day.day}</Text>
              </View>
              <Text style={styles.dayTitle}>{day.title}</Text>
            </View>

            <View style={styles.timeline}>
              {day.activities.map((act: any, i: number) => {
                const isFirst = dIdx === 0 && i === 0;
                const iconName = CATEGORY_ICONS[act.category] || "location-outline";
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

                    <View style={styles.activityCard}>
                      <View style={styles.actHeader}>
                        <Text style={styles.actTime}>{act.time}</Text>
                        <View style={styles.actCategoryChip}>
                          <Ionicons name={iconName} size={11} color={colors.onSurfaceTertiary} />
                          <Text style={styles.actCategoryText}>
                            {act.category?.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.actTitle}>{act.title}</Text>
                      <Text style={styles.actDesc}>{act.description}</Text>
                      <View style={styles.actFooter}>
                        {act.location ? (
                          <View style={styles.actLoc}>
                            <Ionicons name="location" size={12} color={colors.onSurfaceTertiary} />
                            <Text style={styles.actLocText}>{act.location}</Text>
                          </View>
                        ) : (
                          <View />
                        )}
                        {act.estimated_cost_eur !== undefined && (
                          <Text style={styles.actCost}>€{Math.round(act.estimated_cost_eur)}</Text>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ))}

        <View style={styles.footerNote}>
          <Ionicons name="sparkles" size={14} color={colors.brandSecondary} />
          <Text style={styles.footerText}>
            AI-generated with Gemini · Prices are estimates
          </Text>
        </View>

        <View style={{ height: 80 }} />
      </ScrollView>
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
  },
});
