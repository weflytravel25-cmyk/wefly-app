import { Platform } from "react-native";

export const colors = {
  surface: "#F8FAFC",
  onSurface: "#0B1120",
  surfaceSecondary: "#FFFFFF",
  onSurfaceSecondary: "#1E293B",
  surfaceTertiary: "#F1F5F9",
  onSurfaceTertiary: "#475569",
  surfaceInverse: "#0B1120",
  onSurfaceInverse: "#FFFFFF",
  brandPrimary: "#0B1120",
  onBrandPrimary: "#FFFFFF",
  // WeFly sage green (from official logo)
  brandSecondary: "#9BCFA5",
  onBrandSecondary: "#0F3D1E",
  brandTertiary: "#D4EBD9",
  onBrandTertiary: "#0F3D1E",
  success: "#10B981",
  warning: "#F59E0B",
  error: "#EF4444",
  info: "#3B82F6",
  border: "#E2E8F0",
  borderStrong: "#94A3B8",
  divider: "#CBD5E1",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const radius = {
  sm: 6,
  md: 12,
  lg: 20,
  pill: 999,
};

export const fonts = {
  // System-based aviation typography (avoid Inter/Roboto)
  display: Platform.select({
    ios: "AvenirNext-DemiBold",
    android: "sans-serif-medium",
    default: "System",
  }) as string,
  displayBold: Platform.select({
    ios: "AvenirNext-Heavy",
    android: "sans-serif-medium",
    default: "System",
  }) as string,
  body: Platform.select({
    ios: "AvenirNext-Regular",
    android: "sans-serif",
    default: "System",
  }) as string,
  bodyBold: Platform.select({
    ios: "AvenirNext-Medium",
    android: "sans-serif-medium",
    default: "System",
  }) as string,
  mono: Platform.select({
    ios: "Menlo",
    android: "monospace",
    default: "monospace",
  }) as string,
};

export const shadows = {
  card: {
    shadowColor: "#0B1120",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  soft: {
    shadowColor: "#0B1120",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
};
