-- A registration letter carries the password chosen in the form and the binding to the browser
-- that submitted it. Both are columns of the token, not of the account: the password reaches
-- `users` only when the link is opened in that same browser, and the account row of an address
-- nobody has proved stays free of it.
--   pending_password_hash  the scrypt hash of the typed password (never the password itself)
--   binding_hash           sha256 of a random secret that only the submitting browser holds,
--                          in an httpOnly cookie; the database holds no way to present it
-- Plain tokens (recovery, an existing address) have neither column; the two are set together.
alter table email_tokens
  add column pending_password_hash text,
  add column binding_hash bytea,
  add constraint email_tokens_pending_needs_binding
    check ((pending_password_hash is null) = (binding_hash is null));
