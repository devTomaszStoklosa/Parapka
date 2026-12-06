import {
  formatRecoveryKey,
  generateRecoveryKey,
  type Sodium,
} from "@parapka/crypto";
import { useState } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button, Field } from "../onboarding/controls";
import { usePlatform } from "../platform/context";
import { AlertText } from "../ui/AlertText";
import { AppText } from "../ui/AppText";
import { spacing } from "../ui/theme";
import { groupsMatch, keyGroups, pickGroups } from "./key-check";
import { wireBackup } from "./wiring";

type Step = "consent" | "key" | "confirm" | "working" | "done";

const TITLES = {
  consent: "backup.consent.title",
  key: "backup.key.title",
  confirm: "backup.confirm.title",
  working: "backup.confirm.title",
  done: "backup.done.title",
} as const;

/** The recovery key lives only here, in the state of the flow. */
interface Secret {
  readonly bytes: Uint8Array;
  readonly text: string;
}

function newSecret(sodium: Sodium): Secret {
  const bytes = generateRecoveryKey(sodium);
  return { bytes, text: formatRecoveryKey(sodium, bytes) };
}

function Consent(props: { onAgree: () => void; onCancel: () => void }) {
  return (
    <>
      <AppText>{t("backup.consent.encrypted")}</AppText>
      <AppText>{t("backup.consent.blind")}</AppText>
      <AppText>{t("backup.consent.lost")}</AppText>
      <AppText>{t("backup.consent.off")}</AppText>
      <Button
        primary
        label={t("backup.consent.agree")}
        onPress={props.onAgree}
      />
      <Button label={t("backup.cancel")} onPress={props.onCancel} />
    </>
  );
}

function KeyStep(props: {
  text: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { fileShare } = usePlatform();
  const [failed, setFailed] = useState(false);
  const share = (action: () => Promise<void>) => {
    setFailed(false);
    action().catch(() => {
      setFailed(true);
    });
  };
  return (
    <>
      <AppText selectable style={{ fontFamily: "monospace" }}>
        {props.text}
      </AppText>
      <AppText>{t("backup.key.once")}</AppText>
      {fileShare ? (
        <>
          <Button
            label={t("backup.key.saveFile")}
            onPress={() => {
              share(() =>
                fileShare.shareFile({
                  name: t("backup.key.fileName"),
                  mimeType: "text/plain",
                  text: `${props.text}\n`,
                }),
              );
            }}
          />
          <Button
            label={t("backup.key.share")}
            onPress={() => {
              share(() => fileShare.shareText(props.text));
            }}
          />
        </>
      ) : null}
      {failed ? <AlertText>{t("backup.failed")}</AlertText> : null}
      <Button primary label={t("backup.key.saved")} onPress={props.onSaved} />
      <Button label={t("backup.cancel")} onPress={props.onCancel} />
    </>
  );
}

function ConfirmStep(props: {
  text: string;
  submit: "backup.rotate.submit" | "backup.confirm.submit";
  onMatch: () => void;
  onBack: () => void;
}) {
  const { sodium } = usePlatform();
  const [picks] = useState(() =>
    pickGroups(sodium, keyGroups(props.text).length),
  );
  const [answers, setAnswers] = useState(() => picks.map(() => ""));
  const [wrong, setWrong] = useState(false);
  return (
    <>
      <AppText>{t("backup.confirm.lead")}</AppText>
      {picks.map((pick, i) => (
        <Field
          key={pick}
          label={t("backup.confirm.group", { number: pick + 1 })}
          value={answers[i] ?? ""}
          onChange={(value) => {
            setAnswers(answers.map((old, j) => (j === i ? value : old)));
          }}
        />
      ))}
      {wrong ? <AlertText>{t("backup.confirm.wrong")}</AlertText> : null}
      <Button
        primary
        label={t(props.submit)}
        disabled={answers.some((answer) => answer.trim() === "")}
        onPress={() => {
          if (groupsMatch(props.text, picks, answers)) props.onMatch();
          else setWrong(true);
        }}
      />
      <Button label={t("backup.back")} onPress={props.onBack} />
    </>
  );
}

/** Labels that differ between turning the backup on and changing its key. */
const SETUP = {
  submit: "backup.confirm.submit",
  working: "backup.confirm.working",
  alert: (result: string) => result === "off",
  title: (step: Step, result: string) => {
    if (step === "done" && result === "off") return "backup.failedTitle";
    return TITLES[step];
  },
  doneText: (result: string) => {
    if (result === "off") return "backup.failed";
    return result === "done" ? "backup.done.text" : "backup.done.pending";
  },
} as const;

const ROTATE = {
  submit: "backup.rotate.submit",
  working: "backup.rotate.working",
  alert: (result: string) => result !== "done",
  title: (step: Step, result: string) => {
    if (step !== "done") return TITLES[step];
    return result === "done"
      ? "backup.rotate.doneTitle"
      : "backup.rotate.failedTitle";
  },
  doneText: (result: string) =>
    result === "done" ? "backup.rotate.doneText" : "backup.rotate.failed",
} as const;

function Done(props: {
  text: Parameters<typeof t>[0];
  alert: boolean;
  onClose: () => void;
}) {
  return (
    <>
      {props.alert ? (
        <AlertText>{t(props.text)}</AlertText>
      ) : (
        <AppText>{t(props.text)}</AppText>
      )}
      <Button label={t("backup.done.close")} onPress={props.onClose} />
    </>
  );
}

function useSetup(onClose: () => void, rotate = false) {
  const platform = usePlatform();
  const [step, setStep] = useState<Step>(rotate ? "key" : "consent");
  const [secret, setSecret] = useState<Secret | null>(() =>
    newSecret(platform.sodium),
  );
  const [result, setResult] = useState("");
  const wipe = () => {
    secret?.bytes.fill(0);
    setSecret(null);
  };
  const finish = (outcome: string) => {
    wipe();
    setResult(outcome);
    setStep("done");
  };
  const enable = (current: Secret) => {
    setStep("working");
    const backup = wireBackup(platform);
    (rotate ? backup.rotate(current.bytes) : backup.enable(current.bytes)).then(
      finish,
      () => {
        if (rotate) {
          finish("failed");
          return;
        }
        backup.status().then(
          (status) => {
            finish(status.enabled ? "failed" : "off");
          },
          () => {
            finish("off");
          },
        );
      },
    );
  };
  const close = () => {
    wipe();
    onClose();
  };
  return { step, setStep, secret, result, enable, close };
}

/** Turning the backup on: consent, the key shown once, proof, enabling. */
export function BackupSetup(props: { onClose: () => void; rotate?: boolean }) {
  const { step, setStep, secret, result, enable, close } = useSetup(
    props.onClose,
    props.rotate,
  );
  const go = (next: Step) => () => {
    setStep(next);
  };
  const mode = props.rotate ? ROTATE : SETUP;
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText style={{ fontWeight: "bold" }} accessibilityRole="header">
        {t(mode.title(step, result))}
      </AppText>
      {step === "consent" ? (
        <Consent onAgree={go("key")} onCancel={close} />
      ) : null}
      {step === "key" && secret ? (
        <KeyStep text={secret.text} onSaved={go("confirm")} onCancel={close} />
      ) : null}
      {step === "confirm" && secret ? (
        <ConfirmStep
          text={secret.text}
          submit={mode.submit}
          onMatch={() => {
            enable(secret);
          }}
          onBack={go("key")}
        />
      ) : null}
      {step === "working" ? (
        <AppText accessibilityRole="alert">{t(mode.working)}</AppText>
      ) : null}
      {step === "done" ? (
        <Done
          text={mode.doneText(result)}
          alert={mode.alert(result)}
          onClose={props.onClose}
        />
      ) : null}
    </View>
  );
}
