import React, { useEffect, useMemo, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, Modal, ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Calendar, LocaleConfig } from "react-native-calendars";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors, spacing, radius, fonts, shadows } from "@/src/theme/tokens";
import { useI18n, Lang } from "@/src/i18n";

// Configure locale strings for react-native-calendars
LocaleConfig.locales["en"] = {
  monthNames: [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ],
  monthNamesShort: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],
  dayNames: ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],
  dayNamesShort: ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],
};
LocaleConfig.locales["it"] = {
  monthNames: [
    "Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno",
    "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre",
  ],
  monthNamesShort: ["Gen","Feb","Mar","Apr","Mag","Giu","Lug","Ago","Set","Ott","Nov","Dic"],
  dayNames: ["Domenica","Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato"],
  dayNamesShort: ["Dom","Lun","Mar","Mer","Gio","Ven","Sab"],
};
LocaleConfig.locales["es"] = {
  monthNames: ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"],
  monthNamesShort: ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"],
  dayNames: ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"],
  dayNamesShort: ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"],
};
LocaleConfig.locales["fr"] = {
  monthNames: ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"],
  monthNamesShort: ["Jan","Fév","Mar","Avr","Mai","Juin","Juil","Août","Sep","Oct","Nov","Déc"],
  dayNames: ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"],
  dayNamesShort: ["Dim","Lun","Mar","Mer","Jeu","Ven","Sam"],
};
LocaleConfig.locales["de"] = {
  monthNames: ["Januar","Februar","März","April","Mai","Juni","Juli","August","September","Oktober","November","Dezember"],
  monthNamesShort: ["Jan","Feb","Mär","Apr","Mai","Jun","Jul","Aug","Sep","Okt","Nov","Dez"],
  dayNames: ["Sonntag","Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag"],
  dayNamesShort: ["So","Mo","Di","Mi","Do","Fr","Sa"],
};

function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + n);
  return toISO(dt);
}

function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  const A = new Date(ya, ma - 1, da).getTime();
  const B = new Date(yb, mb - 1, db).getTime();
  return Math.round((B - A) / (1000 * 60 * 60 * 24));
}

type Mode = "range" | "single";

export function DateRangePicker({
  visible,
  onClose,
  onConfirm,
  mode,
  initialStart,
  initialEnd,
  minDate,
}: {
  visible: boolean;
  onClose: () => void;
  onConfirm: (start: string, end?: string) => void;
  mode: Mode;
  initialStart?: string;
  initialEnd?: string;
  minDate?: string;
}) {
  const { t, lang } = useI18n();
  const [start, setStart] = useState<string | null>(initialStart || null);
  const [end, setEnd] = useState<string | null>(initialEnd || null);

  useEffect(() => {
    if (visible) {
      setStart(initialStart || null);
      setEnd(initialEnd || null);
    }
  }, [visible, initialStart, initialEnd]);

  // Apply locale
  LocaleConfig.defaultLocale = lang as Lang;

  const today = useMemo(() => toISO(new Date()), []);
  const effectiveMin = minDate || today;

  const onDayPress = (day: { dateString: string }) => {
    const ds = day.dateString;
    if (mode === "single") {
      setStart(ds);
      setEnd(null);
      return;
    }
    // Range logic
    if (!start || (start && end)) {
      // start fresh
      setStart(ds);
      setEnd(null);
    } else if (start && !end) {
      if (ds < start) {
        // If user picks earlier date, reset start
        setStart(ds);
        setEnd(null);
      } else if (ds === start) {
        // Minimum 1 night: allow single day means dep=ret => not allowed, force +1
        setEnd(addDays(start, 1));
      } else {
        setEnd(ds);
      }
    }
  };

  const markedDates = useMemo(() => {
    const marks: Record<string, any> = {};
    if (mode === "single") {
      if (start) {
        marks[start] = {
          selected: true,
          selectedColor: colors.brandPrimary,
          selectedTextColor: "#fff",
        };
      }
      return marks;
    }
    if (start && !end) {
      marks[start] = {
        startingDay: true,
        endingDay: true,
        color: colors.brandPrimary,
        textColor: "#fff",
      };
    } else if (start && end) {
      // Fill in between
      let cur = start;
      while (cur <= end) {
        marks[cur] = {
          color: colors.brandTertiary,
          textColor: colors.onBrandTertiary,
        };
        if (cur === start) {
          marks[cur] = {
            startingDay: true,
            color: colors.brandPrimary,
            textColor: "#fff",
          };
        } else if (cur === end) {
          marks[cur] = {
            endingDay: true,
            color: colors.brandPrimary,
            textColor: "#fff",
          };
        }
        cur = addDays(cur, 1);
        if (cur.length !== 10) break; // safety
      }
    }
    return marks;
  }, [start, end, mode]);

  const canConfirm =
    mode === "single" ? !!start : !!start && !!end && end > start;

  const nights = start && end ? daysBetween(start, end) : 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
      testID="date-picker-modal"
    >
      <SafeAreaView edges={["top", "bottom"]} style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.iconBtn} testID="date-close">
            <Ionicons name="close" size={24} color={colors.onSurface} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>
              {mode === "single"
                ? t("flights.cal.select.departure")
                : !start
                ? t("flights.cal.select.departure")
                : !end
                ? t("flights.cal.select.return")
                : `${nights} · ${t("flights.duration", { n: nights + 1 })}`}
            </Text>
            <View style={styles.sumRow}>
              <View style={styles.sumChip}>
                <Text style={styles.sumChipLabel}>{t("flights.form.depart")}</Text>
                <Text style={styles.sumChipValue}>{start || "—"}</Text>
              </View>
              {mode === "range" && (
                <>
                  <Ionicons name="arrow-forward" size={14} color={colors.onSurfaceTertiary} />
                  <View style={styles.sumChip}>
                    <Text style={styles.sumChipLabel}>{t("flights.form.return")}</Text>
                    <Text style={styles.sumChipValue}>{end || "—"}</Text>
                  </View>
                </>
              )}
            </View>
          </View>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
          <Calendar
            testID="calendar"
            minDate={effectiveMin}
            onDayPress={onDayPress}
            markingType={mode === "range" ? "period" : "dot"}
            markedDates={markedDates}
            firstDay={1}
            enableSwipeMonths
            hideExtraDays
            theme={{
              backgroundColor: colors.surface,
              calendarBackground: colors.surface,
              textSectionTitleColor: colors.onSurfaceTertiary,
              selectedDayBackgroundColor: colors.brandPrimary,
              selectedDayTextColor: "#fff",
              todayTextColor: colors.brandPrimary,
              dayTextColor: colors.onSurface,
              textDisabledColor: colors.borderStrong,
              arrowColor: colors.brandPrimary,
              monthTextColor: colors.onSurface,
              textDayFontFamily: fonts.body,
              textMonthFontFamily: fonts.displayBold,
              textDayHeaderFontFamily: fonts.mono,
              textDayFontSize: 15,
              textMonthFontSize: 17,
              textDayHeaderFontSize: 11,
            }}
          />
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            onPress={() => {
              setStart(null);
              setEnd(null);
            }}
            style={styles.clearBtn}
            hitSlop={12}
            testID="date-clear"
          >
            <Text style={styles.clearBtnText}>{t("flights.cal.clear")}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (!canConfirm || !start) return;
              onConfirm(start, mode === "range" ? end || undefined : undefined);
            }}
            disabled={!canConfirm}
            style={({ pressed }) => [
              styles.confirmBtn,
              !canConfirm && styles.confirmBtnDisabled,
              pressed && canConfirm && { opacity: 0.9 },
            ]}
            testID="date-confirm"
          >
            <Ionicons name="checkmark" size={18} color="#fff" />
            <Text style={styles.confirmBtnText}>{t("flights.cal.confirm")}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row", alignItems: "flex-start",
    paddingHorizontal: spacing.md, paddingBottom: spacing.md, paddingTop: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  iconBtn: { padding: 8, marginTop: 2 },
  headerTitle: {
    fontFamily: fonts.displayBold, fontSize: 16, fontWeight: "800",
    color: colors.onSurface, letterSpacing: 0.2,
  },
  sumRow: {
    flexDirection: "row", alignItems: "center", gap: 8,
    marginTop: spacing.sm,
  },
  sumChip: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1, borderColor: colors.border,
  },
  sumChipLabel: {
    fontFamily: fonts.mono, fontSize: 9, letterSpacing: 1.2,
    color: colors.brandPrimary, fontWeight: "700",
  },
  sumChipValue: {
    fontFamily: fonts.bodyBold, fontSize: 13,
    color: colors.onSurface, fontWeight: "700", marginTop: 2,
  },
  footer: {
    flexDirection: "row", alignItems: "center", gap: spacing.md,
    paddingHorizontal: spacing.xl, paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  clearBtn: {
    paddingHorizontal: spacing.md, paddingVertical: 10,
  },
  clearBtnText: {
    fontFamily: fonts.bodyBold, fontSize: 13,
    color: colors.error, fontWeight: "700", letterSpacing: 0.4,
  },
  confirmBtn: {
    flex: 1,
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, height: 52, borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
    ...shadows.card,
  },
  confirmBtnDisabled: { backgroundColor: colors.borderStrong },
  confirmBtnText: {
    color: "#fff", fontFamily: fonts.displayBold,
    fontSize: 15, fontWeight: "700", letterSpacing: 0.4,
  },
});
