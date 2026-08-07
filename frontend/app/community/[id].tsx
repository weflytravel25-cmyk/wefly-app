import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, Alert,
  TextInput, Platform, KeyboardAvoidingView,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { api } from "@/src/api/client";
import { useI18n } from "@/src/i18n";
import { useAuth } from "@/src/contexts/AuthContext";
import { useUnread } from "@/src/contexts/UnreadContext";
import { useAutoTranslate } from "@/src/contexts/TranslateContext";
import { shareTrip } from "@/src/utils/shareTrip";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";

const VIBE_COLORS: Record<string, string> = {
  chill: "#10B981", party: "#EC4899", cultural: "#8B5CF6", adventure: "#F59E0B",
};

type ChatMessage = {
  message_id: string;
  user_id: string;
  name: string;
  picture?: string | null;
  content: string;
  created_at: string;
};

const POLL_MS = 7000;

export default function CommunityDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const { user } = useAuth();
  const { markRead, setActiveTripId, refresh: refreshUnread } = useUnread();
  const { translate } = useAutoTranslate();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [trip, setTrip] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<ScrollView | null>(null);
  const lastSeenRef = useRef<string | null>(null);

  // Load trip
  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api.getCommunityTrip(String(id))
      .then(setTrip).catch(() => {}).finally(() => setLoading(false));
  }, [id]);

  const isJoined: boolean = !!trip?.joined_by_me;
  const tripId: string | undefined = trip?.trip_id;

  // Load / poll chat when joined
  const fetchChat = useCallback(async (fresh: boolean = false) => {
    if (!tripId || !isJoined) return;
    try {
      const since = fresh ? undefined : lastSeenRef.current || undefined;
      const r = await api.listCommunityMessages(tripId, since);
      const incoming = r?.messages || [];
      if (fresh) {
        setMessages(incoming);
      } else if (incoming.length) {
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.message_id));
          const merged = [...prev];
          for (const m of incoming) if (!seen.has(m.message_id)) merged.push(m);
          return merged;
        });
      }
      const last = incoming.length ? incoming[incoming.length - 1] : null;
      if (last) lastSeenRef.current = last.created_at;
    } catch {
      // silent
    }
  }, [tripId, isJoined]);

  // First chat load + polling
  useEffect(() => {
    if (!tripId || !isJoined) return;
    setChatLoading(true);
    fetchChat(true).finally(() => setChatLoading(false));
    const timer = setInterval(() => { fetchChat(false); }, POLL_MS);
    return () => clearInterval(timer);
  }, [tripId, isJoined, fetchChat]);

  // Mark this trip as read while it's open and suppress toasts for it
  useEffect(() => {
    if (!tripId || !isJoined) return;
    setActiveTripId(tripId);
    markRead(tripId);
    return () => {
      setActiveTripId(null);
      // Mark as read again on unmount with the latest seen timestamp
      markRead(tripId, lastSeenRef.current || undefined);
      refreshUnread();
    };
  }, [tripId, isJoined, markRead, setActiveTripId, refreshUnread]);

  // Keep the read cursor bumped whenever new incoming messages are seen
  useEffect(() => {
    if (!tripId || !isJoined || !messages.length) return;
    const last = messages[messages.length - 1];
    if (last?.created_at) markRead(tripId, last.created_at);
  }, [messages.length, tripId, isJoined, markRead, messages]);

  // Auto-scroll on new messages
  useEffect(() => {
    if (!messages.length) return;
    const tm = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(tm);
  }, [messages.length]);

  const toggleJoin = async () => {
    if (!trip) return;
    setBusy(true);
    try {
      const updated = trip.joined_by_me
        ? await api.leaveCommunityTrip(trip.trip_id)
        : await api.joinCommunityTrip(trip.trip_id);
      setTrip(updated);
      if (!updated.joined_by_me) {
        setMessages([]);
        lastSeenRef.current = null;
      }
    } catch (e: any) {
      Alert.alert("Oops", e?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    const content = draft.trim();
    if (!content || !tripId || sending) return;
    setSending(true);
    setDraft("");
    try {
      const msg = await api.postCommunityMessage(tripId, content);
      setMessages((prev) => [...prev, msg]);
      lastSeenRef.current = msg.created_at;
    } catch (e: any) {
      Alert.alert("Oops", e?.message || "Failed to send");
      setDraft(content);
    } finally {
      setSending(false);
    }
  };

  const isCreator = trip?.creator_user_id === user?.user_id;

  const groupedMessages = useMemo(() => {
    // Group consecutive messages by same author (visual grouping)
    return messages.map((m, i) => {
      const prev = messages[i - 1];
      const mine = m.user_id === user?.user_id;
      const grouped = prev && prev.user_id === m.user_id;
      return { ...m, mine, grouped };
    });
  }, [messages, user?.user_id]);

  if (loading || !trip) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color={colors.brandSecondary} />
      </View>
    );
  }

  const vibeColor = VIBE_COLORS[trip.vibe] || colors.brandSecondary;
  const isFull = trip.spots_left === 0 && !trip.joined_by_me;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={0}
      testID="community-detail"
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: isJoined ? 140 : 120 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.hero}>
          <Image source={{ uri: trip.cover_image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          <LinearGradient
            colors={["rgba(11,17,32,0.2)", "rgba(11,17,32,0.85)"]}
            style={StyleSheet.absoluteFillObject}
          />
          <SafeAreaView edges={["top"]} style={styles.heroTop}>
            <Pressable
              onPress={() => router.back()}
              style={styles.backBtn}
              hitSlop={12}
              testID="back-button"
            >
              <Ionicons name="chevron-back" size={22} color="#fff" />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable
              onPress={() =>
                shareTrip({
                  emoji: "✈️",
                  title: trip.title,
                  subtitle: `${trip.destination} · ${trip.start_date} → ${trip.end_date}${
                    typeof trip.spots_left === "number" ? ` · ${trip.spots_left} spots left` : ""
                  }`,
                  path: `/community/${trip.trip_id}`,
                })
              }
              style={styles.backBtn}
              hitSlop={12}
              testID="share-button"
            >
              <Ionicons name="share-outline" size={20} color="#fff" />
            </Pressable>
          </SafeAreaView>

          <View style={styles.heroContent}>
            {trip.vibe && (
              <View style={[styles.vibePill, { backgroundColor: vibeColor }]}>
                <Text style={styles.vibeText}>{trip.vibe.toUpperCase()}</Text>
              </View>
            )}
            <Text style={styles.destText}>{translate(trip.destination).toUpperCase()}</Text>
            <Text style={styles.titleText}>{translate(trip.title)}</Text>
          </View>
        </View>

        <View style={styles.body}>
          {/* Creator + dates */}
          <View style={styles.metaCard}>
            <View style={styles.metaRow}>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>{t("community.by")}</Text>
                <View style={styles.creatorInline}>
                  {trip.creator_picture ? (
                    <Image source={{ uri: trip.creator_picture }} style={styles.creatorSmall} contentFit="cover" />
                  ) : (
                    <View style={[styles.creatorSmall, { backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" }]}>
                      <Text style={{ color: "#fff", fontWeight: "800" }}>{trip.creator_name?.[0]}</Text>
                    </View>
                  )}
                  <Text style={styles.creatorInlineName} numberOfLines={1}>{trip.creator_name}</Text>
                </View>
              </View>
              <View style={styles.metaCell}>
                <Text style={styles.metaLabel}>{t("community.dates")}</Text>
                <Text style={styles.metaValue}>{trip.start_date}</Text>
                <Text style={styles.metaValueSub}>→ {trip.end_date}</Text>
              </View>
            </View>
          </View>

          {/* Description */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t("community.description")}</Text>
            <Text style={styles.description}>{translate(trip.description)}</Text>
          </View>

          {/* Participants */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {t("community.participants", { n: trip.participants_count })}
            </Text>
            <View style={styles.participantsGrid}>
              {trip.participants.map((p: any) => (
                <View key={p.user_id} style={styles.participantCard}>
                  {p.picture ? (
                    <Image source={{ uri: p.picture }} style={styles.pAvatar} contentFit="cover" />
                  ) : (
                    <View style={[styles.pAvatar, { backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" }]}>
                      <Text style={{ color: "#fff", fontWeight: "800", fontSize: 18 }}>{p.name?.[0]?.toUpperCase()}</Text>
                    </View>
                  )}
                  <Text style={styles.pName} numberOfLines={1}>{p.name}</Text>
                </View>
              ))}
              {Array.from({ length: Math.max(0, trip.spots_left) }).slice(0, 6).map((_, i) => (
                <View key={`slot-${i}`} style={[styles.participantCard, styles.slotEmpty]}>
                  <View style={styles.slotEmptyAvatar}>
                    <Ionicons name="add" size={22} color={colors.onSurfaceTertiary} />
                  </View>
                  <Text style={styles.slotEmptyText}>Free</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Group chat */}
          <View style={styles.section}>
            <View style={styles.chatHeader}>
              <Text style={styles.sectionTitle}>{t("community.chat.title")}</Text>
              {isJoined && (
                <View style={styles.liveDot}>
                  <View style={styles.liveDotInner} />
                  <Text style={styles.liveDotText}>LIVE</Text>
                </View>
              )}
            </View>

            {!isJoined ? (
              <View style={styles.chatLocked} testID="chat-locked">
                <Ionicons name="lock-closed" size={16} color={colors.onSurfaceTertiary} />
                <Text style={styles.chatLockedText}>{t("community.chat.locked")}</Text>
              </View>
            ) : (
              <View style={styles.chatBox} testID="chat-box">
                {chatLoading && !messages.length ? (
                  <View style={styles.chatEmpty}>
                    <ActivityIndicator color={colors.brandPrimary} />
                  </View>
                ) : !messages.length ? (
                  <View style={styles.chatEmpty}>
                    <Text style={styles.chatEmptyText}>{t("community.chat.empty")}</Text>
                  </View>
                ) : (
                  <View style={{ gap: 8 }}>
                    {groupedMessages.map((m) => (
                      <MessageBubble key={m.message_id} m={m} />
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Sticky bottom: chat composer OR join CTA */}
      {isJoined ? (
        <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <View style={styles.composerRow}>
            <TextInput
              testID="chat-input"
              value={draft}
              onChangeText={setDraft}
              placeholder={t("community.chat.ph")}
              placeholderTextColor={colors.onSurfaceTertiary}
              style={styles.composerInput}
              multiline
              maxLength={500}
              onSubmitEditing={sendMessage}
              blurOnSubmit={false}
            />
            <Pressable
              onPress={sendMessage}
              disabled={!draft.trim() || sending}
              hitSlop={12}
              testID="chat-send"
              style={({ pressed }) => [
                styles.sendBtn,
                (!draft.trim() || sending) && styles.sendBtnDisabled,
                pressed && draft.trim() && { opacity: 0.85 },
              ]}
            >
              {sending
                ? <ActivityIndicator size="small" color="#fff" />
                : <Ionicons name="paper-plane" size={16} color="#fff" />}
            </Pressable>
          </View>
          {!isCreator && (
            <Pressable
              onPress={toggleJoin}
              disabled={busy}
              hitSlop={8}
              testID="leave-btn"
              style={styles.leaveInline}
            >
              {busy
                ? <ActivityIndicator size="small" color={colors.error} />
                : <Text style={styles.leaveInlineText}>{t("community.leave")}</Text>}
            </Pressable>
          )}
        </View>
      ) : (
        <View style={[styles.stickyCta, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          {!isCreator ? (
            <Pressable
              onPress={toggleJoin}
              disabled={busy || isFull}
              style={({ pressed }) => [
                styles.cta,
                isFull && styles.ctaDisabled,
                pressed && !isFull && { opacity: 0.9 },
              ]}
              testID="join-btn"
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : isFull ? (
                <Text style={styles.ctaText}>{t("community.full")}</Text>
              ) : (
                <>
                  <Ionicons name="paper-plane" size={16} color="#fff" />
                  <Text style={styles.ctaText}>{t("community.join")}</Text>
                </>
              )}
            </Pressable>
          ) : (
            <View style={[styles.cta, { backgroundColor: colors.surfaceTertiary }]}>
              <Ionicons name="star" size={16} color={colors.brandPrimary} />
              <Text style={[styles.ctaText, { color: colors.onSurface }]}>You created this trip</Text>
            </View>
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function MessageBubble({
  m,
}: {
  m: ChatMessage & { mine: boolean; grouped: boolean };
}) {
  return (
    <View style={[styles.bubbleRow, m.mine ? styles.bubbleRowMine : styles.bubbleRowTheirs]}>
      {!m.mine && (
        <View style={styles.bubbleAvatarWrap}>
          {!m.grouped ? (
            m.picture ? (
              <Image source={{ uri: m.picture }} style={styles.bubbleAvatar} contentFit="cover" />
            ) : (
              <View style={[styles.bubbleAvatar, { backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" }]}>
                <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>
                  {m.name?.[0]?.toUpperCase() || "?"}
                </Text>
              </View>
            )
          ) : (
            <View style={styles.bubbleAvatar} />
          )}
        </View>
      )}
      <View style={{ maxWidth: "78%" }}>
        {!m.mine && !m.grouped && (
          <Text style={styles.bubbleName} numberOfLines={1}>{m.name}</Text>
        )}
        <View style={[
          styles.bubble,
          m.mine ? styles.bubbleMine : styles.bubbleTheirs,
        ]}>
          <Text style={[styles.bubbleText, m.mine && { color: colors.onBrandSecondary }]}>
            {m.content}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  loadingRoot: {
    flex: 1, backgroundColor: colors.surfaceInverse,
    alignItems: "center", justifyContent: "center",
  },
  hero: { height: 320, position: "relative" },
  heroTop: { flexDirection: "row", paddingHorizontal: spacing.md },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: "rgba(11,17,32,0.35)",
    alignItems: "center", justifyContent: "center",
  },
  heroContent: {
    position: "absolute", bottom: spacing.xl,
    left: spacing.xl, right: spacing.xl,
  },
  vibePill: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md, paddingVertical: 4,
    borderRadius: radius.pill, marginBottom: spacing.sm,
  },
  vibeText: {
    color: "#fff", fontFamily: fonts.displayBold, fontSize: 10,
    fontWeight: "800", letterSpacing: 1.4,
  },
  destText: {
    color: colors.brandTertiary, fontFamily: fonts.mono,
    fontSize: 11, letterSpacing: 2, marginBottom: 6,
  },
  titleText: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 32, fontWeight: "800", lineHeight: 36, letterSpacing: -0.5,
  },
  body: { padding: spacing.xl },
  metaCard: {
    backgroundColor: colors.surfaceInverse,
    borderRadius: radius.lg, padding: spacing.lg,
    marginBottom: spacing.xl,
    ...shadows.card,
  },
  metaRow: { flexDirection: "row", gap: spacing.lg },
  metaCell: { flex: 1 },
  metaLabel: {
    fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.4,
    color: colors.brandSecondary, marginBottom: 6,
  },
  metaValue: { color: "#fff", fontFamily: fonts.displayBold, fontSize: 14, fontWeight: "700" },
  metaValueSub: { color: "rgba(255,255,255,0.6)", fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  creatorInline: { flexDirection: "row", alignItems: "center", gap: 8 },
  creatorSmall: { width: 28, height: 28, borderRadius: 14 },
  creatorInlineName: {
    color: "#fff", fontFamily: fonts.displayBold, fontWeight: "700", fontSize: 14,
    maxWidth: 110,
  },
  section: { marginBottom: spacing.xl },
  sectionTitle: {
    fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2,
    color: colors.brandPrimary, marginBottom: spacing.md,
    textTransform: "uppercase",
  },
  description: {
    fontFamily: fonts.body, fontSize: 15,
    color: colors.onSurface, lineHeight: 22,
  },
  participantsGrid: {
    flexDirection: "row", flexWrap: "wrap", gap: spacing.md,
  },
  participantCard: { alignItems: "center", width: 72 },
  pAvatar: { width: 56, height: 56, borderRadius: 28, marginBottom: 6 },
  pName: {
    fontFamily: fonts.bodyBold, fontSize: 12,
    color: colors.onSurface, fontWeight: "600",
    maxWidth: 72,
  },
  slotEmpty: { opacity: 0.6 },
  slotEmptyAvatar: {
    width: 56, height: 56, borderRadius: 28,
    borderWidth: 2, borderStyle: "dashed",
    borderColor: colors.borderStrong,
    alignItems: "center", justifyContent: "center",
    marginBottom: 6,
  },
  slotEmptyText: {
    fontFamily: fonts.mono, fontSize: 10,
    color: colors.onSurfaceTertiary, letterSpacing: 1,
  },

  // Chat
  chatHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  liveDot: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTertiary,
  },
  liveDotInner: {
    width: 6, height: 6, borderRadius: 3,
    backgroundColor: "#10B981",
  },
  liveDotText: {
    fontFamily: fonts.mono, fontSize: 9, letterSpacing: 1.2,
    color: colors.onBrandTertiary, fontWeight: "700",
  },
  chatLocked: {
    flexDirection: "row", alignItems: "center", gap: 8,
    padding: spacing.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  chatLockedText: {
    fontFamily: fonts.body, fontSize: 13, color: colors.onSurfaceTertiary,
    flex: 1,
  },
  chatBox: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
    padding: spacing.md, minHeight: 120,
  },
  chatEmpty: {
    alignItems: "center", justifyContent: "center",
    paddingVertical: spacing.xl,
  },
  chatEmptyText: {
    fontFamily: fonts.body, fontSize: 13,
    color: colors.onSurfaceTertiary,
  },
  bubbleRow: {
    flexDirection: "row", alignItems: "flex-end", gap: 6,
  },
  bubbleRowMine: { justifyContent: "flex-end" },
  bubbleRowTheirs: { justifyContent: "flex-start" },
  bubbleAvatarWrap: { width: 28 },
  bubbleAvatar: { width: 28, height: 28, borderRadius: 14 },
  bubbleName: {
    fontFamily: fonts.bodyBold, fontSize: 11,
    color: colors.onSurfaceTertiary,
    marginBottom: 2, marginLeft: 10, fontWeight: "700",
  },
  bubble: {
    paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 16,
    ...shadows.soft,
  },
  bubbleMine: {
    backgroundColor: colors.brandSecondary,
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    backgroundColor: "#fff",
    borderWidth: 1, borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    fontFamily: fonts.body, fontSize: 14,
    color: colors.onSurface, lineHeight: 19,
  },

  // Composer
  composerWrap: {
    position: "absolute", left: 0, right: 0, bottom: 0,
    paddingHorizontal: spacing.md, paddingTop: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  composerRow: {
    flexDirection: "row", alignItems: "flex-end", gap: spacing.sm,
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    fontFamily: fonts.body, fontSize: 15,
    color: colors.onSurface,
  },
  sendBtn: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: "center", justifyContent: "center",
    backgroundColor: colors.brandPrimary,
    ...shadows.soft,
  },
  sendBtnDisabled: {
    backgroundColor: colors.borderStrong,
  },
  leaveInline: {
    alignSelf: "center",
    marginTop: 6, paddingVertical: 4, paddingHorizontal: 10,
  },
  leaveInlineText: {
    fontFamily: fonts.bodyBold, fontSize: 12,
    color: colors.error, letterSpacing: 0.3,
  },

  // Join CTA
  stickyCta: {
    position: "absolute", left: 0, right: 0, bottom: 0,
    padding: spacing.xl,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  cta: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.sm, height: 56, borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
    ...shadows.card,
  },
  ctaDisabled: { backgroundColor: colors.borderStrong },
  ctaText: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 15, fontWeight: "700", letterSpacing: 0.3,
  },
});
