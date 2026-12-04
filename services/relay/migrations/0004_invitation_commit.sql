-- The invitation keeps three opaque strings of the safety code with commitment:
-- the commitment of the accepting side and the nonces of both sides. Each is
-- written once. The relay does not read them.
ALTER TABLE invitations ADD COLUMN commit_b TEXT;
ALTER TABLE invitations ADD COLUMN inviter_nonce TEXT;
ALTER TABLE invitations ADD COLUMN acceptor_nonce TEXT;
