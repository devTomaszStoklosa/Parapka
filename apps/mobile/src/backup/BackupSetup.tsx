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
        label={t("backup.confirm.submit")}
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

function useSetup(onClose: () => void) {
  const platform = usePlatform();
  const [step, setStep] = useState<Step>("consent");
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
    wireBackup(platform)
      .enable(current.bytes)
      .then(finish, () => {
        finish("failed");
      });
  };
  const close = () => {
    wipe();
    onClose();
  };
  return { step, setStep, secret, result, enable, close };
}

/** Turning the backup on: consent, the key shown once, proof, enabling. */
export function BackupSetup(props: { onClose: () => void }) {
  const { step, setStep, secret, result, enable, close } = useSetup(
    props.onClose,
  );
  const go = (next: Step) => () => {
    setStep(next);
  };
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <AppText style={{ fontWeight: "bold" }} accessibilityRole="header">
        {t(TITLES[step])}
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
          onMatch={() => {
            enable(secret);
          }}
          onBack={go("key")}
        />
      ) : null}
      {step === "working" ? (
        <AppText accessibilityRole="alert">
          {t("backup.confirm.working")}
        </AppText>
      ) : null}
      {step === "done" ? (
        <>
          <AppText>
            {t(result === "done" ? "backup.done.text" : "backup.done.pending")}
          </AppText>
          <Button label={t("backup.done.close")} onPress={props.onClose} />
        </>
      ) : null}
    </View>
  );
}
