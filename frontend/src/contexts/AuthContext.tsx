import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { api, setToken, clearToken, getToken } from "../api/client";

WebBrowser.maybeCompleteAuthSession();

type User = {
  user_id: string;
  email: string;
  name: string;
  picture?: string | null;
};

type AuthState = {
  user: User | null;
  loading: boolean;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

const processedSessionIds = new Set<string>();

function extractSessionId(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/[?#&]session_id=([^&#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const capturedUrlRef = useRef<string | null>(null);

  const exchangeAndSet = useCallback(async (sessionId: string) => {
    if (processedSessionIds.has(sessionId)) return;
    processedSessionIds.add(sessionId);
    try {
      const resp = await api.exchangeSession(sessionId);
      await setToken(resp.session_token);
      setUser(resp.user);
    } catch (e) {
      console.warn("Session exchange failed", e);
    }
  }, []);

  const bootstrap = useCallback(async () => {
    // 1. Check URL for session_id (cold start / web)
    let initialUrl: string | null = null;
    try {
      initialUrl = await Linking.getInitialURL();
    } catch {}
    const webUrl =
      Platform.OS === "web" && typeof window !== "undefined" ? window.location.href : null;
    const sessionIdFromUrl =
      extractSessionId(webUrl) ||
      extractSessionId(initialUrl) ||
      extractSessionId(capturedUrlRef.current);

    if (sessionIdFromUrl) {
      await exchangeAndSet(sessionIdFromUrl);
      // Clean URL on web
      if (Platform.OS === "web" && typeof window !== "undefined") {
        try {
          const cleanUrl = window.location.origin + window.location.pathname;
          window.history.replaceState(window.history.state, "", cleanUrl);
        } catch {}
      }
    } else {
      // 2. Otherwise check existing token
      const token = await getToken();
      if (token) {
        try {
          const me = await api.me();
          setUser(me);
        } catch (e: any) {
          if (e?.status === 401) await clearToken();
        }
      }
    }
    setLoading(false);
  }, [exchangeAndSet]);

  useEffect(() => {
    const sub = Linking.addEventListener("url", (evt) => {
      capturedUrlRef.current = evt.url;
      const sid = extractSessionId(evt.url);
      if (sid) exchangeAndSet(sid);
    });
    bootstrap();
    return () => sub.remove();
  }, [bootstrap, exchangeAndSet]);

  const loginWithGoogle = useCallback(async () => {
    const redirectUrl =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.location.origin + "/"
        : Linking.createURL("");
    const authUrl = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;

    if (Platform.OS === "web") {
      if (typeof window !== "undefined") window.location.href = authUrl;
      return;
    }

    const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUrl);
    let cbUrl: string | null = null;
    if (result.type === "success" && (result as any).url) {
      cbUrl = (result as any).url;
    }
    cbUrl = cbUrl || capturedUrlRef.current;
    if (!cbUrl) {
      try {
        cbUrl = await Linking.getInitialURL();
      } catch {}
    }
    const sid = extractSessionId(cbUrl);
    if (sid) await exchangeAndSet(sid);
  }, [exchangeAndSet]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {}
    await clearToken();
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const me = await api.me();
      setUser(me);
    } catch {}
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, loginWithGoogle, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
