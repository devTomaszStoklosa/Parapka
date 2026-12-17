export function copyToClipboard(text: string): Promise<void> {
  // `navigator.clipboard` is missing outside secure contexts.
  const clipboard = globalThis.navigator.clipboard as Clipboard | undefined;
  return clipboard
    ? clipboard.writeText(text)
    : Promise.reject(new Error("No clipboard"));
}
