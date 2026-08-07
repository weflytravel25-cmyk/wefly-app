import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { useCurrency } from "@/src/contexts/CurrencyContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { colors, spacing, radius, fonts, shadows } from "../theme/tokens";

type Props = {
  originCode: string;
  destinationCode: string;
  destination: string;
  duration: number;
  budgetTier: string;
  totalCost?: number;
  flightNumber?: string;
};

export default function BoardingPassCard({
  originCode,
  destinationCode,
  destination,
  duration,
  budgetTier,
  totalCost,
  flightNumber = "WF-001",
}: Props) {
  const { formatPrice } = useCurrency();
  const { translate } = useAutoTranslate();
  return (
    <View style={styles.card} testID="boarding-pass-card">
      {/* Top row: WeFly brand */}
      <View style={styles.header}>
        <Text style={styles.brand}>WEFLY</Text>
        <Text style={styles.flight}>FLIGHT {flightNumber}</Text>
      </View>

      {/* Route section */}
      <View style={styles.route}>
        <View style={styles.routeCol}>
          <Text style={styles.iata}>{originCode}</Text>
          <Text style={styles.iataLabel}>FROM</Text>
        </View>
        <View style={styles.planeIconWrap}>
          <View style={styles.dottedLine} />
          <Text style={styles.plane}>✈</Text>
          <View style={styles.dottedLine} />
        </View>
        <View style={styles.routeCol}>
          <Text style={styles.iata}>{destinationCode}</Text>
          <Text style={styles.iataLabel}>{translate(destination).toUpperCase().slice(0, 8)}</Text>
        </View>
      </View>

      {/* Cutouts + dashed line */}
      <View style={styles.perforationRow}>
        <View style={styles.cutoutLeft} />
        <View style={styles.dashed} />
        <View style={styles.cutoutRight} />
      </View>

      {/* Meta */}
      <View style={styles.metaRow}>
        <View style={styles.metaCell}>
          <Text style={styles.metaLabel}>DURATION</Text>
          <Text style={styles.metaValue}>{duration}D</Text>
        </View>
        <View style={styles.metaCell}>
          <Text style={styles.metaLabel}>CLASS</Text>
          <Text style={styles.metaValue}>{budgetTier.toUpperCase().slice(0, 6)}</Text>
        </View>
        <View style={styles.metaCell}>
          <Text style={styles.metaLabel}>EST. COST</Text>
          <Text style={styles.metaValue}>{totalCost ? formatPrice(totalCost) : "—"}</Text>
        </View>
      </View>

      {/* Barcode strip */}
      <View style={styles.barcode}>
        {Array.from({ length: 42 }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.bar,
              { width: (i * 7) % 4 === 0 ? 3 : 1, opacity: i % 5 === 0 ? 0.35 : 0.9 },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadows.card,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.lg,
  },
  brand: {
    fontFamily: fonts.displayBold,
    fontSize: 12,
    letterSpacing: 3,
    color: colors.onSurface,
    fontWeight: "800",
  },
  flight: {
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1.5,
    color: colors.onSurfaceTertiary,
  },
  route: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.lg,
  },
  routeCol: { flex: 1 },
  iata: {
    fontFamily: fonts.displayBold,
    fontSize: 44,
    fontWeight: "800",
    color: colors.onSurface,
    letterSpacing: 1,
    lineHeight: 48,
  },
  iataLabel: {
    fontFamily: fonts.mono,
    fontSize: 10,
    color: colors.onSurfaceTertiary,
    letterSpacing: 1.4,
    marginTop: 2,
  },
  planeIconWrap: {
    flexDirection: "row",
    alignItems: "center",
    width: 92,
    justifyContent: "center",
  },
  dottedLine: {
    flex: 1,
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.divider,
  },
  plane: { fontSize: 20, color: colors.brandSecondary, marginHorizontal: 4 },
  perforationRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: -spacing.lg,
    marginBottom: spacing.md,
  },
  cutoutLeft: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.surface,
    marginLeft: -10,
  },
  cutoutRight: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.surface,
    marginRight: -10,
  },
  dashed: {
    flex: 1,
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.divider,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  metaCell: { flex: 1 },
  metaLabel: {
    fontFamily: fonts.mono,
    fontSize: 9,
    letterSpacing: 1.4,
    color: colors.onSurfaceTertiary,
    marginBottom: 2,
  },
  metaValue: {
    fontFamily: fonts.displayBold,
    fontSize: 16,
    fontWeight: "700",
    color: colors.onSurface,
  },
  barcode: {
    flexDirection: "row",
    alignItems: "center",
    height: 34,
    gap: 2,
    marginTop: spacing.xs,
  },
  bar: {
    height: "100%",
    backgroundColor: colors.onSurface,
  },
});
