import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useCurrency } from "@/src/contexts/CurrencyContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

export default function PackagesList() {
  const { t } = useI18n();
  const { formatPrice } = useCurrency();
  const { translate } = useAutoTranslate();
  const router = useRouter();
  const [packages, setPackages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listPackages().then((r) => setPackages(r.packages)).catch(() => {}).finally(() => setLoading(false));
  }, []);

  return (
    <View style={styles.root} testID="packages-list">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} style={styles.iconBtn} testID="back-button">
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>{t("packages.title").toUpperCase()}</Text>
          <Text style={styles.title}>{t("packages.subtitle")}</Text>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {loading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: 60 }} />
        ) : (
          packages.map((p) => (
            <Pressable
              key={p.package_id}
              onPress={() => router.push({ pathname: "/packages/[id]", params: { id: p.package_id } })}
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.94 }]}
              testID={`package-${p.package_id}`}
            >
              <View style={styles.cardImageWrap}>
                <Image source={{ uri: p.cover_image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
                <LinearGradient
                  colors={["rgba(11,17,32,0)", "rgba(11,17,32,0.85)"]}
                  style={StyleSheet.absoluteFillObject}
                />
                <View style={styles.priceBadge}>
                  <Text style={styles.priceLabel}>FROM</Text>
                  <Text style={styles.priceValue}>{formatPrice(p.price_eur_cents / 100)}</Text>
                </View>
                <View style={styles.durationChip}>
                  <Ionicons name="calendar-outline" size={12} color="#fff" />
                  <Text style={styles.durationText}>{p.duration_days}D</Text>
                </View>
                <View style={styles.imageFooter}>
                  <Text style={styles.dest}>{translate(p.destination).toUpperCase()}</Text>
                  <Text style={styles.cardTitle}>{translate(p.title)}</Text>
                  <Text style={styles.cardSubtitle}>{translate(p.subtitle)}</Text>
                </View>
              </View>

              <View style={styles.cardMeta}>
                <View style={styles.dateChip}>
                  <Text style={styles.dateChipText}>{p.date_from}</Text>
                  <Text style={styles.dateChipDivider}>→</Text>
                  <Text style={styles.dateChipText}>{p.date_to}</Text>
                </View>
                <View style={styles.spotsBadge}>
                  <Ionicons name="people" size={12} color={colors.onBrandSecondary} />
                  <Text style={styles.spotsText}>
                    {t("packages.spots.left", { n: p.spots_available })}
                  </Text>
                </View>
              </View>
            </Pressable>
          ))
        )}
        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: spacing.md, paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  iconBtn: { padding: 8, marginRight: 4 },
  kicker: {
    fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2,
    color: colors.brandSecondary, marginBottom: 4,
  },
  title: {
    fontFamily: fonts.displayBold, fontSize: 18, fontWeight: "800",
    color: colors.onSurface, letterSpacing: -0.3,
  },
  scroll: { padding: spacing.xl },
  card: {
    borderRadius: radius.lg, overflow: "hidden",
    backgroundColor: colors.surfaceSecondary, marginBottom: spacing.lg,
    ...shadows.card,
  },
  cardImageWrap: { height: 240, position: "relative" },
  priceBadge: {
    position: "absolute", top: spacing.md, right: spacing.md,
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.md, paddingVertical: 6,
    borderRadius: radius.md, alignItems: "center",
  },
  priceLabel: {
    color: colors.onBrandSecondary, fontFamily: fonts.mono,
    fontSize: 9, letterSpacing: 1.4,
  },
  priceValue: {
    color: colors.onBrandSecondary, fontFamily: fonts.displayBold,
    fontSize: 20, fontWeight: "800",
  },
  durationChip: {
    position: "absolute", top: spacing.md, left: spacing.md,
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "rgba(11,17,32,0.5)",
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.sm,
  },
  durationText: {
    color: "#fff", fontFamily: fonts.mono, fontSize: 11,
    letterSpacing: 1, fontWeight: "700",
  },
  imageFooter: {
    position: "absolute", bottom: spacing.md,
    left: spacing.md, right: spacing.md,
  },
  dest: {
    color: colors.brandTertiary, fontFamily: fonts.mono,
    fontSize: 10, letterSpacing: 2, marginBottom: 4,
  },
  cardTitle: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 22, fontWeight: "800", letterSpacing: -0.4, lineHeight: 26,
  },
  cardSubtitle: {
    color: "rgba(255,255,255,0.72)", fontFamily: fonts.body,
    fontSize: 13, marginTop: 4,
  },
  cardMeta: {
    padding: spacing.md,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
  },
  dateChip: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: colors.surfaceTertiary,
    paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.sm,
  },
  dateChipText: { fontFamily: fonts.mono, fontSize: 11, color: colors.onSurface, fontWeight: "700" },
  dateChipDivider: { fontFamily: fonts.mono, fontSize: 11, color: colors.onSurfaceTertiary },
  spotsBadge: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill,
  },
  spotsText: {
    color: colors.onBrandSecondary, fontFamily: fonts.displayBold,
    fontSize: 11, fontWeight: "800", letterSpacing: 0.4,
  },
});
