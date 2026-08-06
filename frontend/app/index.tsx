import { useEffect, useRef, useState } from "react";
import { StyleSheet, Animated, Easing, StatusBar, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useAuth } from "@/src/contexts/AuthContext";
import { storage } from "@/src/utils/storage";

const SEEN_KEY = "wefly_onboarding_seen";
// Brand green — matches native splash background configured in app.json
const BRAND_GREEN = "#9BCFA5";
// Minimum time the branded splash stays visible so users see the WeFly identity
const MIN_SPLASH_MS = 1300;
const FADE_OUT_MS = 320;

// Keep the native splash visible until our in-app splash is ready to take over.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function Index() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();

  const [seenChecked, setSeenChecked] = useState(false);
  const [seen, setSeen] = useState(false);
  const startedAt = useRef(Date.now());

  // Animated values
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.92)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  // Read onboarding-seen flag once
  useEffect(() => {
    (async () => {
      const val = await storage.getItem<string>(SEEN_KEY, "");
      setSeen(val === "1");
      setSeenChecked(true);
    })();
  }, []);

  // Fade + scale the logo in immediately
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start(() => {
      // Hide the native splash once we have painted our JS one on top
      SplashScreen.hideAsync().catch(() => {});
    });
  }, [opacity, scale]);

  // Once auth + storage checks are done AND min-splash-time elapsed, fade out and route
  useEffect(() => {
    if (loading || !seenChecked) return;

    const elapsed = Date.now() - startedAt.current;
    const wait = Math.max(0, MIN_SPLASH_MS - elapsed);

    const timer = setTimeout(() => {
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: FADE_OUT_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        if (!seen) router.replace("/onboarding");
        else router.replace(user ? "/(tabs)/explore" : "/login");
      });
    }, wait);

    return () => clearTimeout(timer);
  }, [loading, seenChecked, seen, user, router, overlayOpacity]);

  const logoSize = Math.min(width * 0.75, 380);

  return (
    <Animated.View style={[styles.root, { opacity: overlayOpacity }]} testID="brand-splash">
      <StatusBar barStyle="light-content" backgroundColor={BRAND_GREEN} />
      <Animated.View
        style={{
          opacity,
          transform: [{ scale }],
          alignItems: "center",
        }}
      >
        <Image
          source={require("../assets/brand/wefly-logo-white.png")}
          style={{ width: logoSize, height: logoSize }}
          contentFit="contain"
          transition={0}
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BRAND_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
});
