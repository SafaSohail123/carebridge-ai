import React, { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import CBButton from "../components/CBButton";
import CBInput from "../components/CBInput";
import {
  Badge,
  Card,
  FadeInView,
  Notice,
  Page,
  PageTitle,
  SectionHeading,
} from "../components/ui";
import { Text, borderWidth, radius, useAppTheme } from "../theme";

type ExpenseCategory = "medicines" | "consultation" | "labs" | "hospital";

type ExpenseEntry = {
  id: string;
  label: string;
  category: ExpenseCategory;
  amount: number;
};

const CATEGORY_LABEL_KEYS: Record<ExpenseCategory, string> = {
  medicines: "budgetPage.categories.medicines",
  consultation: "budgetPage.categories.consultation",
  labs: "budgetPage.categories.labs",
  hospital: "budgetPage.categories.hospital",
};

const CATEGORIES: ExpenseCategory[] = ["medicines", "consultation", "labs", "hospital"];

export default function HealthcareBudgetScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  // Strictly in-memory session entries; zero invented prices or pre-populated amounts.
  const [entries, setEntries] = useState<ExpenseEntry[]>([]);
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("medicines");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");

  const total = useMemo(
    () => entries.reduce((sum, item) => sum + item.amount, 0),
    [entries]
  );

  const byCategory = useMemo(() => {
    const map: Record<ExpenseCategory, number> = {
      medicines: 0,
      consultation: 0,
      labs: 0,
      hospital: 0,
    };
    entries.forEach((e) => {
      map[e.category] += e.amount;
    });
    return map;
  }, [entries]);

  const handleAdd = () => {
    const cleanLabel = label.trim();
    const numeric = Number(amount.trim().replace(/,/g, ""));
    if (cleanLabel.length < 2 || !Number.isFinite(numeric) || numeric <= 0) {
      setError(t("budgetPage.validationError"));
      return;
    }
    setError("");
    setEntries((prev) => [
      {
        id: `exp-${Date.now()}`,
        label: cleanLabel,
        category,
        amount: Math.round(numeric * 100) / 100,
      },
      ...prev,
    ]);
    setLabel("");
    setAmount("");
  };

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("budgetPage.title")}
          subtitle={t("budgetPage.subtitle")}
        />

        <Notice icon="lock-closed-outline">{t("budgetPage.backendNotice")}</Notice>

        {/* Summary Card */}
        <Card>
          <View style={styles.summaryRow}>
            <View style={{ gap: 4 }}>
              <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
                {t("budgetPage.totalLabel")}
              </Text>
              <Text style={[styles.summaryTotal, { color: colors.primary }]}>
                PKR {total.toLocaleString("en-PK")}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end", gap: 6 }}>
              <Badge label={t("budgetPage.sessionBadge")} tone="info" />
              <Text style={[styles.summaryCount, { color: colors.textSecondary }]}>
                {t("budgetPage.itemCountLabel", { count: entries.length })}
              </Text>
            </View>
          </View>
        </Card>

        {/* Add Expense Form */}
        <View style={styles.section}>
          <SectionHeading title={t("budgetPage.formHeading")} />
          <Card>
            <View style={styles.formBody}>
              <CBInput
                label={t("budgetPage.labelField")}
                placeholder={t("budgetPage.labelPlaceholder")}
                value={label}
                onChangeText={(v) => {
                  setLabel(v);
                  if (error) setError("");
                }}
              />

              <View style={{ gap: 8 }}>
                <Text style={[styles.fieldLabel, { color: colors.text }]}>
                  {t("budgetPage.categoryField")}
                </Text>
                <View style={styles.catWrap}>
                  {CATEGORIES.map((cat) => {
                    const active = category === cat;
                    return (
                      <Pressable
                        key={cat}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => setCategory(cat)}
                        style={[
                          styles.catBtn,
                          {
                            borderColor: active ? colors.primary : colors.border,
                            backgroundColor: active ? colors.primaryLight : colors.surfaceAlt,
                          },
                          webPointer,
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 13.5,
                            fontWeight: active ? "700" : "500",
                            color: active ? colors.primary : colors.text,
                          }}
                        >
                          {t(CATEGORY_LABEL_KEYS[cat])}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <CBInput
                label={t("budgetPage.amountField")}
                placeholder={t("budgetPage.amountPlaceholder")}
                keyboardType="numeric"
                value={amount}
                onChangeText={(v) => {
                  setAmount(v);
                  if (error) setError("");
                }}
                error={error || undefined}
              />

              <View style={styles.formBtns}>
                <View style={{ flex: 1 }}>
                  <CBButton
                    title={t("budgetPage.addExpenseBtn")}
                    icon="add-circle-outline"
                    onPress={handleAdd}
                  />
                </View>
                {entries.length > 0 && (
                  <CBButton
                    title={t("budgetPage.resetBtn")}
                    variant="outline"
                    onPress={() => setEntries([])}
                  />
                )}
              </View>

              <Text style={[styles.note, { color: colors.textSecondary }]}>
                {t("budgetPage.noPricesInventedNote")}
              </Text>
            </View>
          </Card>
        </View>

        {/* Breakdown & Entries List */}
        {entries.length === 0 ? (
          <Card>
            <View style={styles.emptyWrap}>
              <View
                style={[styles.emptyIcon, { backgroundColor: colors.primaryLight }]}
              >
                <Ionicons name="wallet-outline" size={28} color={colors.primary} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {t("budgetPage.emptyTitle")}
              </Text>
              <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
                {t("budgetPage.emptyDesc")}
              </Text>
            </View>
          </Card>
        ) : (
          <View style={styles.section}>
            <SectionHeading title={t("budgetPage.breakdownHeading")} />
            <Card>
              <View style={styles.breakdownGrid}>
                {CATEGORIES.map((cat) => (
                  <View
                    key={cat}
                    style={[
                      styles.breakdownTile,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.breakdownLabel, { color: colors.textSecondary }]}>
                      {t(CATEGORY_LABEL_KEYS[cat])}
                    </Text>
                    <Text style={[styles.breakdownVal, { color: colors.text }]}>
                      PKR {byCategory[cat].toLocaleString("en-PK")}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>

            <SectionHeading title={t("budgetPage.listHeading")} />
            <View style={{ gap: 10 }}>
              {entries.map((e) => (
                <Card key={e.id}>
                  <View style={styles.entryRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.entryLabel, { color: colors.text }]}>
                        {e.label}
                      </Text>
                      <Text style={[styles.entryMeta, { color: colors.textSecondary }]}>
                        {t(CATEGORY_LABEL_KEYS[e.category])}
                      </Text>
                    </View>
                    <Text style={[styles.entryAmount, { color: colors.primary }]}>
                      PKR {e.amount.toLocaleString("en-PK")}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("budgetPage.removeBtn")}
                      onPress={() =>
                        setEntries((prev) => prev.filter((item) => item.id !== e.id))
                      }
                      style={[styles.iconRemove, { borderColor: colors.border }, webPointer]}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.error} />
                    </Pressable>
                  </View>
                </Card>
              ))}
            </View>
          </View>
        )}
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  summaryRow: {
    padding: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  summaryLabel: { fontSize: 13.5, fontWeight: "600" },
  summaryTotal: { fontSize: 28, fontWeight: "800" },
  summaryCount: { fontSize: 13 },
  formBody: { padding: 16, gap: 14 },
  fieldLabel: { fontSize: 14, fontWeight: "600" },
  catWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  catBtn: {
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: radius.full,
    borderWidth: borderWidth.thin,
    justifyContent: "center",
  },
  formBtns: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  note: { fontSize: 12.5, lineHeight: 18 },
  emptyWrap: { padding: 28, alignItems: "center", gap: 8 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  emptyDesc: { fontSize: 14, lineHeight: 21, textAlign: "center", maxWidth: 440 },
  breakdownGrid: {
    padding: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  breakdownTile: {
    flexGrow: 1,
    minWidth: 130,
    padding: 12,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    gap: 4,
  },
  breakdownLabel: { fontSize: 12.5, fontWeight: "600" },
  breakdownVal: { fontSize: 16, fontWeight: "700" },
  entryRow: {
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  entryLabel: { fontSize: 15, fontWeight: "600" },
  entryMeta: { fontSize: 12.5 },
  entryAmount: { fontSize: 15, fontWeight: "700" },
  iconRemove: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    alignItems: "center",
    justifyContent: "center",
  },
});
