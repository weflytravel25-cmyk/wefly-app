import React, { useEffect, useRef } from "react";
import { View, Text, StyleSheet, Pressable, Animated, Easing, Platform, PanResponder } from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { useUnread, TripUnread } from "@/src/contexts/UnreadContext";
import { absoluteUrl } from "@/src/api/client";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

/**
 * Floating in-app toast that briefly shows when a new community-chat message arrives
 * for a trip the user is NOT currently viewing. Tap → jump to that trip's chat.
 * Swipe up on the card also dismisses it.
 */
export function ChatToast() {
  const { subscribeIncoming } = useUnread();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [current, setCurrent] = React.useState<TripUnread | null>(null);
  const translateY = useRef(new Animated.Value(-120)).current;
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentRef = useRef<TripUnread | null>(null);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  const hide = React.useCallback(() => {
    Animated.timing(translateY, {
      toValue: -120,
      duration: 220,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => setCurrent(null));
  }, [translateY]);

  // Swipe-up-to-dismiss gesture — native only (web falls back to auto-dismiss / tap)
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_e, g) => {
        // Only allow drag UP (negative dy)
        if (g.dy < 0) translateY.setValue(g.dy);
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -30) {
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          hide();
        } else {
          Animated.spring(translateY, { toValue: 0, friction: 8, tension: 60, useNativeDriver: true }).start();
        }
      },
    })
  ).current;

  useEffect(() => {
    const unsub = subscribeIncoming(({ trip }) => {
      // Ignore duplicates for the same trip while its toast is up
      if (currentRef.current?.trip_id === trip.trip_id) return;
      setCurrent(trip);
      // Subtle haptic tap on native to hint a new message arrived (silent no-op on web)
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      // Animate in
      translateY.setValue(-120);
      Animated.spring(translateY, {
        toValue: 0,
        friction: 8,
        tension: 60,
        useNativeDriver: true,
      }).start();
      // Auto-dismiss after 4.5s
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(hide, 4500);
    });
    return () => {
      unsub();
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, [subscribeIncoming, translateY, hide]);

  if (!current) return null;

  const initial = (current.last_message_name?.[0] || current.title?.[0] || "?").toUpperCase();

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { paddingTop: insets.top + 6, transform: [{ translateY }] },
      ]}
      testID="chat-toast"
      {...panResponder.panHandlers}
    >
      <Pressable
        onPress={() => {
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          hide();
          router.push({ pathname: "/community/[id]", params: { id: current.trip_id } });
        }}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.94 }]}
        testID="chat-toast-card"
      >
        <View style={styles.avatarWrap}>
          {current.cover_image_url ? (
            <Image
              source={{ uri: absoluteUrl(current.cover_image_url) }}
              style={styles.avatar}
              contentFit="cover"
              transition={0}
            />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitial}>{initial}</Text>
            </View>
          )}
          <View style={styles.chatDot}>
            <Ionicons name="chatbubble-ellipses" size={9} color="#fff" />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.headerRow}>
            <Text style={styles.title} numberOfLines={1}>
              {current.title}
            </Text>
            <Text style={styles.kicker}>WEFLY</Text>
          </View>
          <Text style={styles.snippet} numberOfLines={1}>
            {current.last_message_name ? (
              <Text style={styles.sender}>{current.last_message_name}: </Text>
            ) : null}
            {current.last_message || "New message"}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceTertiary} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.md,
    zIndex: 9999,
    ...(Platform.OS === "web" ? { pointerEvents: "box-none" as any } : {}),
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  avatarWrap: { position: "relative" },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: {
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    color: "#fff",
    fontFamily: fonts.displayBold,
    fontSize: 18,
    fontWeight: "800",
  },
  chatDot: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.brandSecondary,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.surface,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    flex: 1,
    fontFamily: fonts.displayBold,
    fontSize: 14,
    fontWeight: "800",
    color: colors.onSurface,
  },
  kicker: {
    fontFamily: fonts.mono,
    fontSize: 9,
    letterSpacing: 1.4,
    color: colors.onSurfaceTertiary,
  },
  snippet: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.onSurfaceTertiary,
    marginTop: 2,
  },
  sender: {
    fontFamily: fonts.bodyBold,
    fontWeight: "700",
    color: colors.onSurface,
  },
});
