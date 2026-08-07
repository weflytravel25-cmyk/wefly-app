import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import { AppState } from "react-native";
import { api } from "@/src/api/client";
import { storage } from "@/src/utils/storage";
import { useAuth } from "@/src/contexts/AuthContext";

/**
 * In-app unread tracker for community trip chats.
 *
 * - Keeps a per-trip `last_read_at` ISO timestamp in AsyncStorage under
 *   `wefly_chat_lastread` as a JSON map { trip_id -> iso }.
 * - Polls `POST /community/unread-summary` every 15s while the user is signed in
 *   and the app is foregrounded.
 * - Exposes `totalUnread`, `unreadByTrip`, `snippets`, `markRead(tripId)`.
 * - Emits a "new message" event (via subscription) whenever the unread count of a
 *   NON-active trip goes up — used by the app-wide toast banner.
 */

const READS_KEY = "wefly_chat_lastread";
const POLL_MS = 15_000;

export type TripUnread = {
  trip_id: string;
  title: string;
  destination?: string;
  cover_image_url?: string;
  unread_count: number;
  last_message: string;
  last_message_at: string | null;
  last_message_name?: string | null;
  last_message_by_me?: boolean;
};

type Listener = (evt: {
  trip: TripUnread;
  delta: number;
}) => void;

type UnreadCtx = {
  totalUnread: number;
  trips: TripUnread[];
  unreadByTrip: Record<string, number>;
  refresh: () => Promise<void>;
  markRead: (tripId: string, at?: string) => Promise<void>;
  /** Register a listener that fires when a NON-active trip receives a new msg. */
  subscribeIncoming: (l: Listener) => () => void;
  /** Which trip screen is currently open — silence toasts for that trip. */
  setActiveTripId: (id: string | null) => void;
};

const Ctx = createContext<UnreadCtx | undefined>(undefined);

export function UnreadProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [trips, setTrips] = useState<TripUnread[]>([]);
  const [totalUnread, setTotalUnread] = useState(0);
  const readsRef = useRef<Record<string, string>>({});
  const listenersRef = useRef<Set<Listener>>(new Set());
  const activeTripIdRef = useRef<string | null>(null);
  const prevCountsRef = useRef<Record<string, number>>({});
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const appStateRef = useRef<string>("active");
  const primedRef = useRef<boolean>(false);

  // Load per-trip last-read timestamps from AsyncStorage once
  useEffect(() => {
    (async () => {
      const raw = await storage.getItem<string>(READS_KEY, "");
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") readsRef.current = parsed;
        } catch {}
      }
    })();
  }, []);

  const persistReads = useCallback(async () => {
    await storage.setItem(READS_KEY, JSON.stringify(readsRef.current));
  }, []);

  const refresh = useCallback(async () => {
    if (!user) {
      setTrips([]);
      setTotalUnread(0);
      return;
    }
    try {
      const reads = Object.entries(readsRef.current).map(([trip_id, last_read_at]) => ({
        trip_id, last_read_at,
      }));
      const r = await api.communityUnreadSummary(reads);
      const incoming = r.trips || [];

      // Detect newly-arrived messages for trips other than the active one, then notify.
      if (primedRef.current) {
        for (const t of incoming) {
          const prev = prevCountsRef.current[t.trip_id] || 0;
          const now = t.unread_count || 0;
          if (
            now > prev &&
            !t.last_message_by_me &&
            activeTripIdRef.current !== t.trip_id
          ) {
            listenersRef.current.forEach((l) => l({ trip: t, delta: now - prev }));
          }
        }
      }
      prevCountsRef.current = Object.fromEntries(
        incoming.map((t: TripUnread) => [t.trip_id, t.unread_count || 0])
      );
      primedRef.current = true;

      setTrips(incoming);
      setTotalUnread(r.total_unread || 0);
    } catch {
      // Silent — will retry on next tick
    }
  }, [user]);

  // Start / stop polling based on auth + AppState
  useEffect(() => {
    if (!user) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      setTrips([]);
      setTotalUnread(0);
      primedRef.current = false;
      return;
    }
    // Initial fetch
    refresh();
    // Poll
    timerRef.current = setInterval(() => {
      if (appStateRef.current === "active") refresh();
    }, POLL_MS);

    const sub = AppState.addEventListener("change", (state) => {
      appStateRef.current = state;
      if (state === "active") refresh();
    });
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      sub.remove();
    };
  }, [user, refresh]);

  const markRead = useCallback(
    async (tripId: string, at?: string) => {
      readsRef.current[tripId] = at || new Date().toISOString();
      await persistReads();
      // Optimistically zero out the trip's unread count
      setTrips((prev) => prev.map((t) => (t.trip_id === tripId ? { ...t, unread_count: 0 } : t)));
      setTotalUnread((prev) => {
        const t = trips.find((x) => x.trip_id === tripId);
        return Math.max(0, prev - (t?.unread_count || 0));
      });
      prevCountsRef.current[tripId] = 0;
    },
    [persistReads, trips]
  );

  const subscribeIncoming = useCallback((l: Listener) => {
    listenersRef.current.add(l);
    return () => {
      listenersRef.current.delete(l);
    };
  }, []);

  const setActiveTripId = useCallback((id: string | null) => {
    activeTripIdRef.current = id;
  }, []);

  const unreadByTrip = useMemo(
    () => Object.fromEntries(trips.map((t) => [t.trip_id, t.unread_count])),
    [trips]
  );

  const value = useMemo<UnreadCtx>(
    () => ({
      totalUnread,
      trips,
      unreadByTrip,
      refresh,
      markRead,
      subscribeIncoming,
      setActiveTripId,
    }),
    [totalUnread, trips, unreadByTrip, refresh, markRead, subscribeIncoming, setActiveTripId]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useUnread(): UnreadCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useUnread must be inside UnreadProvider");
  return ctx;
}
