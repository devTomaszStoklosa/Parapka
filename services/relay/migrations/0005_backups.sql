-- Encrypted backups of a person. Only identifiers, a public key and the
-- ciphertext: no names, e-mails or phone numbers (NFR-PRV-03). The relay does
-- not read the ciphertext.
CREATE TABLE backups (
  backup_id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  counter INTEGER NOT NULL,
  ciphertext BLOB NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE INDEX backups_by_updated ON backups (updated_at_ms);
