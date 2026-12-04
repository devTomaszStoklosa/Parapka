import { useEffect, useRef } from "react";
import { View } from "react-native";

import { t } from "../i18n";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import type { Inviter } from "./inviter";
import { SafetyCodeEnded } from "./safety-code";

export const WAITING_POLL_MS = 3_000;

interface PairingWaitingProps {
  load: () => Promise<string>;
  inviter: Pick<Inviter, "reject">;
  onReady: (code: string) => void;
  onEnded: (reason: "invalid" | "expired") => void;
  onCancel: () => void;
}

/** Asks for the safety code now and then until the other person answers. */
function usePollCode({
  load,
  onReady,
  onEnded,
}: Pick<PairingWaitingProps, "load" | "onReady" | "onEnded">) {
  const handlers = useRef({ onReady, onEnded });
  handlers.current = { onReady, onEnded };
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      load().then(
        (code) => {
          if (active) handlers.current.onReady(code);
        },
        (error: unknown) => {
          if (!active) return;
          if (error instanceof SafetyCodeEnded)
            handlers.current.onEnded(error.reason);
          else timer = setTimeout(tick, WAITING_POLL_MS);
        },
      );
    };
    tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [load]);
}

/** Waits for the other person to answer, and lets the person give up. */
export function PairingWaiting(props: PairingWaitingProps) {
  const { inviter, onCancel } = props;
  usePollCode(props);
  const cancel = () => {
    inviter.reject().then(onCancel, onCancel);
  };
  return (
    <View>
      <AppText>{t("pairing.waitingCode")}</AppText>
      <Button label={t("pairing.cancel")} onPress={cancel} />
    </View>
  );
}
