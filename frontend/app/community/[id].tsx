import React, { useEffect, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useAuth } from "@/src/contexts/AuthContext";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const VIBE_COLORS: Record<string, string> = {
  chill: "#10B981", party: "#EC4899", cultural: "#8B5CF6", adventure: "#F59E0B",
};

export default function CommunityDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const [trip, setTrip] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.getCommunityTrip(String(id))
      .then(setTrip).catch(() => {}).finally(() => setLoading(false));
  }, [id]);

  const toggleJoin = async () => {
    if (!trip) return;
    setBusy(true);
    try {
      const updated = trip.joined_by_me
        ? await api.leaveCommunityTrip(trip.trip_id)
        : await api.joinCommunityTrip(trip.trip_id);
      setTrip(updated);
    } catch (e: any) {
      Alert.alert("Oops", e?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !trip) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={colors.brandSecondary} />
      </View>
    );
  }

  const isCreator = trip.creator_user_id === user?.user_id;
  const vibeColor = VIBE_COLORS[trip.vibe] || colors.brandSecondary;
  const isFull = trip.spots_left === 0 && !trip.joined_by_me;

  return (
    <View style={styles.root} testID="community-detail">
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Image source={{ uri: trip.cover_image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          <LinearGradient
            colors={["rgba(11,17,32,0.2)", "rgba(11,17,32,0.85)"]}
            style={StyleSheet.absoluteFillObject}
          />
          <SafeAreaView edges={["top"]} style={styles.heroTop}>
            <Pressable
              onPress={() => router.back()}
              style={styles.backBtn}
              hitSlop={12}
              testID="back-button"
            >
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </Pressable>
          </SafeAreaView>

          <View style={styles.heroContent}>
            {trip.vibe && (
              <View style={[styles.vibePill, { backgroundColor: vibeColor }]}>
                <Text style={styles.vibeText}>{trip.vibe.toUpperCase()}</Text>
              </View>
            )}
            <Text style={styles.destText}>{trip.destination.toUpperCase()}</Text>
            <Text style={styles.titleText}>{trip.title}</Text>
          </View>
        </View>

        <View style={styles.body}>
          {/* Creator + dates */}
          <View style={styles.metaCard}>
            <View style={styles.metaRow}>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>{t("community.by")}</Text>
                <View style={styles.creatorInline}>
                  {trip.creator_picture ? (
                    <Image source={{ uri: trip.creator_picture }} style={styles.creatorSmall} contentFit="cover" />
                  ) : (
                    <View style={[styles.creatorSmall, { backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" }]}>
                      <Text style={{ color: "#fff", fontWeight: "800" }}>{trip.creator_name?.[0]}</Text>
                    </View>
                  )}
                  <Text style={styles.creatorInlineName}>{trip.creator_name}</Text>
                </View>
              </View>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>{t("community.dates")}</Text>
                <Text style={styles.metaValue}>{trip.start_date}</Text>
                <Text style={styles.metaValueSub}>→ {trip.end_date}</Text>
              </View>
            </View>
          </View>

          {/* Description */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t("community.description")}</Text>
            <Text style={styles.description}>{trip.description}</Text>
          </View>

          {/* Participants */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {t("community.participants", { n: trip.participants_count })}
            </Text>
            <View style={styles.participantsGrid}>
              {trip.participants.map((p: any) => (
                <View key={p.user_id} style={styles.participantCard}>
                  {p.picture ? (
                    <Image source={{ uri: p.picture }} style={styles.pAvatar} contentFit="cover" />
                  ) : (
                    <View style={[styles.pAvatar, { backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" }]}>
                      <Text style={{ color: "#fff", fontWeight: "800", fontSize: 18 }}>{p.name?.[0]?.toUpperCase()}</Text>
                    </View>
                  )}
                  <Text style={styles.pName} numberOfLines={1}>{p.name}</Text>
                </View>
              ))}
              {Array.from({ length: Math.max(0, trip.spots_left) }).slice(0, 6).map((_, i) => (
                <View key={`slot-${i}`} style={[styles.participantCard, styles.slotEmpty]}>
                  <View style={styles.slotEmptyAvatar}>
                    <Ionicons name="add" size={22} color={colors.onSurfaceTertiary} />
                  </View>
                  <Text style={styles.slotEmptyText}>Free</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Sticky CTA */}
      {!isCreator && (
        <View style={styles.stickyCta}>
          <Pressable
            onPress={toggleJoin}
            disabled={busy || (isFull && !trip.joined_by_me)}
            style={({ pressed }) => [
              styles.cta,
              trip.joined_by_me && styles.ctaJoined,
              isFull && !trip.joined_by_me && styles.ctaDisabled,
              pressed && { opacity: 0.9 },
            ]}
            testID={trip.joined_by_me ? "leave-btn" : "join-btn"}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : trip.joined_by_me ? (
              <>
                <Ionicons name="checkmark-circle" size={18} color={colors.brandSecondary} />
                <Text style={styles.ctaText}>{t("community.joined")} · {t("community.leave")}</Text>
              </>
            ) : isFull ? (
              <Text style={styles.ctaText}>{t("community.full")}</Text>
            ) : (
              <>
                <Ionicons name="paper-plane" size={16} color="#fff" />
                <Text style={styles.ctaText}>{t("community.join")}</Text>
              </>
            )}
          </Pressable>
        </View>
      )}
      {isCreator && (
        <View style={styles.stickyCta}>
          <View style={[styles.cta, { backgroundColor: colors.surfaceTertiary }]}>
            <Ionicons name="star" size={16} color={colors.brandSecondary} />
            <Text style={[styles.ctaText, { color: colors.onSurface }]}>You created this trip</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  loadingRoot: {
    flex: 1, backgroundColor: colors.surfaceInverse,
    alignItems: "center", justifyContent: "center",
  },
  hero: { height: 320, position: "relative" },
  heroTop: { flexDirection: "row", paddingHorizontal: spacing.md },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: "rgba(11,17,32,0.35)",
    alignItems: "center", justifyContent: "center",
  },
  heroContent: {
    position: "absolute", bottom: spacing.xl,
    left: spacing.xl, right: spacing.xl,
  },
  vibePill: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md, paddingVertical: 4,
    borderRadius: radius.pill, marginBottom: spacing.sm,
  },
  vibeText: {
    color: "#fff", fontFamily: fonts.displayBold, fontSize: 10,
    fontWeight: "800", letterSpacing: 1.4,
  },
  destText: {
    color: colors.brandTertiary, fontFamily: fonts.mono,
    fontSize: 11, letterSpacing: 2, marginBottom: 6,
  },
  titleText: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 32, fontWeight: "800", lineHeight: 36, letterSpacing: -0.5,
  },
  body: { padding: spacing.xl },
  metaCard: {
    backgroundColor: colors.surfaceInverse,
    borderRadius: radius.lg, padding: spacing.lg,
    marginBottom: spacing.xl,
    ...shadows.card,
  },
  metaRow: { flexDirection: "row", gap: spacing.lg },
  metaCell: { flex: 1 },
  metaLabel: {
    fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.4,
    color: colors.brandSecondary, marginBottom: 6,
  },
  metaValue: { color: "#fff", fontFamily: fonts.displayBold, fontSize: 14, fontWeight: "700" },
  metaValueSub: { color: "rgba(255,255,255,0.6)", fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  creatorInline: { flexDirection: "row", alignItems: "center", gap: 8 },
  creatorSmall: { width: 28, height: 28, borderRadius: 14 },
  creatorInlineName: { color: "#fff", fontFamily: fonts.displayBold, fontWeight: "700", fontSize: 14 },
  section: { marginBottom: spacing.xl },
  sectionTitle: {
    fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2,
    color: colors.brandSecondary, marginBottom: spacing.md,
    textTransform: "uppercase",
  },
  description: {
    fontFamily: fonts.body, fontSize: 15,
    color: colors.onSurface, lineHeight: 22,
  },
  participantsGrid: {
    flexDirection: "row", flexWrap: "wrap", gap: spacing.md,
  },
  participantCard: { alignItems: "center", width: 72 },
  pAvatar: { width: 56, height: 56, borderRadius: 28, marginBottom: 6 },
  pName: {
    fontFamily: fonts.bodyBold, fontSize: 12,
    color: colors.onSurface, fontWeight: "600",
    maxWidth: 72,
  },
  slotEmpty: { opacity: 0.6 },
  slotEmptyAvatar: {
    width: 56, height: 56, borderRadius: 28,
    borderWidth: 2, borderStyle: "dashed",
    borderColor: colors.borderStrong,
    alignItems: "center", justifyContent: "center",
    marginBottom: 6,
  },
  slotEmptyText: {
    fontFamily: fonts.mono, fontSize: 10,
    color: colors.onSurfaceTertiary, letterSpacing: 1,
  },
  stickyCta: {
    position: "absolute", left: 0, right: 0, bottom: 0,
    padding: spacing.xl, paddingBottom: spacing.xxl,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  cta: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.sm, height: 56, borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
    ...shadows.card,
  },
  ctaJoined: { backgroundColor: colors.brandPrimary },
  ctaDisabled: { backgroundColor: colors.borderStrong },
  ctaText: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 15, fontWeight: "700", letterSpacing: 0.3,
  },
});
