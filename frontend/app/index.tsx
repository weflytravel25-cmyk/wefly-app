import { useEffect, useState } from "react";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "@/src/contexts/AuthContext";
import { storage } from "@/src/utils/storage";
import { colors } from "@/src/theme/tokens";

const SEEN_KEY = "wefly_onboarding_seen";

export default function Index() {
  const { user, loading } = useAuth();
  const [seenChecked, setSeenChecked] = useState(false);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    (async () => {
      const val = await storage.getItem<string>(SEEN_KEY, "");
      setSeen(val === "1");
      setSeenChecked(true);
    })();
  }, []);

  if (loading || !seenChecked) {
    return (
      <View style={styles.container} testID="auth-loading">
        <ActivityIndicator size="large" color={colors.brandSecondary} />
      </View>
    );
  }

  if (!seen) return <Redirect href="/onboarding" />;
  return <Redirect href={user ? "/(tabs)/explore" : "/login"} />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceInverse,
    alignItems: "center",
    justifyContent: "center",
  },
});
