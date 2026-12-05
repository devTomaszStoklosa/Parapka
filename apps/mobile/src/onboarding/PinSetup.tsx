import { useMemo } from "react";

import { t } from "../i18n";
import { PinScreen } from "../lock/PinScreen";
import { createPinStore } from "../lock/pin-store";
import { usePlatform } from "../platform/context";
import { Button } from "./controls";

export function PinSetup(props: { onDone: () => void; onBack: () => void }) {
  const { onDone, onBack } = props;
  const { database, sodium, clock } = usePlatform();
  const store = useMemo(
    () => createPinStore({ database, sodium, clock }),
    [database, sodium, clock],
  );
  return (
    <>
      <PinScreen
        mode="set"
        clock={clock}
        onSetPin={(pin) => store.setPin(pin)}
        onDone={onDone}
      />
      <Button label={t("onboarding.back")} onPress={onBack} />
    </>
  );
}
