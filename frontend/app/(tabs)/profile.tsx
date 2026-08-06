import React, { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable, Modal, Switch, Alert } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useAuth } from "@/src/contexts/AuthContext";
import { useCurrency, CURRENCIES, CurrencyCode } from "@/src/contexts/CurrencyContext";
import { useI18n, LANGS, Lang } from "@/src/i18n";
import { storage } from "@/src/utils/storage";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const PRIVACY_KEY = "wefly_privacy";

type PrivacyState = {
  analytics: boolean;
  marketing: boolean;
  personalization: boolean;
};

const DEFAULT_PRIVACY: PrivacyState = {
  analytics: true,
  marketing: false,
  personalization: true,
};

export default function Profile() {
  const { user, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { currency, setCurrency, info: currencyInfo } = useCurrency();
  const [stats, setStats] = useState({ trips: 0, countries: 0, generated: 0 });

  // UI state
  const [langOpen, setLangOpen] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Persisted preferences
  const [privacy, setPrivacy] = useState<PrivacyState>(DEFAULT_PRIVACY);
  // In-modal draft for privacy (so cancel discards changes)
  const [privacyDraft, setPrivacyDraft] = useState<PrivacyState>(DEFAULT_PRIVACY);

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

  // Load preferences on mount
  useEffect(() => {
    (async () => {
      const pr = await storage.getItem<string>(PRIVACY_KEY, "");
      if (pr) {
        try {
          const parsed = JSON.parse(pr) as PrivacyState;
          if (typeof parsed?.analytics === "boolean") {
            setPrivacy(parsed);
          }
        } catch {}
      }
    })();
    loadStats();
  }, [loadStats]);

  const currentLang = LANGS.find((l) => l.code === lang) || LANGS[0];
  const privacyEnabledCount = useMemo(
    () => Object.values(privacy).filter(Boolean).length,
    [privacy]
  );

  const applyCurrency = (code: CurrencyCode) => {
    setCurrency(code);
    setCurrencyOpen(false);
  };

  const openPrivacy = () => {
    setPrivacyDraft(privacy);
    setPrivacyOpen(true);
  };
  const savePrivacy = async () => {
    setPrivacy(privacyDraft);
    await storage.setItem(PRIVACY_KEY, JSON.stringify(privacyDraft));
    setPrivacyOpen(false);
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      t("profile.privacy.delete.confirm.title"),
      t("profile.privacy.delete.confirm.msg"),
      [
        { text: t("profile.privacy.delete.cancel"), style: "cancel" },
        {
          text: t("profile.privacy.delete.confirm.cta"),
          style: "destructive",
          onPress: performDeleteAccount,
        },
      ],
      { cancelable: true }
    );
  };

  const performDeleteAccount = async () => {
    setDeleting(true);
    try {
      await api.deleteAccount();
      // Also wipe local preferences
      await storage.removeItem(PRIVACY_KEY);
      setPrivacyOpen(false);
      // Auth logout flushes session + redirects to login
      await logout();
      Alert.alert(t("profile.privacy.delete.done"));
    } catch (e: any) {
      Alert.alert(t("profile.privacy.delete.failed"), e?.message || "Error");
    } finally {
      setDeleting(false);
    }
  };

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

          <Pressable
            style={({ pressed }) => [styles.rowCard, pressed && { opacity: 0.7 }]}
            onPress={() => setCurrencyOpen(true)}
            testID="currency-row"
          >
            <Ionicons name="cash-outline" size={20} color={colors.onSurface} />
            <Text style={styles.rowText}>{t("profile.currency")}</Text>
            <Text style={styles.rowValue}>
              {currencyInfo.flag} {currencyInfo.code}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceTertiary} />
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.rowCard, pressed && { opacity: 0.7 }]}
            onPress={openPrivacy}
            testID="privacy-row"
          >
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.onSurface} />
            <Text style={styles.rowText}>{t("profile.privacy")}</Text>
            <Text style={styles.rowValue}>
              {t("profile.privacy.n.enabled", { n: privacyEnabledCount })}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceTertiary} />
          </Pressable>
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

      {/* Currency picker */}
      <Modal
        visible={currencyOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCurrencyOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setCurrencyOpen(false)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t("profile.currency.title")}</Text>
            <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
              {CURRENCIES.map((c) => {
                const active = c.code === currency;
                return (
                  <Pressable
                    key={c.code}
                    onPress={() => applyCurrency(c.code)}
                    style={({ pressed }) => [
                      styles.langRow,
                      active && styles.langRowActive,
                      pressed && { opacity: 0.7 },
                    ]}
                    testID={`currency-option-${c.code}`}
                  >
                    <Text style={styles.langFlag}>{c.flag}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.langLabel, active && styles.langLabelActive]}>
                        {c.code} · {c.label}
                      </Text>
                      <Text style={styles.currencySymbolSub}>{c.symbol}</Text>
                    </View>
                    {active && <Ionicons name="checkmark-circle" size={20} color={colors.brandSecondary} />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Privacy picker */}
      <Modal
        visible={privacyOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPrivacyOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPrivacyOpen(false)}>
          <Pressable style={[styles.modalCard, { paddingBottom: spacing.xl }]} onPress={() => {}}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{t("profile.privacy.title")}</Text>
            <Text style={styles.modalSubtitle}>{t("profile.privacy.subtitle")}</Text>

            <PrivacyToggle
              icon="analytics-outline"
              label={t("profile.privacy.analytics")}
              sub={t("profile.privacy.analytics.sub")}
              value={privacyDraft.analytics}
              onChange={(v) => setPrivacyDraft((p) => ({ ...p, analytics: v }))}
              testID="toggle-analytics"
            />
            <PrivacyToggle
              icon="mail-outline"
              label={t("profile.privacy.marketing")}
              sub={t("profile.privacy.marketing.sub")}
              value={privacyDraft.marketing}
              onChange={(v) => setPrivacyDraft((p) => ({ ...p, marketing: v }))}
              testID="toggle-marketing"
            />
            <PrivacyToggle
              icon="sparkles-outline"
              label={t("profile.privacy.personalization")}
              sub={t("profile.privacy.personalization.sub")}
              value={privacyDraft.personalization}
              onChange={(v) => setPrivacyDraft((p) => ({ ...p, personalization: v }))}
              testID="toggle-personalization"
            />

            <Pressable
              onPress={savePrivacy}
              style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.9 }]}
              testID="privacy-save"
            >
              <Ionicons name="checkmark" size={18} color="#fff" />
              <Text style={styles.saveBtnText}>{t("profile.privacy.save")}</Text>
            </Pressable>

            {/* Danger zone: GDPR-compliant account deletion */}
            <View style={styles.dangerZone}>
              <Text style={styles.dangerLabel}>{t("profile.privacy.danger")}</Text>
              <Pressable
                onPress={confirmDeleteAccount}
                disabled={deleting}
                style={({ pressed }) => [
                  styles.dangerBtn,
                  pressed && !deleting && { opacity: 0.85 },
                  deleting && { opacity: 0.5 },
                ]}
                testID="delete-account-btn"
              >
                <Ionicons name="trash-outline" size={16} color={colors.error} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.dangerBtnText}>{t("profile.privacy.delete")}</Text>
                  <Text style={styles.dangerBtnSub}>{t("profile.privacy.delete.sub")}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.error} />
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function PrivacyToggle({
  icon,
  label,
  sub,
  value,
  onChange,
  testID,
}: {
  icon: any;
  label: string;
  sub: string;
  value: boolean;
  onChange: (v: boolean) => void;
  testID: string;
}) {
  return (
    <View style={styles.privacyRow}>
      <View style={styles.privacyIconWrap}>
        <Ionicons name={icon} size={18} color={colors.brandPrimary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.privacyLabel}>{label}</Text>
        <Text style={styles.privacySub}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.border, true: colors.brandSecondary }}
        thumbColor={value ? colors.brandPrimary : "#F4F4F5"}
        ios_backgroundColor={colors.border}
        testID={testID}
      />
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

  // Modals (shared)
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
    marginBottom: 6,
  },
  modalSubtitle: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.onSurfaceTertiary,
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
  currencySymbolSub: {
    fontFamily: fonts.mono,
    fontSize: 11,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
  },

  // Privacy modal
  privacyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  privacyIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  privacyLabel: {
    fontFamily: fonts.displayBold,
    fontSize: 14,
    color: colors.onSurface,
    fontWeight: "700",
  },
  privacySub: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
    lineHeight: 16,
  },
  saveBtn: {
    marginTop: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
    ...shadows.card,
  },
  saveBtnText: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.4,
  },

  // Danger zone (delete account)
  dangerZone: {
    marginTop: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  dangerLabel: {
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.4,
    color: colors.error,
    fontWeight: "700",
    marginBottom: spacing.sm,
    textTransform: "uppercase",
  },
  dangerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.35)",
    backgroundColor: "rgba(239, 68, 68, 0.06)",
  },
  dangerBtnText: {
    fontFamily: fonts.displayBold,
    fontSize: 14,
    color: colors.error,
    fontWeight: "700",
  },
  dangerBtnSub: {
    fontFamily: fonts.body,
    fontSize: 11.5,
    color: colors.error,
    marginTop: 2,
    opacity: 0.75,
  },
});
