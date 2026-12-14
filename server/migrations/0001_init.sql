-- Aqlli Ot online: o'yinchilar, band qilishlar, o'yinlar, bloklar
-- Ism-familiya serverda SAQLANMAYDI: faqat nik, avatar, daraja va reyting.

CREATE TABLE IF NOT EXISTS players (
  id        TEXT PRIMARY KEY,
  tg_user   INTEGER NOT NULL,          -- profil egasining Telegram hisobi (ota-ona yoki bola)
  local_pid TEXT NOT NULL,             -- ilovadagi profil id
  nick      TEXT NOT NULL,
  avatar    TEXT NOT NULL DEFAULT '🦊',
  level     INTEGER NOT NULL DEFAULT 0,
  rating    INTEGER NOT NULL DEFAULT 400,
  games     INTEGER NOT NULL DEFAULT 0,
  wins      INTEGER NOT NULL DEFAULT 0,
  tz        TEXT NOT NULL DEFAULT 'Asia/Tashkent',
  enabled   INTEGER NOT NULL DEFAULT 1,
  created   INTEGER NOT NULL,
  seen      INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tg_user, local_pid)
);
CREATE UNIQUE INDEX IF NOT EXISTS players_nick ON players (nick COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS players_rating ON players (enabled, rating);

CREATE TABLE IF NOT EXISTS bookings (
  id          TEXT PRIMARY KEY,
  a           TEXT NOT NULL,           -- taklif qilgan o'yinchi
  b           TEXT NOT NULL,           -- taklif qilingan o'yinchi
  time        INTEGER NOT NULL,        -- o'yin vaqti (UTC, ms)
  status      TEXT NOT NULL,           -- pending | confirmed | declined | cancelled | expired | done
  waiting_for TEXT,                    -- kimning javobi kutilmoqda (pending holatda)
  white       TEXT,                    -- tasdiqlangach tasodifiy belgilanadi
  reminded    INTEGER NOT NULL DEFAULT 0,
  created     INTEGER NOT NULL,
  updated     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_a ON bookings (a, status);
CREATE INDEX IF NOT EXISTS bookings_b ON bookings (b, status);
CREATE INDEX IF NOT EXISTS bookings_time ON bookings (status, time);

CREATE TABLE IF NOT EXISTS games (
  id        TEXT PRIMARY KEY,          -- = booking id
  white     TEXT NOT NULL,
  black     TEXT NOT NULL,
  moves     TEXT NOT NULL DEFAULT '',  -- SAN, bo'sh joy bilan
  fen       TEXT NOT NULL,
  status    TEXT NOT NULL,             -- waiting | active | finished
  result    TEXT,                      -- 1-0 | 0-1 | 1/2-1/2
  reason    TEXT,                      -- mate | stalemate | draw | resign | time | noshow | agreed
  wt        INTEGER NOT NULL,          -- oqning qolgan vaqti (ms)
  bt        INTEGER NOT NULL,
  last_ts   INTEGER,
  jw        INTEGER NOT NULL DEFAULT 0,
  jb        INTEGER NOT NULL DEFAULT 0,
  draw      TEXT,                      -- durang taklif qilgan tomon: w | b
  rdelta    INTEGER,                   -- oq uchun reyting o'zgarishi
  ver       INTEGER NOT NULL DEFAULT 0,
  created   INTEGER NOT NULL,
  finished  INTEGER
);

CREATE TABLE IF NOT EXISTS blocks (
  tg_user INTEGER NOT NULL,            -- bloklagan hisob
  player  TEXT NOT NULL,               -- bloklangan o'yinchi
  created INTEGER NOT NULL,
  PRIMARY KEY (tg_user, player)
);
