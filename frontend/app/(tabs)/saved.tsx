import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import BoardingPassCard from "@/src/components/BoardingPassCard";
import { colors, spacing, fonts, radius } from "@/src/theme/tokens";

export default function Saved() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const router = useRouter();
  const { t } = useI18n();

  const load = useCallback(async () => {
    try {
      const r = await api.listMine();
      setItems(r.itineraries);
    } catch (e) {
      console.warn("Saved load failed", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  return (
    <View style={styles.root} testID="saved-screen">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Text style={styles.kicker}>{t("saved.kicker")}</Text>
        <Text style={styles.title}>{t("saved.title")}</Text>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.brandPrimary}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 60 }} />
        ) : items.length === 0 ? (
          <View style={styles.empty} testID="saved-empty">
            <View style={styles.emptyIcon}>
              <Ionicons name="airplane-outline" size={48} color={colors.brandSecondary} />
            </View>
            <Text style={styles.emptyTitle}>{t("saved.empty.title")}</Text>
            <Text style={styles.emptyText}>
              {t("saved.empty.text")}
            </Text>
            <Pressable
              style={styles.emptyCta}
              onPress={() => router.push("/(tabs)/generate")}
              testID="empty-generate-cta"
            >
              <Ionicons name="sparkles" size={16} color="#fff" />
              <Text style={styles.emptyCtaText}>{t("saved.empty.cta")}</Text>
            </Pressable>
          </View>
        ) : (
          items.map((it) => (
            <Pressable
              key={it.itinerary_id}
              onPress={() =>
                router.push({ pathname: "/itinerary/[id]", params: { id: it.itinerary_id } })
              }
              style={styles.itemWrap}
              testID={`saved-${it.itinerary_id}`}
            >
              <BoardingPassCard
                originCode={it.origin_code}
                destinationCode={it.destination_code}
                destination={it.destination}
                duration={it.duration_days}
                budgetTier={it.budget}
                totalCost={it.total_estimated_cost_eur}
                flightNumber={"WF-" + it.itinerary_id.slice(-4).toUpperCase()}
              />
            </Pressable>
          ))
        )}
        <View style={{ height: 120 }} />
      </ScrollView>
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
    letterSpacing: -0.6,
  },
  scroll: { padding: spacing.xl, paddingBottom: spacing.xxxl },
  itemWrap: { marginBottom: spacing.lg },
  empty: { alignItems: "center", paddingTop: 60, paddingHorizontal: spacing.lg },
  emptyIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.surfaceTertiary,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 20,
    fontWeight: "800",
    color: colors.onSurface,
    marginBottom: spacing.sm,
  },
  emptyText: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.onSurfaceTertiary,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: spacing.xl,
  },
  emptyCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: radius.pill,
  },
  emptyCtaText: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 14,
    fontWeight: "700",
  },
});
