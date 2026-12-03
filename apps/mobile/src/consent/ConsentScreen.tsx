import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";

import type { ProfileRepository } from "../data/profile-repository";
import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { colors, spacing } from "../ui/theme";
import {
  defaultConsent,
  NO_PROFILE,
  visibleCategories,
  type ConsentProfile,
} from "./consent-model";
import type { ConsentRepository } from "./consent-repository";
import { ConsentToggles } from "./ConsentToggles";

const ALWAYS_LOCAL = ["cycleDates", "wellbeing", "deviceSettings"] as const;

/** Data that never leaves the phone, as in the "nothing" rows of spec 4.1. */
function AlwaysLocalCard({ profile }: { profile: ConsentProfile }) {
  return (
    <>
      <Card tone="dark">
        <View style={{ gap: spacing.xs }}>
          <AppText
            accessibilityRole="header"
            style={{ color: colors.surface, fontWeight: "700" }}
          >
            {t("consent.alwaysLocal.title")}
          </AppText>
          {ALWAYS_LOCAL.map((item) => (
            <AppText key={item} style={{ color: colors.onDark }}>
              {`• ${t(`consent.alwaysLocal.${item}`)}`}
            </AppText>
          ))}
        </View>
      </Card>
      {profile.cycle === "yes" ? (
        <AppText>{t("cycleDetail.consentSentence")}</AppText>
      ) : null}
    </>
  );
}

function ConsentForm({
  profile,
  consent,
  onSaved,
}: {
  profile: ConsentProfile;
  consent: Pick<ConsentRepository, "save">;
  onSaved: () => void;
}) {
  const [states, setStates] = useState(() => defaultConsent(profile));
  const [failed, setFailed] = useState(false);
  const save = () => {
    setFailed(false);
    consent.save(states).then(onSaved, () => {
      setFailed(true);
    });
  };
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
    >
      <AppText variant="title" accessibilityRole="header">
        {t("consent.title")}
      </AppText>
      <AppText>{t("consent.intro")}</AppText>
      <AlwaysLocalCard profile={profile} />
      <AppText>{t("consent.always")}</AppText>
      <ConsentToggles
        categories={visibleCategories(profile)}
        states={states}
        onChange={(category, enabled) => {
          setStates((previous) => ({ ...previous, [category]: enabled }));
        }}
      />
      <AppText>{t("consent.deletion")}</AppText>
      <AppText>{t("consent.changeLater")}</AppText>
      {failed && (
        <AppText accessibilityRole="alert">{t("consent.saveFailed")}</AppText>
      )}
      <Button primary label={t("consent.save")} onPress={save} />
    </ScrollView>
  );
}

/** Shown to each person after the pair is confirmed, before the first synchronization. */
export function ConsentScreen({
  consent,
  profiles,
  onSaved,
}: {
  consent: Pick<ConsentRepository, "save">;
  profiles: Pick<ProfileRepository, "get">;
  onSaved: () => void;
}) {
  const [profile, setProfile] = useState<ConsentProfile | "loading" | "failed">(
    "loading",
  );
  useEffect(() => {
    let active = true;
    profiles.get().then(
      (saved) => {
        if (active) setProfile(saved ?? NO_PROFILE);
      },
      () => {
        if (active) setProfile("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [profiles]);

  if (profile === "loading") return null;
  if (profile === "failed") {
    return (
      <AppText accessibilityRole="alert">{t("consent.saveFailed")}</AppText>
    );
  }
  return <ConsentForm profile={profile} consent={consent} onSaved={onSaved} />;
}
