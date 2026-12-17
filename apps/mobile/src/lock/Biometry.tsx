import type { LocalDatabase } from "../data/local-database";
export interface BiometryProps {
  database: LocalDatabase;
  onUnlock?: () => void;
}
export const Biometry: (props: BiometryProps) => null = () => null;
