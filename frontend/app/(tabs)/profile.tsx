import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Modal } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useAuth } from "@/src/contexts/AuthContext";
import { useI18n, LANGS, Lang } from "@/src/i18n";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

export default function Profile() {
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [stats, setStats] = useState({ trips: 0, countries: 0, generated: 0 });
  const [langOpen, setLangOpen] = useState(false);

  const loadStats = useCallback(async () => {
    try {
      const r = await api.listMine();
      const uniqueCountries = new Set(r.itineraries.map((i: any) => i.destination_code));
      setStats({
        trips: r.itineraries.length,
        countries: uniqueCountries.size,
        generated: r.itineraries.length,
      });
    } catch {}
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const currentLang = LANGS.find((l) => l.code === lang) || LANGS[0];

  return (
    <View style={styles.root} testID="profile-screen">
      <SafeAreaView edges={["top"]} style={styles.header}>
        <Text style={styles.kicker}>{t("profile.kicker")}</Text>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Avatar + name */}
        <View style={styles.avatarWrap}>
          {user?.picture ? (
            <Image source={{ uri: user.picture }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarInitial}>{user?.name?.[0]?.toUpperCase() || "?"}</Text>
            </View>
          )}
          <Text style={styles.name} testID="profile-name">{user?.name || "Traveler"}</Text>
          <Text style={styles.email}>{user?.email || ""}</Text>
        </View>

        {/* Flight Log Stats */}
        <View style={styles.statsCard}>
          <View style={styles.statsHeader}>
            <Ionicons name="airplane" size={14} color={colors.brandSecondary} />
            <Text style={styles.statsHeaderText}>{t("profile.log")}</Text>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{stats.trips}</Text>
              <Text style={styles.statLabel}>{t("profile.stat.trips")}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{stats.countries}</Text>
              <Text style={styles.statLabel}>{t("profile.stat.dest")}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{stats.generated}</Text>
              <Text style={styles.statLabel}>{t("profile.stat.plans")}</Text>
            </View>
          </View>
        </View>

        {/* Preferences */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t("profile.pref")}</Text>

          <Pressable
            style={({ pressed }) => [styles.rowCard, pressed && { opacity: 0.7 }]}
            onPress={() => setLangOpen(true)}
            testID="lang-row"
          >
            <Ionicons name="language-outline" size={20} color={colors.onSurface} />
            <Text style={styles.rowText}>{t("profile.lang")}</Text>
            <Text style={styles.rowValue}>
              {currentLang.flag} {currentLang.label}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceTertiary} />
          </Pressable>

          <View style={styles.rowCard}>
            <Ionicons name="globe-outline" size={20} color={colors.onSurface} />
            <Text style={styles.rowText}>{t("profile.currency")}</Text>
            <Text style={styles.rowValue}>EUR</Text>
          </View>

          <View style={styles.rowCard}>
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.onSurface} />
            <Text style={styles.rowText}>{t("profile.privacy")}</Text>
            <Text style={styles.rowValue}>{t("profile.privacy.value")}</Text>
          </View>
        </View>

        <Pressable
          onPress={logout}
          style={({ pressed }) => [styles.logout, pressed && { opacity: 0.85 }]}
          testID="logout-button"
        >
          <Ionicons name="log-out-outline" size={18} color={colors.error} />
          <Text style={styles.logoutText}>{t("profile.logout")}</Text>
        </Pressable>

        <Text style={styles.footer}>WEFLY · v1.0 · MIL → EU</Text>

        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Language picker */}
      <Modal
        visible={langOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setLangOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setLangOpen(false)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t("profile.langpicker.title")}</Text>
            {LANGS.map((l) => {
              const active = l.code === lang;
              return (
                <Pressable
                  key={l.code}
                  onPress={() => {
                    setLang(l.code as Lang);
                    setLangOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.langRow,
                    active && styles.langRowActive,
                    pressed && { opacity: 0.7 },
                  ]}
                  testID={`lang-option-${l.code}`}
                >
                  <Text style={styles.langFlag}>{l.flag}</Text>
                  <Text style={[styles.langLabel, active && styles.langLabelActive]}>
                    {l.label}
                  </Text>
                  {active && <Ionicons name="checkmark-circle" size={20} color={colors.brandSecondary} />}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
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
  kicker: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
    color: colors.onSurfaceTertiary,
    marginTop: spacing.sm,
  },
  scroll: { padding: spacing.xl },
  avatarWrap: { alignItems: "center", marginBottom: spacing.xl, marginTop: spacing.md },
  avatar: { width: 96, height: 96, borderRadius: 48, marginBottom: spacing.md },
  avatarFallback: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  avatarInitial: {
    color: colors.brandSecondary,
    fontFamily: fonts.displayBold,
    fontSize: 40,
    fontWeight: "800",
  },
  name: {
    fontFamily: fonts.displayBold,
    fontSize: 22,
    fontWeight: "800",
    color: colors.onSurface,
  },
  email: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
  },
  statsCard: {
    backgroundColor: colors.surfaceInverse,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.xl,
    ...shadows.card,
  },
  statsHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: spacing.md },
  statsHeaderText: {
    color: colors.brandSecondary,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
  },
  statsRow: { flexDirection: "row", alignItems: "center" },
  statCell: { flex: 1, alignItems: "center" },
  statValue: { color: "#fff", fontFamily: fonts.displayBold, fontSize: 26, fontWeight: "800" },
  statLabel: {
    color: "rgba(255,255,255,0.6)",
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.4,
    marginTop: 2,
    textAlign: "center",
  },
  statDivider: { width: 1, height: 32, backgroundColor: "rgba(255,255,255,0.15)" },
  section: { marginBottom: spacing.xl },
  sectionTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: colors.onSurfaceTertiary,
    marginBottom: spacing.sm,
  },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    ...shadows.soft,
  },
  rowText: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: colors.onSurface,
    fontWeight: "600",
  },
  rowValue: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.onSurfaceTertiary,
    marginRight: spacing.xs,
  },
  logout: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  logoutText: {
    color: colors.error,
    fontFamily: fonts.displayBold,
    fontSize: 14,
    fontWeight: "700",
  },
  footer: {
    textAlign: "center",
    marginTop: spacing.xl,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 2,
    color: colors.borderStrong,
  },

  // Language modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(11,17,32,0.6)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: colors.surfaceSecondary,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  modalHandle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: "center",
    marginBottom: spacing.lg,
  },
  modalTitle: {
    fontFamily: fonts.displayBold,
    fontSize: 18,
    fontWeight: "800",
    color: colors.onSurface,
    marginBottom: spacing.lg,
  },
  langRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.xs,
  },
  langRowActive: {
    backgroundColor: colors.surfaceTertiary,
  },
  langFlag: { fontSize: 24 },
  langLabel: {
    flex: 1,
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    color: colors.onSurface,
    fontWeight: "600",
  },
  langLabelActive: {
    fontWeight: "800",
  },
});
