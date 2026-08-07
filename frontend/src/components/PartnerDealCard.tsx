import React from "react";
import { View, Text, StyleSheet, Pressable, Linking } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { colors, spacing, radius, fonts, shadows } from "../theme/tokens";

type Deal = {
  partner: string;
  title: string;
  subtitle: string;
  cta: string;
  url: string;
  color: string;
};

export default function PartnerDealCard({ deal }: { deal: Deal }) {
  const { translate } = useAutoTranslate();
  const open = () => Linking.openURL(deal.url).catch(() => {});
  return (
    <Pressable
      onPress={open}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      testID={`deal-${deal.partner.toLowerCase().replace(/\W+/g, "-")}`}
    >
      <View style={[styles.header, { backgroundColor: deal.color }]}>
        <Text style={styles.partner}>{deal.partner}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{translate(deal.title)}</Text>
        <Text style={styles.subtitle}>{translate(deal.subtitle)}</Text>
        <View style={styles.ctaRow}>
          <Text style={styles.cta}>{translate(deal.cta)}</Text>
          <Ionicons name="arrow-forward" size={14} color={colors.onSurface} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 220,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    overflow: "hidden",
    ...shadows.soft,
  },
  header: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    alignItems: "flex-start",
  },
  partner: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  body: { padding: spacing.md },
  title: {
    fontFamily: fonts.displayBold,
    fontSize: 15,
    fontWeight: "700",
    color: colors.onSurface,
    marginBottom: 2,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.onSurfaceTertiary,
  },
  ctaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.md,
  },
  cta: {
    fontFamily: fonts.bodyBold,
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "700",
  },
});
