-- Kimlik doğrulama tabloları (Better Auth 1.7.20).
--
-- Bu SQL kitaplığın kendi üreticisinin çıktısıdır (getMigrations →
-- compileMigrations, src/lib/auth/config.ts'teki yapılandırmayla); yalnızca
-- satırlara bölündü ve yorumlandı. Kitaplığın kendi `migrate` komutu
-- kullanılmaz: şemanın tek defteri bu klasördür.
--
-- Tablo ve sütun adları kitaplığın varsayılanıdır (camelCase, tırnaklı) ve
-- projenin snake_case üslubuna uymaz. Alan eşlemesiyle uğraşmak yerine
-- varsayılan bırakıldı: kitaplık yükseltmelerinde üretilen fark doğrudan
-- okunabilir kalır. Sorgularda tırnak şart: select "emailVerified" from "user".
--
-- Kitaplık yükseltilirse: üreticiyi yeniden çalıştırın, çıkan farkı YENİ bir
-- göç dosyası olarak ekleyin (bu dosya düzenlenmez).

-- Hesap. Ad zorunlu sütun ama boş bırakılır (veri küçültme); image kullanılmaz.
create table "user" (
  "id"            text        not null primary key,
  "name"          text        not null,
  "email"         text        not null unique,
  "emailVerified" boolean     not null,
  "image"         text,
  "createdAt"     timestamptz not null default current_timestamp,
  "updatedAt"     timestamptz not null default current_timestamp
);

-- Açık oturumlar. Çerezde yalnızca belirteç durur; satır silinince oturum biter.
create table "session" (
  "id"        text        not null primary key,
  "expiresAt" timestamptz not null,
  "token"     text        not null unique,
  "createdAt" timestamptz not null default current_timestamp,
  "updatedAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "userId"    text        not null references "user" ("id") on delete cascade
);

-- Giriş yöntemi: providerId 'credential' ise password dolu (scrypt karması),
-- 'google' ise OAuth alanları. Bir kullanıcının ikisi de olabilir.
create table "account" (
  "id"                    text        not null primary key,
  "accountId"             text        not null,
  "providerId"            text        not null,
  "userId"                text        not null references "user" ("id") on delete cascade,
  "accessToken"           text,
  "refreshToken"          text,
  "idToken"               text,
  "accessTokenExpiresAt"  timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope"                 text,
  "password"              text,
  "createdAt"             timestamptz not null default current_timestamp,
  "updatedAt"             timestamptz not null
);

-- E-posta doğrulama ve şifre sıfırlama belirteçleri (süreli).
create table "verification" (
  "id"         text        not null primary key,
  "identifier" text        not null,
  "value"      text        not null,
  "expiresAt"  timestamptz not null,
  "createdAt"  timestamptz not null default current_timestamp,
  "updatedAt"  timestamptz not null default current_timestamp
);

-- İstek sınırı sayaçları (IP + yol). Sunucusuz ortamda bellek içi sayaç
-- işe yaramadığı için veritabanında.
create table "rateLimit" (
  "id"          text    not null primary key,
  "key"         text    not null unique,
  "count"       integer not null,
  "lastRequest" bigint  not null
);

create index "session_userId_idx" on "session" ("userId");
create index "account_userId_idx" on "account" ("userId");
create index "verification_identifier_idx" on "verification" ("identifier");
