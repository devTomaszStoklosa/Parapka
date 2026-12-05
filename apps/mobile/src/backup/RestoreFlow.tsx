import { useState } from "react";
import { View } from "react-native";

import type { Profile } from "../data/profile";
import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { PinSetup } from "../onboarding/PinSetup";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { RestoreLookup } from "./RestoreLookup";
import type { FoundBackup } from "./restore-source";
import { wireRestore } from "./restore-wiring";

type Decision = "set" | "skipped";
interface Outcome {
  readonly profile: Profile;
  readonly adopted: boolean;
}

/** Where the flow is; the recovery key lives only in the steps that need it. */
type State =
  | { step: "lookup" }
  | { step: "found" | "pin" | "working" | "failed"; found: FoundBackup }
  | { step: "done"; outcome: Outcome };

const formatTime = (ms: number) =>
  new Intl.DateTimeFormat("pl-PL", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(ms);

function Found(props: {
  found: FoundBackup;
  onPin: () => void;
  onSkip: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <AppText>
        {t("backup.restore.found", { time: formatTime(props.found.updatedAt) })}
      </AppText>
      <AppText>{t("backup.restore.replaceNote")}</AppText>
      <AppText>{t("backup.restore.pinLead")}</AppText>
      <Button
        primary
        label={t("backup.restore.setPin")}
        onPress={props.onPin}
      />
      <Button label={t("backup.restore.skipPin")} onPress={props.onSkip} />
      <Button label={t("backup.restore.back")} onPress={props.onBack} />
    </>
  );
}

function Failed(props: { onRetry: () => void }) {
  return (
    <>
      <AlertText>{t("backup.restore.finishFailed")}</AlertText>
      <Button
        primary
        label={t("backup.restore.retry")}
        onPress={props.onRetry}
      />
    </>
  );
}

function Done(props: { outcome: Outcome; onClose: () => void }) {
  return (
    <>
      <AppText>{t("backup.restore.done.text")}</AppText>
      <AppText>{t("backup.restore.done.pair")}</AppText>
      {props.outcome.adopted ? null : (
        <AppText>{t("backup.restore.done.notAdopted")}</AppText>
      )}
      <Button
        primary
        label={t("backup.restore.done.close")}
        onPress={props.onClose}
      />
    </>
  );
}

function useRestore() {
  const platform = usePlatform();
  const [state, setState] = useState<State>({ step: "lookup" });
  const [decision, setDecision] = useState<Decision>("skipped");
  const run = (found: FoundBackup, chosen: Decision) => {
    setDecision(chosen);
    setState({ step: "working", found });
    wireRestore(platform)
      .finish(found, chosen)
      .then(
        (outcome) => {
          found.recoveryKey.fill(0);
          setState({ step: "done", outcome });
        },
        () => {
          setState({ step: "failed", found });
        },
      );
  };
  return { state, setState, decision, run };
}

function Panel(props: {
  state: Exclude<State, { step: "lookup" | "pin" }>;
  onFoundPin: () => void;
  onRestore: (found: FoundBackup) => void;
  onBack: () => void;
  onDone: (profile: Profile) => void;
}) {
  const { state } = props;
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText style={{ fontWeight: "bold" }} accessibilityRole="header">
        {t(
          state.step === "done"
            ? "backup.restore.done.title"
            : "backup.restore.title",
        )}
      </AppText>
      {state.step === "found" ? (
        <Found
          found={state.found}
          onPin={props.onFoundPin}
          onSkip={() => {
            props.onRestore(state.found);
          }}
          onBack={props.onBack}
        />
      ) : null}
      {state.step === "working" ? (
        <AppText accessibilityRole="alert">
          {t("backup.restore.working")}
        </AppText>
      ) : null}
      {state.step === "failed" ? (
        <Failed
          onRetry={() => {
            props.onRestore(state.found);
          }}
        />
      ) : null}
      {state.step === "done" ? (
        <Done
          outcome={state.outcome}
          onClose={() => {
            props.onDone(state.outcome.profile);
          }}
        />
      ) : null}
    </View>
  );
}

/** Restoring from a backup: lookup, the backup date, a new PIN, restoring. */
export function RestoreFlow(props: {
  onDone: (profile: Profile) => void;
  onCancel: () => void;
}) {
  const { state, setState, decision, run } = useRestore();
  if (state.step === "lookup") {
    return (
      <RestoreLookup
        onFound={(found) => {
          setState({ step: "found", found });
        }}
        onCancel={props.onCancel}
      />
    );
  }
  if (state.step === "pin") {
    const { found } = state;
    return (
      <PinSetup
        onDone={() => {
          run(found, "set");
        }}
        onBack={() => {
          setState({ step: "found", found });
        }}
      />
    );
  }
  return (
    <Panel
      state={state}
      onFoundPin={() => {
        if (state.step === "found")
          setState({ step: "pin", found: state.found });
      }}
      onRestore={(found) => {
        run(found, state.step === "failed" ? decision : "skipped");
      }}
      onBack={() => {
        if (state.step === "found") state.found.recoveryKey.fill(0);
        setState({ step: "lookup" });
      }}
      onDone={props.onDone}
    />
  );
}
