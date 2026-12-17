import { useEffect, useState } from "react";
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import {
  getEnrolledLevelAsync,
  SecurityLevel,
} from "expo-local-authentication";
import { getRandomBytes } from "expo-crypto";
import { base64urlEncode } from "@parapka/crypto";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { t } from "../i18n";
import { acceptBiometricProof } from "./pin-store";
import type { BiometryProps } from "./Biometry";

const SLOT = "parapka.biometry";
const OPTIONS = {
  requireAuthentication: true,
  authenticationPrompt: t("android.unlock"),
};

// The encrypted database holds the expected token. Reading its counterpart
// requires a strong biometric via a separate Android Keystore key.
function useToken(database: BiometryProps["database"]) {
  const [token, setToken] = useState<string | null>();

  useEffect(() => {
    void Promise.all([
      database.get("lock", "biometry"),
      getEnrolledLevelAsync(),
    ])
      .then(([saved, level]) => {
        if (typeof saved === "string") setToken(saved);
        else if (level === SecurityLevel.BIOMETRIC_STRONG) setToken(null);
      })
      .catch(() => undefined);
  }, [database]);
  return [token, setToken] as const;
}

async function changeToken(
  database: BiometryProps["database"],
  token: string | null,
) {
  if (token) {
    await SecureStore.deleteItemAsync(SLOT);
    await database.delete("lock", "biometry");
    return null;
  }
  const value = base64urlEncode(getRandomBytes(32));
  await SecureStore.setItemAsync(SLOT, value, OPTIONS);
  await database.put("lock", "biometry", value);
  return value;
}

export function Biometry({ database, onUnlock }: BiometryProps) {
  const [token, setToken] = useToken(database);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (token === undefined || (onUnlock && !token)) return null;
  const run = async () => {
    setFailed(false);
    setBusy(true);
    try {
      if (onUnlock) {
        const proof = await SecureStore.getItemAsync(SLOT, OPTIONS);
        if (
          !(await acceptBiometricProof(database, proof)) ||
          AppState.currentState !== "active"
        )
          throw new Error();
        onUnlock();
      } else {
        setToken(await changeToken(database, token));
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        label={t(
          onUnlock
            ? "android.unlock"
            : token
              ? "android.disable"
              : "android.enable",
        )}
        disabled={busy}
        onPress={() => void run()}
      />
      {failed && (
        <AppText accessibilityRole="alert">
          {t("android.biometryFailed")}
        </AppText>
      )}
    </>
  );
}
