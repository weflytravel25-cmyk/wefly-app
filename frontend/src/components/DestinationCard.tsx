import React from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useCurrency } from "@/src/contexts/CurrencyContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { colors, spacing, radius, fonts, shadows } from "../theme/tokens";

type Props = {
  city: string;
  country: string;
  code: string;
  tagline: string;
  imageUrl: string;
  avgPrice: number;
  badge?: string;
  onPress?: () => void;
  testID?: string;
};

export default function DestinationCard({
  city,
  country,
  code,
  tagline,
  imageUrl,
  avgPrice,
  badge,
  onPress,
  testID,
}: Props) {
  const { formatPrice } = useCurrency();
  const { translate } = useAutoTranslate();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { transform: [{ scale: 0.98 }] }]}
      testID={testID}
    >
      <Image source={{ uri: imageUrl }} style={styles.image} contentFit="cover" transition={220} />
      <LinearGradient
        colors={["rgba(11,17,32,0)", "rgba(11,17,32,0.55)", "rgba(11,17,32,0.92)"]}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFillObject}
      />
      {badge && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{translate(badge).toUpperCase()}</Text>
        </View>
      )}
      <View style={styles.codeChip}>
        <Text style={styles.codeText}>{code}</Text>
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.tagline}>{translate(tagline)}</Text>
        <Text style={styles.city}>{translate(city)}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.country}>{translate(country).toUpperCase()}</Text>
          <View style={styles.priceChip}>
            <Text style={styles.priceLabel}>FROM</Text>
            <Text style={styles.price}>{formatPrice(avgPrice)}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    height: 340,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.surfaceInverse,
    ...shadows.card,
  },
  image: { ...StyleSheet.absoluteFillObject },
  badge: {
    position: "absolute",
    top: spacing.md,
    left: spacing.md,
    backgroundColor: colors.brandSecondary,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontFamily: fonts.displayBold,
    fontSize: 10,
    letterSpacing: 1.4,
    color: colors.onBrandSecondary,
    fontWeight: "800",
  },
  codeChip: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  codeText: {
    fontFamily: fonts.mono,
    color: "#fff",
    letterSpacing: 2,
    fontSize: 12,
    fontWeight: "700",
  },
  textWrap: {
    position: "absolute",
    bottom: spacing.lg,
    left: spacing.lg,
    right: spacing.lg,
  },
  tagline: {
    color: colors.brandTertiary,
    fontFamily: fonts.body,
    fontSize: 13,
    marginBottom: 4,
    letterSpacing: 0.2,
  },
  city: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -0.5,
    lineHeight: 36,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: spacing.md,
  },
  country: {
    color: "rgba(255,255,255,0.75)",
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 2,
  },
  priceChip: {
    alignItems: "flex-end",
  },
  priceLabel: {
    color: "rgba(255,255,255,0.6)",
    fontFamily: fonts.mono,
    fontSize: 9,
    letterSpacing: 1.5,
  },
  price: {
    color: colors.brandSecondary,
    fontFamily: fonts.displayBold,
    fontSize: 22,
    fontWeight: "800",
    marginTop: 2,
  },
});
