-- Banka takibi, kullanıcı ayarları ve bildirim kuyruğu.
--
-- Hepsi kullanıcıya zincirlidir (on delete cascade): hesap silinince ona ait
-- her satır gider — KVKK'daki silme hakkının teknik karşılığı.

-- Kullanıcının takip ettiği bankalar. Satır varsa takip ediyor.
create table bank_follows (
  user_id    text        not null references "user" (id) on delete cascade,
  bank_code  text        not null references central_banks (code),
  created_at timestamptz not null default now(),
  primary key (user_id, bank_code)
);

-- Bildirim kuyruğu "bu bankayı kim takip ediyor" diye sorar.
create index bank_follows_bank_idx on bank_follows (bank_code);

-- Kullanıcı başına ayarlar. Satır yoksa varsayılanlar geçerlidir: iki
-- bildirim açık, dil Türkçe. Yeni kullanıcı hiçbir bankayı takip etmediği
-- için banka seçene kadar e-posta gitmez.
create table user_settings (
  user_id          text        primary key references "user" (id) on delete cascade,
  locale           text        not null default 'tr' check (locale in ('tr', 'en')),
  notify_reminder  boolean     not null default true,   -- karardan bir gün önce
  notify_result    boolean     not null default true,   -- karar açıklanınca

  -- Sağlayıcı "adres geri döndü" ya da "spam diye işaretlendi" derse dolar;
  -- doluysa bu adrese bir daha bildirim gönderilmez.
  email_blocked    text        check (email_blocked in ('bounce', 'complaint')),
  email_blocked_at timestamptz,

  -- Kayıtta gösterilen aydınlatma metninin sürümü (ispat yükü bizde).
  privacy_version  text,
  privacy_shown_at timestamptz,

  updated_at       timestamptz not null default now()
);

-- Outbox: gönderilecek ve gönderilmiş bildirimler. Kişi × toplantı × tür
-- başına tek satır: benzersizlik kısıtı çift gönderimi veritabanında önler.
--
-- meeting_id düz metindir ("tcmb-2026-12-24"), yabancı anahtar değil:
-- toplantılar data/seed/meetings.json'da yaşar; kimlik içerikten türediği
-- için kararlıdır (src/lib/data/ids.ts).
create table email_deliveries (
  id          bigint      generated always as identity primary key,
  user_id     text        not null references "user" (id) on delete cascade,
  meeting_id  text        not null,
  kind        text        not null check (kind in ('reminder', 'result')),
  status      text        not null default 'pending'
                check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts    integer     not null default 0,
  last_error  text,       -- adres içermez
  provider_id text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  unique (user_id, meeting_id, kind)
);

create index email_deliveries_pending_idx
  on email_deliveries (created_at) where status = 'pending';
