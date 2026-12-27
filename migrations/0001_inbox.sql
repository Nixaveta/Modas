CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  recipient TEXT NOT NULL,
  sender TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  preview TEXT NOT NULL,
  received INTEGER NOT NULL,
  attachments INTEGER NOT NULL,
  unread INTEGER NOT NULL DEFAULT 1,
  fingerprint TEXT UNIQUE
);
CREATE INDEX timeline ON messages(received DESC, id DESC);
CREATE INDEX mailbox ON messages(recipient, unread);
