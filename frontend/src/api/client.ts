import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const BASE_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const TOKEN_KEY = "wefly_session_token";

async function getToken(): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return typeof window !== "undefined" ? window.localStorage.getItem(TOKEN_KEY) : null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      window.localStorage.setItem(TOKEN_KEY, token);
    } catch {}
    return;
  }
  await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  if (Platform.OS === "web") {
    try {
      window.localStorage.removeItem(TOKEN_KEY);
    } catch {}
    return;
  }
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function request<T = any>(
  path: string,
  options: RequestInit = {},
  auth: boolean = false
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };
  if (auth) {
    const token = await getToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE_URL}/api${path}`, { ...options, headers });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const j = await res.json();
      detail = j?.detail || detail;
    } catch {}
    const err: any = new Error(detail);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const api = {
  // Auth
  exchangeSession: (session_id: string) =>
    request<{ session_token: string; user: any }>("/auth/session", {
      method: "POST",
      body: JSON.stringify({ session_id }),
    }),
  me: () => request<any>("/auth/me", { method: "GET" }, true),
  logout: () => request("/auth/logout", { method: "POST" }, true),

  // Explore
  trending: () => request<{ destinations: any[] }>("/explore/trending"),
  deals: () => request<{ deals: any[] }>("/explore/deals"),

  // Itineraries
  generate: (payload: {
    destination: string;
    duration_days: number;
    budget: string;
    interests: string[];
    departure_city?: string;
    language?: string;
    travel_dates?: string;
  }) => request<any>("/itineraries/generate", { method: "POST", body: JSON.stringify(payload) }, true),
  getItinerary: (id: string) => request<any>(`/itineraries/${id}`),
  listMine: () => request<{ itineraries: any[] }>("/itineraries/mine/list", { method: "GET" }, true),
  save: (itinerary_id: string) =>
    request("/itineraries/save", {
      method: "POST",
      body: JSON.stringify({ itinerary_id }),
    }, true),
  unsave: (itinerary_id: string) =>
    request(`/itineraries/${itinerary_id}`, { method: "DELETE" }, true),

  // Road trip
  generateRoadTrip: (payload: {
    stops: { city: string; days: number }[];
    budget: string;
    interests: string[];
    departure_city?: string;
    language?: string;
    travel_dates?: string;
  }) => request<any>("/road-trips/generate", { method: "POST", body: JSON.stringify(payload) }, true),

  // Refinement chat
  refineItinerary: (id: string, message: string) =>
    request<any>(`/itineraries/${id}/refine`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }, true),

  // Flight price monitor
  monitorFlight: (payload: {
    origin_city: string;
    destination_city: string;
    departure_date?: string;
    return_date?: string;
    trip_type?: "one_way" | "round_trip";
    cabin_class?: "economy" | "premium_economy" | "business" | "first";
    travel_month?: string;
    language?: string;
  }) => request<any>("/flights/monitor", { method: "POST", body: JSON.stringify(payload) }),
  addFlightWatch: (payload: {
    origin_city: string;
    destination_city: string;
    departure_date?: string;
    return_date?: string;
    trip_type?: "one_way" | "round_trip";
    cabin_class?: "economy" | "premium_economy" | "business" | "first";
    travel_month?: string;
    target_price_eur?: number;
  }) => request<{ watch_id: string }>("/flights/watchlist", { method: "POST", body: JSON.stringify(payload) }, true),
  listFlightWatches: () =>
    request<{ watches: any[] }>("/flights/watchlist", { method: "GET" }, true),
  removeFlightWatch: (watch_id: string) =>
    request(`/flights/watchlist/${watch_id}`, { method: "DELETE" }, true),

  // Community
  listCommunityTrips: () => request<{ trips: any[] }>("/community/trips", { method: "GET" }, true),
  getCommunityTrip: (id: string) => request<any>(`/community/trips/${id}`, { method: "GET" }, true),
  createCommunityTrip: (payload: any) =>
    request<any>("/community/trips", { method: "POST", body: JSON.stringify(payload) }, true),
  joinCommunityTrip: (id: string) =>
    request<any>(`/community/trips/${id}/join`, { method: "POST" }, true),
  leaveCommunityTrip: (id: string) =>
    request<any>(`/community/trips/${id}/leave`, { method: "POST" }, true),

  // Community chat
  listCommunityMessages: (id: string, since?: string) =>
    request<{ messages: any[] }>(
      `/community/trips/${id}/messages${since ? `?since=${encodeURIComponent(since)}` : ""}`,
      { method: "GET" },
      true
    ),
  postCommunityMessage: (id: string, content: string) =>
    request<any>(`/community/trips/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ content }),
    }, true),

  // Community AI itinerary assistant
  communityAssistItinerary: (payload: {
    destination: string;
    start_date: string;
    end_date: string;
    vibe?: string;
    hint?: string;
    language?: string;
  }) =>
    request<{ title_suggestion: string; description: string; highlights: string[] }>(
      "/community/assist-itinerary",
      { method: "POST", body: JSON.stringify(payload) },
      true
    ),

  // Packages
  listPackages: () => request<{ packages: any[] }>("/packages"),
  getPackage: (id: string) => request<any>(`/packages/${id}`),

  // Payments
  createCheckout: (payload: { package_id: string; billing_email: string; app_redirect_url: string }) =>
    request<{ booking_id: string; checkout_url: string }>(
      "/payments/checkout-session",
      { method: "POST", body: JSON.stringify(payload) },
      true
    ),
  getBooking: (booking_id: string) =>
    request<any>(`/bookings/${booking_id}`, { method: "GET" }, true),
  listMyBookings: () => request<{ bookings: any[] }>("/bookings/mine/list", { method: "GET" }, true),
};

export { getToken };
