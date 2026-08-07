import React from "react";
import { Tabs, Redirect } from "expo-router";
import { Platform, View, StyleSheet } from "react-native";
import { BlurView } from "expo-blur";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAuth } from "@/src/contexts/AuthContext";
import { useI18n } from "@/src/i18n";
import { useUnread } from "@/src/contexts/UnreadContext";
import { colors, fonts } from "@/src/theme/tokens";

export default function TabsLayout() {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const { totalUnread } = useUnread();

  if (loading) return null;
  if (!user) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.brandPrimary,
        tabBarInactiveTintColor: colors.onSurfaceTertiary,
        tabBarLabelStyle: {
          fontFamily: fonts.bodyBold,
          fontSize: 11,
          letterSpacing: 0.5,
          fontWeight: "700",
        },
        tabBarStyle: {
          position: "absolute",
          borderTopColor: colors.border,
          backgroundColor: Platform.OS === "ios" ? "rgba(255,255,255,0.85)" : "#FFFFFF",
          height: Platform.OS === "ios" ? 84 : 68,
          paddingTop: 8,
          paddingBottom: Platform.OS === "ios" ? 24 : 10,
        },
        tabBarBackground: () =>
          Platform.OS === "ios" ? (
            <BlurView intensity={70} tint="light" style={StyleSheet.absoluteFill} />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: "#FFFFFF" }]} />
          ),
      }}
    >
      <Tabs.Screen
        name="explore"
        options={{
          title: t("tab.explore"),
          tabBarIcon: ({ color, size }) => <Ionicons name="compass-outline" size={size} color={color} />,
          tabBarButtonTestID: "tab-explore",
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: t("community.title"),
          tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" size={size} color={color} />,
          tabBarButtonTestID: "tab-community",
          tabBarBadge: totalUnread > 0 ? (totalUnread > 99 ? "99+" : totalUnread) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.error,
            color: "#fff",
            fontFamily: fonts.mono,
            fontSize: 10,
            fontWeight: "800",
          },
        }}
      />
      <Tabs.Screen
        name="generate"
        options={{
          title: t("tab.generate"),
          tabBarIcon: ({ color, size }) => <Ionicons name="sparkles-outline" size={size} color={color} />,
          tabBarButtonTestID: "tab-generate",
        }}
      />
      <Tabs.Screen
        name="saved"
        options={{
          title: t("tab.saved"),
          tabBarIcon: ({ color, size }) => <Ionicons name="bookmark-outline" size={size} color={color} />,
          tabBarButtonTestID: "tab-saved",
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tab.profile"),
          tabBarIcon: ({ color, size }) => <Ionicons name="person-circle-outline" size={size} color={color} />,
          tabBarButtonTestID: "tab-profile",
        }}
      />
    </Tabs>
  );
}
