import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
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

type RelationKey = "parent" | "spouse" | "child" | "sibling" | "other";

type FamilyMemberDraft = {
  id: string;
  name: string;
  relation: RelationKey;
  age?: number;
};

const RELATION_LABEL_KEYS: Record<RelationKey, string> = {
  parent: "familyPage.relations.parent",
  spouse: "familyPage.relations.spouse",
  child: "familyPage.relations.child",
  sibling: "familyPage.relations.sibling",
  other: "familyPage.relations.other",
};

const RELATION_KEYS: RelationKey[] = ["parent", "spouse", "child", "sibling", "other"];

export default function FamilyMembersScreen() {
  const { colors } = useAppTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const webPointer = Platform.OS === "web" ? ({ cursor: "pointer" } as ViewStyle) : null;

  // Strictly in-memory session drafts (never persisted to AsyncStorage).
  const [members, setMembers] = useState<FamilyMemberDraft[]>([]);
  const [name, setName] = useState("");
  const [relation, setRelation] = useState<RelationKey>("parent");
  const [age, setAge] = useState("");
  const [error, setError] = useState("");

  const handleAdd = () => {
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError(t("familyPage.validationNameRequired"));
      return;
    }
    let parsedAge: number | undefined;
    if (age.trim()) {
      const n = Number(age.trim());
      if (!Number.isFinite(n) || n < 0 || n > 120) {
        setError(t("familyPage.validationAgeInvalid"));
        return;
      }
      parsedAge = Math.floor(n);
    }

    setError("");
    setMembers((prev) => [
      {
        id: `fam-${Date.now()}`,
        name: cleanName,
        relation,
        age: parsedAge,
      },
      ...prev,
    ]);
    setName("");
    setAge("");
  };

  return (
    <Page>
      <FadeInView style={{ gap: 20 }}>
        <PageTitle
          title={t("familyPage.title")}
          subtitle={t("familyPage.subtitle")}
        />

        <Notice icon="lock-closed-outline">{t("familyPage.backendNotice")}</Notice>

        {/* Add Session Draft Form */}
        <View style={styles.section}>
          <View style={styles.headingRow}>
            <SectionHeading title={t("familyPage.formHeading")} />
            <Badge label={t("familyPage.sessionBadge")} tone="info" />
          </View>
          <Card>
            <View style={styles.formBody}>
              <CBInput
                label={t("familyPage.nameLabel")}
                placeholder={t("familyPage.namePlaceholder")}
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  if (error) setError("");
                }}
              />

              <View style={{ gap: 8 }}>
                <Text style={[styles.fieldLabel, { color: colors.text }]}>
                  {t("familyPage.relationLabel")}
                </Text>
                <View style={styles.relationWrap}>
                  {RELATION_KEYS.map((key) => {
                    const active = relation === key;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => setRelation(key)}
                        style={[
                          styles.relBtn,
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
                          {t(RELATION_LABEL_KEYS[key])}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <CBInput
                label={t("familyPage.ageLabel")}
                placeholder={t("familyPage.agePlaceholder")}
                keyboardType="numeric"
                value={age}
                onChangeText={(v) => {
                  setAge(v);
                  if (error) setError("");
                }}
                error={error || undefined}
              />

              <CBButton
                title={t("familyPage.addBtn")}
                icon="person-add-outline"
                onPress={handleAdd}
              />

              <Text style={[styles.note, { color: colors.textSecondary }]}>
                {t("familyPage.sessionOnlyNote")}
              </Text>
            </View>
          </Card>
        </View>

        {/* Session Profiles List / Honest Empty State */}
        <View style={styles.section}>
          <SectionHeading
            title={t("familyPage.listHeading", { count: members.length })}
          />
          {members.length === 0 ? (
            <Card>
              <View style={styles.emptyWrap}>
                <View
                  style={[styles.emptyIcon, { backgroundColor: colors.primaryLight }]}
                >
                  <Ionicons name="people-outline" size={28} color={colors.primary} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                  {t("familyPage.emptyTitle")}
                </Text>
                <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>
                  {t("familyPage.emptyDesc")}
                </Text>
              </View>
            </Card>
          ) : (
            <View style={{ gap: 12 }}>
              {members.map((m) => (
                <Card key={m.id}>
                  <View style={styles.memberRow}>
                    <View
                      style={[styles.memberAvatar, { backgroundColor: colors.primaryLight }]}
                    >
                      <Ionicons name="person-outline" size={20} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={[styles.memberName, { color: colors.text }]}>
                        {m.name}
                      </Text>
                      <Text style={[styles.memberMeta, { color: colors.textSecondary }]}>
                        {t(RELATION_LABEL_KEYS[m.relation])}
                        {m.age !== undefined
                          ? ` · ${t("familyPage.ageValue", { age: m.age })}`
                          : ""}
                      </Text>
                    </View>
                    <View style={styles.memberActions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          router.push("/pharmacist?focus=symptoms" as never)
                        }
                        style={[
                          styles.smallBtn,
                          { borderColor: colors.primary, backgroundColor: colors.primaryLight },
                          webPointer,
                        ]}
                      >
                        <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.primary }}>
                          {t("familyPage.startSymptomCheckBtn")}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("familyPage.removeBtn")}
                        onPress={() =>
                          setMembers((prev) => prev.filter((item) => item.id !== m.id))
                        }
                        style={[
                          styles.iconRemove,
                          { borderColor: colors.border },
                          webPointer,
                        ]}
                      >
                        <Ionicons name="trash-outline" size={16} color={colors.error} />
                      </Pressable>
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          )}
        </View>
      </FadeInView>
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
  },
  formBody: { padding: 16, gap: 14 },
  fieldLabel: { fontSize: 14, fontWeight: "600" },
  relationWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  relBtn: {
    paddingHorizontal: 14,
    minHeight: 38,
    borderRadius: radius.full,
    borderWidth: borderWidth.thin,
    justifyContent: "center",
  },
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
  memberRow: {
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  memberAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  memberName: { fontSize: 15.5, fontWeight: "700" },
  memberMeta: { fontSize: 13 },
  memberActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  smallBtn: {
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    justifyContent: "center",
  },
  iconRemove: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    alignItems: "center",
    justifyContent: "center",
  },
});
