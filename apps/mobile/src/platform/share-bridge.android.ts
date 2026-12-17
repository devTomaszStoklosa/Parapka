import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Share } from "react-native";
import type { FileShare } from "./file-share";

export const androidShare: FileShare = {
  async shareText(message) {
    await Share.share({ message });
  },
  async shareFile({ name, text, mimeType }) {
    const file = new File(Paths.cache, name);
    try {
      await file.write(text);
      await Sharing.shareAsync(file.uri, { mimeType });
    } finally {
      if (file.exists) file.delete();
    }
  },
};
