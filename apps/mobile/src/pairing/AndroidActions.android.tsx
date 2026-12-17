import { useEffect, useRef, useState } from "react";
import { AppState, Modal, Share, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Button } from "../onboarding/controls";
import { AppText } from "../ui/AppText";
import { colors, spacing } from "../ui/theme";
import { t } from "../i18n";
import { parseInvitationLink } from "./invitation-link";

interface ScanProps {
  onRead: (value: string) => void;
}
function useScanner({ onRead }: ScanProps) {
  const [permission, request] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const scanning = useRef(false);
  const start = async () => {
    if (!permission?.granted && !(await request()).granted) return;
    if (AppState.currentState !== "active") return;
    scanning.current = true;
    setInvalid(false);
    setOpen(true);
  };
  const close = () => {
    scanning.current = false;
    setOpen(false);
  };
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") close();
    });
    return () => {
      listener.remove();
    };
  }, []);
  function read({ data }: { data: string }) {
    if (!scanning.current) return;
    if (data.length > 4096 || !parseInvitationLink(data)) {
      setInvalid(true);
      return;
    }
    close();
    onRead(data);
  }
  return { permission, open, invalid, start, close, read, setInvalid };
}
export function ScanInvitation(props: ScanProps) {
  const { permission, open, invalid, start, close, read, setInvalid } =
    useScanner(props);
  return (
    <>
      <Button
        label={t("android.scan")}
        onPress={() =>
          void start().catch(() => {
            setInvalid(true);
          })
        }
      />
      {permission && !permission.granted && !permission.canAskAgain && (
        <AppText>{t("android.cameraDenied")}</AppText>
      )}
      {invalid && !open && <AppText>{t("android.cameraFailed")}</AppText>}
      {open && (
        <Modal onRequestClose={close}>
          <View
            style={{
              flex: 1,
              padding: spacing.lg,
              gap: spacing.md,
              backgroundColor: colors.background,
            }}
          >
            <AppText variant="title">{t("android.scan")}</AppText>
            <CameraView
              style={{ flex: 1 }}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={read}
              onMountError={() => {
                close();
                setInvalid(true);
              }}
            />
            {invalid && (
              <AppText>{t("pairing.errors.invalidInvitation")}</AppText>
            )}
            <Button label={t("pairing.cancel")} onPress={close} />
          </View>
        </Modal>
      )}
    </>
  );
}

export function ShareInvitation({ link }: { link: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button
        label={t("android.share")}
        onPress={() => {
          setFailed(false);
          void Share.share({ message: link }).catch(() => {
            setFailed(true);
          });
        }}
      />
      {failed && <AppText>{t("android.shareFailed")}</AppText>}
    </>
  );
}
