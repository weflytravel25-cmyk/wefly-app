import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { LogBox, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { StatusBar } from "expo-status-bar";

import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { AuthProvider } from "@/src/contexts/AuthContext";
import { CurrencyProvider } from "@/src/contexts/CurrencyContext";
import { UnreadProvider } from "@/src/contexts/UnreadContext";
import { TranslateProvider } from "@/src/contexts/TranslateContext";
import { ChatToast } from "@/src/components/ChatToast";
import { I18nProvider } from "@/src/i18n";

LogBox.ignoreAllLogs(true);

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useIconFonts();

  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync();
    }
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <TranslateProvider>
            <CurrencyProvider>
              <AuthProvider>
                <UnreadProvider>
                  <StatusBar style="dark" />
                  <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F8FAFC" } }}>
                    <Stack.Screen name="index" />
                    <Stack.Screen name="onboarding" />
                    <Stack.Screen name="login" />
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="itinerary/[id]" options={{ presentation: "card" }} />
                    <Stack.Screen name="community/[id]" options={{ presentation: "card" }} />
                    <Stack.Screen name="community/new" options={{ presentation: "modal" }} />
                    <Stack.Screen name="packages/index" options={{ presentation: "card" }} />
                    <Stack.Screen name="packages/[id]" options={{ presentation: "card" }} />
                    <Stack.Screen name="booking/[id]" options={{ presentation: "card" }} />
                  </Stack>
                  <ChatToast />
                </UnreadProvider>
              </AuthProvider>
            </CurrencyProvider>
          </TranslateProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
