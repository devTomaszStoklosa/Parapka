import { setStringAsync } from "expo-clipboard";

export async function copyToClipboard(text: string): Promise<void> {
  if (!(await setStringAsync(text))) throw new Error("Cannot copy invitation");
}
