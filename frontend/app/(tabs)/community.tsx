import React, { useCallback, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useUnread } from "@/src/contexts/UnreadContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const VIBE_COLORS: Record<string, string> = {
  chill: "#10B981",
  party: "#EC4899",
  cultural: "#8B5CF6",
  adventure: "#F59E0B",
};

export default function Community() {
  const { t } = useI18n();
  const router = useRouter();
  const { unreadByTrip } = useUnread();
  const { translate } = useAutoTranslate();
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.listCommunityTrips();
      setTrips(r.trips);
    } catch (e) {
      console.warn("Community load failed", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  return (
    <View style={styles.root} testID="community-screen">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{t("community.title").toUpperCase()}</Text>
            <Text style={styles.title}>{t("community.subtitle")}</Text>
          </View>
          <Pressable
            style={styles.createBtn}
            onPress={() => router.push("/community/new")}
            testID="community-create-btn"
          >
            <Ionicons name="add" size={22} color={colors.onBrandSecondary} />
          </Pressable>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); load(); }}
            tintColor={colors.brandPrimary}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 60 }} />
        ) : trips.length === 0 ? (
          <View style={styles.empty} testID="community-empty">
            <View style={styles.emptyIcon}>
              <Ionicons name="people-outline" size={44} color={colors.brandSecondary} />
            </View>
            <Text style={styles.emptyTitle}>{t("community.empty.title")}</Text>
            <Text style={styles.emptyText}>{t("community.empty.text")}</Text>
            <Pressable style={styles.emptyCta} onPress={() => router.push("/community/new")}>
              <Ionicons name="add" size={16} color="#fff" />
              <Text style={styles.emptyCtaText}>{t("community.create")}</Text>
            </Pressable>
          </View>
        ) : (
          trips.map((trip) => {
            const vibeColor = VIBE_COLORS[trip.vibe] || colors.brandSecondary;
            const isFull = trip.spots_left === 0;
            const unread = unreadByTrip[trip.trip_id] || 0;
            return (
              <Pressable
                key={trip.trip_id}
                onPress={() => router.push({ pathname: "/community/[id]", params: { id: trip.trip_id } })}
                style={({ pressed }) => [styles.card, pressed && { opacity: 0.94 }]}
                testID={`community-trip-${trip.trip_id}`}
              >
                <View style={styles.cardImageWrap}>
                  <Image source={{ uri: trip.cover_image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
                  <LinearGradient
                    colors={["rgba(11,17,32,0)", "rgba(11,17,32,0.85)"]}
                    style={StyleSheet.absoluteFillObject}
                  />
                  {trip.vibe && (
                    <View style={[styles.vibePill, { backgroundColor: vibeColor }]}>
                      <Text style={styles.vibeText}>{trip.vibe.toUpperCase()}</Text>
                    </View>
                  )}
                  {unread > 0 && (
                    <View style={styles.unreadPill} testID={`unread-${trip.trip_id}`}>
                      <Ionicons name="chatbubble-ellipses" size={11} color="#fff" />
                      <Text style={styles.unreadPillText}>{unread > 99 ? "99+" : unread}</Text>
                    </View>
                  )}
                  <View style={styles.imageFooter}>
                    <Text style={styles.dest}>{translate(trip.destination).toUpperCase()}</Text>
                    <Text style={styles.cardTitle}>{translate(trip.title)}</Text>
                  </View>
                </View>

                <View style={styles.cardBody}>
                  <View style={styles.creatorRow}>
                    {trip.creator_picture ? (
                      <Image source={{ uri: trip.creator_picture }} style={styles.creatorAvatar} contentFit="cover" />
                    ) : (
                      <View style={styles.creatorAvatarFallback}>
                        <Text style={styles.creatorInitial}>{trip.creator_name?.[0]?.toUpperCase() || "?"}</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.creatorLabel}>{t("community.by")}</Text>
                      <Text style={styles.creatorName}>{trip.creator_name}</Text>
                    </View>
                    <View style={styles.dateChip}>
                      <Text style={styles.dateChipText}>{trip.start_date.slice(5)}</Text>
                      <Text style={styles.dateChipDivider}>→</Text>
                      <Text style={styles.dateChipText}>{trip.end_date.slice(5)}</Text>
                    </View>
                  </View>

                  <View style={styles.spotsRow}>
                    {/* Participants avatars stack */}
                    <View style={styles.avatarsStack}>
                      {trip.participants.slice(0, 4).map((p: any, i: number) => (
                        <View key={p.user_id} style={[styles.stackAvatar, { marginLeft: i === 0 ? 0 : -10 }]}>
                          {p.picture ? (
                            <Image source={{ uri: p.picture }} style={styles.stackAvatarImg} contentFit="cover" />
                          ) : (
                            <Text style={styles.stackAvatarInitial}>{p.name?.[0]?.toUpperCase() || "?"}</Text>
                          )}
                        </View>
                      ))}
                      {trip.participants.length > 4 && (
                        <View style={[styles.stackAvatar, { marginLeft: -10, backgroundColor: colors.brandPrimary }]}>
                          <Text style={styles.stackAvatarPlus}>+{trip.participants.length - 4}</Text>
                        </View>
                      )}
                    </View>
                    <View style={[styles.spotsBadge, isFull && styles.spotsBadgeFull]}>
                      <Text style={[styles.spotsText, isFull && styles.spotsTextFull]}>
                        {isFull ? t("community.full") : t("community.spots", { n: trip.spots_left })}
                      </Text>
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })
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
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerRow: { flexDirection: "row", alignItems: "flex-end", paddingTop: spacing.sm },
  kicker: {
    fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2,
    color: colors.brandSecondary, marginBottom: 6,
  },
  title: {
    fontFamily: fonts.displayBold, fontSize: 22, fontWeight: "800",
    color: colors.onSurface, letterSpacing: -0.4, lineHeight: 26,
  },
  createBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.brandSecondary,
    alignItems: "center", justifyContent: "center",
    marginLeft: spacing.md,
  },
  scroll: { padding: spacing.xl },

  empty: { alignItems: "center", paddingTop: 60, paddingHorizontal: spacing.lg },
  emptyIcon: {
    width: 88, height: 88, borderRadius: 44,
    backgroundColor: colors.surfaceTertiary,
    alignItems: "center", justifyContent: "center",
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    fontFamily: fonts.displayBold, fontSize: 20, fontWeight: "800",
    color: colors.onSurface, marginBottom: spacing.sm,
  },
  emptyText: {
    fontFamily: fonts.body, fontSize: 14, color: colors.onSurfaceTertiary,
    textAlign: "center", lineHeight: 20, marginBottom: spacing.xl,
  },
  emptyCta: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.lg, paddingVertical: 14,
    borderRadius: radius.pill,
  },
  emptyCtaText: { color: "#fff", fontFamily: fonts.displayBold, fontSize: 14, fontWeight: "700" },

  card: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    marginBottom: spacing.lg,
    overflow: "hidden",
    ...shadows.card,
  },
  cardImageWrap: { height: 180, position: "relative" },
  vibePill: {
    position: "absolute", top: spacing.md, left: spacing.md,
    paddingHorizontal: spacing.md, paddingVertical: 4,
    borderRadius: radius.pill,
  },
  vibeText: {
    color: "#fff", fontFamily: fonts.displayBold, fontSize: 10,
    fontWeight: "800", letterSpacing: 1.4,
  },
  unreadPill: {
    position: "absolute", top: spacing.md, right: spacing.md,
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.error,
    minWidth: 28, justifyContent: "center",
    ...shadows.card,
  },
  unreadPillText: {
    color: "#fff", fontFamily: fonts.mono,
    fontSize: 10, fontWeight: "800", letterSpacing: 0.5,
  },
  imageFooter: {
    position: "absolute", bottom: spacing.md, left: spacing.md, right: spacing.md,
  },
  dest: {
    color: colors.brandTertiary, fontFamily: fonts.mono,
    fontSize: 11, letterSpacing: 2, marginBottom: 4,
  },
  cardTitle: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 22, fontWeight: "800", letterSpacing: -0.4, lineHeight: 26,
  },
  cardBody: { padding: spacing.md },
  creatorRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.md },
  creatorAvatar: { width: 36, height: 36, borderRadius: 18, marginRight: spacing.sm },
  creatorAvatarFallback: {
    width: 36, height: 36, borderRadius: 18, marginRight: spacing.sm,
    backgroundColor: colors.brandPrimary,
    alignItems: "center", justifyContent: "center",
  },
  creatorInitial: { color: "#fff", fontFamily: fonts.displayBold, fontWeight: "800" },
  creatorLabel: {
    fontFamily: fonts.mono, fontSize: 9, letterSpacing: 1.4,
    color: colors.onSurfaceTertiary,
  },
  creatorName: {
    fontFamily: fonts.displayBold, fontSize: 14, fontWeight: "700",
    color: colors.onSurface,
  },
  dateChip: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: colors.surfaceTertiary,
    paddingHorizontal: spacing.sm, paddingVertical: 4,
    borderRadius: radius.sm,
  },
  dateChipText: { fontFamily: fonts.mono, fontSize: 11, color: colors.onSurface, fontWeight: "700" },
  dateChipDivider: { fontFamily: fonts.mono, fontSize: 11, color: colors.onSurfaceTertiary },

  spotsRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  avatarsStack: { flexDirection: "row" },
  stackAvatar: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: colors.brandSecondary,
    alignItems: "center", justifyContent: "center",
    borderWidth: 2, borderColor: colors.surfaceSecondary,
    overflow: "hidden",
  },
  stackAvatarImg: { width: 24, height: 24, borderRadius: 12 },
  stackAvatarInitial: { color: colors.onBrandSecondary, fontFamily: fonts.displayBold, fontSize: 12, fontWeight: "800" },
  stackAvatarPlus: { color: colors.brandSecondary, fontFamily: fonts.displayBold, fontSize: 11, fontWeight: "800" },
  spotsBadge: {
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.md, paddingVertical: 6,
    borderRadius: radius.pill,
  },
  spotsBadgeFull: { backgroundColor: colors.error },
  spotsText: {
    color: colors.onBrandSecondary, fontFamily: fonts.displayBold,
    fontSize: 11, fontWeight: "800", letterSpacing: 0.4,
  },
  spotsTextFull: { color: "#fff" },
});
