# Faiz Radar — Backend tasarımı (hesap, takip, e-posta bildirimi)

**Tarih:** 11 Kasım 2026 · **Esas alınan sürüm:** `6699ec2` (main) + çalışma
ağacındaki `next.config.ts` / `global-not-found.tsx` değişiklikleri

> Bu belge yalnızca tasarımdır; hiçbir kod dosyası değiştirilmedi. Terimler ilk
> geçtiği yerde parantez içinde kısaca açıklanır. Hukuk bölümü (§7) bilgi
> amaçlıdır, hukuki görüş değildir.

---

## 0. Özet: verilen kararlar

| Konu | Karar |
| --- | --- |
| Veritabanı | **Neon** (sunucusuz Postgres), mevcut `pg` sürücüsüyle. İçerik verisi `data/seed/*.json`'da **kalır**; Postgres yalnızca kullanıcı verisini tutar |
| Kimlik doğrulama | **Better Auth** kütüphanesi (e-posta + şifre, e-posta doğrulama, şifre sıfırlama, opsiyonel Google). Veriler kendi veritabanımızda |
| E-posta | **Resend** (HTTP API), `Mailer` arayüzünün arkasında; kota dolarsa Brevo'ya geçilebilir |
| Zamanlanmış iş | **Yeni bir zamanlayıcı yok.** Mevcut GitHub Actions işlerine (`fetch-meetings.yml`, `news.yml`) birer adım eklenir; Telegram ile aynı desen |
| Bildirim güvenilirliği | Veritabanında "outbox" tablosu (gönderilecekler kuyruğu): aynı e-posta iki kez gitmez, yarıda kalan koşu kaldığı yerden sürer |
| API anahtarı | **Şimdilik gerekmiyor** (§10). İstenirse opsiyonel son faz olarak tasarımı hazır |
| ORM | Yok; düz SQL + küçük sorgu fonksiyonları (projenin bugünkü üslubu) |
| Yeni bağımlılık | Yalnızca `better-auth`. Resend ve doğrulamalar `fetch` ve mevcut yardımcılarla |

Tasarımın üç temel ilkesi:

1. **İçerik sayfaları veritabanına bağımlı olmaz.** Neon kapalıyken de takvim,
   kararlar ve API bugünkü gibi çalışır; yalnızca `/hesap` ve giriş hata verir.
2. **Statik + ISR bozulmaz.** Ortak düzen (layout) çerez okumaz; çerez okuyan
   tek yer hesap sayfalarıdır.
3. **Ortam değişkeni yoksa özellik kapalıdır.** `ACCOUNTS_DATABASE_URL`
   tanımlı değilse hesap sayfaları 404 verir, cron adımı atlanır — Telegram
   adımındaki desenin aynısı. Böylece her adım yayına alınmadan commit edilebilir.

### Önce bir itiraz: daha basit bir yol var

> **Karar (11 Kasım 2026): hesaplı tasarımla (A) ilerleniyor.** Aşağıdaki
> alternatif, süre daralırsa geri çekilecek yer olarak kayıtta duruyor.

İstenen dört özellikten kullanıcıya asıl değer katanı üçüncüsü (e-posta
bildirimi). Bunun için hesap **şart değil**: "e-postanı yaz, bankaları seç,
doğrulama bağlantısına tıkla" (çift onaylı abonelik) şifre, oturum, şifre
sıfırlama ve Google girişinin tamamını ortadan kaldırır; iş yaklaşık yarıya
iner, saklanan kişisel veri azalır.

Yine de hesaplı tasarımı yazdım, çünkü (a) açıkça istediniz, (b) portföyde
"gerçek backend" görünmesi hedefiniz ve (c) ileride ücretli katman için hesap
gerekecek. Ama süre daralırsa geri çekilecek yer burasıdır: §12'deki plan,
Faz 2'nin (kimlik) yerine "şifresiz abonelik" konsa da Faz 4'ün (bildirim)
aynen çalışacağı biçimde kuruldu — bildirim katmanı yalnızca "doğrulanmış
e-posta + banka listesi" bilir.

---

## 1. Mevcut durumdan tasarımı etkileyen bulgular

Koddan okunan ve aşağıdaki kararları belirleyen noktalar:

**B-1 · `DATABASE_URL` "hepsi ya da hiçbiri" anahtarıdır.**
[src/lib/db.ts](src/lib/db.ts) ve README: değişken tanımlandığı anda *bütün*
okuma modülleri Postgres'e geçer. Üretim bugün seed dosyalarından okuyor.
Kullanıcı tabloları için Vercel'e `DATABASE_URL` eklenirse içerik de boş
tablolardan okunmaya başlar ve site boşalır. **Sonuç:** kullanıcı verisi için
ayrı bir değişken (`ACCOUNTS_DATABASE_URL`) ve ayrı bir havuz fonksiyonu gerekir.

**B-2 · Göç çalıştırıcısı hazır ve yeterli.**
[scripts/db-migrate.ts](scripts/db-migrate.ts) sıralı SQL dosyalarını tek
transaction'da (ya hep ya hiç çalışan işlem grubu) uygular. Yeni göç aracı
gerekmez. Bir kusur: betikte hâlâ `ssl: { rejectUnauthorized: false }` var
(REVIEW G-2 `db.ts`'te düzeltilmiş, burada kalmış). Kullanıcı verisi taşıyan
bağlantıda sertifika doğrulanmalı; Adım 1'de düzeltilecek.

**B-3 · Bildirim için desen zaten var.**
[scripts/post-telegram.ts](scripts/post-telegram.ts) `duePosts()` ile "yarınki
karar için hatırlatma" ve "sonucu gelen karar" mantığını kuruyor; metinler
[src/lib/announce.ts](src/lib/announce.ts) içinde RSS ile ortak. E-posta aynı
mantığı kullanır; fark, "gönderildi" kaydının `posted.json` yerine
veritabanında kişi başına tutulmasıdır.

**B-4 · Karar sonucu dakikalar içinde `news.yml`'de bilinir.**
`statements:fetch` resmî metinden oranı okuyup `meetings.json`'a yazar
(30 dakikada bir, karar saatinde dakikada bir yeniden bakar). Yani "karar
açıklanınca e-posta"nın doğru yeri `news.yml`'dir. (Not: Telegram'ın karar
sonucu bugün yalnızca günlük işte, yani ertesi sabah gidiyor; e-posta ondan
hızlı olacak. Telegram'ı da buraya taşımak ayrı bir karardır, bu belgenin
kapsamında değil.)

**B-5 · Proxy bilinçli olarak dardır.**
[src/proxy.ts](src/proxy.ts) yalnızca eski sorgulu adresleri yakalar; diğer
istekler CDN'den döner. Oturum denetimi için proxy'ye geniş bir eşleyici
eklemek her isteği fonksiyona uğratır. **Sonuç:** oturum denetimi proxy'de
değil, sayfanın/uç noktanın kendisinde yapılır (Next belgesinin önerdiği de bu:
`node_modules/next/dist/docs/01-app/02-guides/authentication.md`, "Data Access
Layer").

**B-6 · İki dilin rota ağacı aynı olmak zorunda.**
`tests/route-parity.test.ts` bunu denetler. Her hesap sayfası hem `(tr)/` hem
`en/` altında ince bir rota, gövdesi `src/views/` altında tek dosya olur.

**B-7 · CSP rapor modunda ve `connect-src 'self'`, `form-action 'self'` içeriyor.**
Aynı kaynaktan (same-origin) çalışan bir kimlik API'si bunlara takılmaz;
Google girişi ve bot koruması için dikkat edilecekler §6.5'te.

**B-8 · Depo herkese açık, Actions günlükleri de.**
Cron adımı kullanıcı e-postalarını okuyacak. Günlüğe **asla** adres
yazdırılmamalı; yalnızca sayılar.

**B-9 · Gizlilik sayfası "hesap, form, çerez yok" diyor.**
[src/views/PrivacyPage.tsx](src/views/PrivacyPage.tsx). Kayıt açıldığı gün bu
cümle yanlış olur; sayfanın güncellenmesi kaydın yayına alınmasının ön koşuludur.

**B-10 · `ARCHITECTURE.md` §8.5 e-postayı bilinçli olarak ertelemişti**
("KVKK, açık rıza, abonelikten çıkma ürün kararı gerektiriyor"). Bu belge o
kararı verir; uygulama bitince §8.5 ve §9 güncellenmeli.

---

## 2. Teknoloji seçimleri

### 2.1 Veritabanı: Neon (Postgres)

**Neden:** Mevcut `pg` sürücüsü ve SQL göçleriyle hiçbir değişiklik olmadan
çalışır; ücretsiz katmanı boşta kapanıp istek gelince açılır ("scale to zero"),
duraklatılıp elle uyandırılması gerekmez. Vercel Marketplace üzerinden
bağlanabilir ama zorunlu değil — düz bir bağlantı adresi yeter.

| Alternatif | Neden seçilmedi |
| --- | --- |
| Supabase | Ücretsiz proje bir hafta kullanılmazsa duraklatılır; kendi kimlik sistemi ve istemci kitaplığı projeyi Supabase'e bağlar. Yalnızca Postgres olarak kullanmak mümkün ama Neon'a üstünlüğü kalmaz |
| Vercel Postgres | Artık ayrı ürün değil, Neon'a yönlendiriyor |
| SQLite / Turso | Mevcut Postgres şeması ve göçleri atılır; portföy için Postgres daha tanıdık |
| Seed dosyası gibi JSON'da tutmak | Kişisel veri herkese açık depoya commit'lenemez |

**Bağlantı ayrıntısı:** Sunucusuz ortamda her fonksiyon örneği kendi
bağlantısını açar; Neon'un **havuzlu** adresi (`-pooler` içeren host; arada
PgBouncer adlı bağlantı paylaştırıcı durur) kullanılır. Göç betiği ise
**doğrudan** adresi kullanır (PgBouncer bazı şema komutlarında sorun çıkarır).
Yani iki adres: `ACCOUNTS_DATABASE_URL` (havuzlu, uygulama ve cron) ve
`ACCOUNTS_DATABASE_URL_DIRECT` (yalnızca `db:migrate`).

**Ücretsiz katman sınırı (doğrulayın, §13):** ~0,5 GB depolama, aylık sınırlı
işlem saati. Bu proje için fazlasıyla yeter: 10.000 kullanıcı ~birkaç MB.
Boştan uyanma ilk sorguda ~0,5–1 sn gecikme ekler; yalnızca giriş/hesap
sayfalarında hissedilir.

### 2.2 Veri erişimi: düz SQL (`pg`), ORM yok

**Neden:** Proje zaten böyle yazılmış; dört beş küçük tablo için ORM (tabloları
nesnelere eşleyen kitaplık) öğrenilecek ikinci bir şey olur. Sorgular
`src/lib/account/` altında küçük, tipli fonksiyonlarda toplanır; hepsi
parametreli sorgudur (`$1, $2` — SQL enjeksiyonuna karşı).

**Alternatif:** Drizzle ORM — tip güvenliği verir, portföyde de iyi görünür.
Tablo sayısı 10'u geçerse yeniden değerlendirin.

### 2.3 Kimlik doğrulama: Better Auth

**Neden:** Şifre saklama, oturum, doğrulama ve sıfırlama belirteçleri gibi
hataya en açık kısımları denenmiş bir kitaplık yapar; veriler **bizim**
Postgres'imizde durur (KVKK ve "gerçek backend" için önemli). Mevcut `pg`
havuzunu doğrudan kabul eder, şemasını SQL olarak üretebilir (bizim göç
klasörümüze konur), veritabanı destekli istek sınırı ve Google girişi hazır
gelir. Next'in kendi kimlik rehberi de ilk sırada bunu anıyor.

| Alternatif | Neden seçilmedi |
| --- | --- |
| Elle yazmak (Next rehberindeki gibi) | Öğretici ama junior + tek kişi için en riskli yol: şifre karması, belirteç süresi, oturum iptali, zamanlama saldırıları. Portföyde "kendi kriptomu yazdım" artı değil eksi okunur |
| Auth.js (NextAuth) | Bakım kipine geçti, ekibi Better Auth'a katıldı; e-posta+şifre akışı zaten zayıftı |
| Clerk / Auth0 | Kullanıcı verisi üçüncü tarafta, arayüzü onların; "backend yazdım" denemez, yurt dışı aktarım yüzeyi büyür |
| Supabase Auth | Supabase'e bağlar (§2.1) |
| Lucia | Kitaplık olarak sonlandırıldı, öğrenme kaynağına dönüştü |

**Dikkat:** Better Auth hızlı gelişiyor; uç nokta ve seçenek adları sürümler
arasında değişti. Uygulayan kişi (ya da ajan) kod yazmadan önce kurulu sürümün
belgesini okumalı — `AGENTS.md`'deki Next uyarısının aynısı burada da geçerli.
Sürüm `package.json`'da tam sabitlenmeli (`^` olmadan).

### 2.4 E-posta: Resend, `Mailer` arayüzünün arkasında

**Neden:** Tek bir `fetch` çağrısıyla çalışır (SDK gerekmez), alan adı
doğrulaması basit, yinelenen gönderimi engelleyen "idempotency key" (aynı
anahtarla ikinci istek yok sayılır) ve geri dönen/şikâyet edilen adresler için
webhook (olay olduğunda bizim adresimize yapılan çağrı) sunar.

**Ücretsiz katmanın asıl sınırı günlüktür (doğrulayın):** ~3.000/ay ama
**~100/gün**. Bir bankanın takipçisi 100'ü geçtiği gün karar e-postaları o gün
bitmez. Bu yüzden:
- Gönderici günlük tavanı bilir (`DAILY_SEND_CAP`, başlangıçta 90) ve aşmaz;
- sıra, en eski hesaptan başlar (adil ve öngörülebilir);
- doğrulanmış kullanıcı ~70'i geçtiğinde karar zamanı gelir: Brevo'ya geçiş
  (ücretsiz ~300/gün) ya da Resend'in ücretli katmanı.

`Mailer` arayüzü (tek metot: `send(message)`) sayesinde sağlayıcı değişimi tek
dosyalık iştir. Üç sürücü olur: `resend` (üretim), `console` (geliştirme:
e-postayı terminale yazar), `memory` (testler: gönderilenleri dizide tutar).

| Alternatif | Not |
| --- | --- |
| Brevo | Günlük kota daha geniş; API'si biraz daha hantal. İkinci tercih |
| Amazon SES | En ucuz ama ücretsiz değil, "sandbox"tan çıkmak başvuru ister |
| Postmark | Teslim kalitesi çok iyi, ücretsiz katman ~100/ay |
| Kendi SMTP'niz | Teslim edilebilirlik (spam'e düşmeme) tek kişinin çözebileceği iş değil |

**Alan adı:** Gönderim için alt alan adı kullanın: `bildirim.faizradar.com`
(gönderen `Faiz Radar <karar@bildirim.faizradar.com>`). Kök alan adındaki MX
yönlendirmesi (`iletisim@faizradar.com`) böylece etkilenmez. DNS'e SPF, DKIM
ve DMARC kayıtları eklenir (e-postanın gerçekten sizden geldiğini kanıtlayan
kayıtlar; yoksa Gmail reddeder).

**Şablonlar:** Düz TypeScript fonksiyonları (`{ subject, text, html }` döner).
React Email gibi bir kitaplık bu beş şablon için gereksiz.

### 2.5 Zamanlanmış iş: mevcut GitHub Actions + cron-job.org

**Neden:** Bildirimin girdisi (`meetings.json`) zaten bu işlerde üretiliyor;
sonuç, Vercel dağıtımından *önce* burada biliniyor. İşler dışarıdan
cron-job.org ile düzenli tetikleniyor, `heartbeat.yml` bayatlığı izliyor.
Yeni bir zamanlayıcı yeni bir arıza noktası olurdu.

| Alternatif | Neden seçilmedi |
| --- | --- |
| Vercel Cron | Hobby'de günde bir kez ve saat içinde kesin olmayan bir anda çalışır; "karar açıklanınca" için yetmez |
| Vercel'de `/api/cron/notify` + cron-job.org | Fonksiyon, dağıtılmış paketteki `meetings.json`'u okur; veri commit'i ile dağıtım arasındaki 1–2 dakikada eski veriyi görür, sonuç e-postası bir sonraki tetiğe (30 dk) kalır |
| Upstash QStash / Inngest | Güzel araçlar ama üçüncü bir servis ve yeni kavramlar; ihtiyaç yok |

Bedeli: cron betiği veritabanına doğrudan bağlanır, yani GitHub'a iki secret
daha eklenir (`ACCOUNTS_DATABASE_URL`, `RESEND_API_KEY`). §6.6'daki dar yetkili
veritabanı rolü bu riski sınırlar.

### 2.6 İstek sınırı (rate limit)

Better Auth'un kendi sınırlayıcısı, **veritabanı depolamasıyla**. (Varsayılan
bellek içi depolama sunucusuz ortamda işe yaramaz: her fonksiyon örneğinin
belleği ayrıdır.) Kendi uç noktalarımız yalnızca oturumlu kullanıcıya açık ve
ucuz olduğu için ayrıca sınırlanmaz; abonelikten çıkma ve webhook imzayla korunur.

**Alternatif:** Upstash Redis (`@upstash/ratelimit`) — daha hızlı ama bir servis
daha. API anahtarı fazına (§10) geçilirse o zaman eklenir.

### 2.7 Barındırma: Vercel Hobby'de kal, taşınabilir yaz

Ayrıntı §8'de. Özet: hesap ve bildirim eklemek Hobby'nin ticari kullanım
yasağını çiğnemez; gelir eklendiği gün Pro'ya geçilir. Tasarımda Vercel'e özgü
hiçbir şey yok (Vercel KV, Vercel Cron, Edge Config kullanılmıyor), geçiş tek
tıklık plan değişikliği olur.

---

## 3. Veritabanı şeması

### 3.1 Genel kararlar

- **Tek veritabanı, tek göç dizisi.** Yeni göçler `db/migrations/005_…`'ten
  devam eder. Hesap veritabanında `001`–`004`'ün içerik tabloları da oluşur
  ama **boş kalır** (içerik seed'den okunur). Bunun iki yararı var: göç
  çalıştırıcısı değişmez ve `central_banks` tablosu (altı banka kodu) yabancı
  anahtar (foreign key — başka tablodaki satıra işaret eden alan) için hazır olur.
- **`db:migrate` adresi:** `ACCOUNTS_DATABASE_URL_DIRECT ?? DATABASE_URL`.
- **Toplantıya yabancı anahtar yok.** `meeting_id` düz metindir
  (`fed-2026-12-16`): toplantılar seed dosyasında yaşıyor, kimlikler içerikten
  türediği için (ARCHITECTURE §3) kararlı.
- **Zamanlar `timestamptz`, UTC** (ARCHITECTURE §4 ile aynı kural).
- **Silme zincirlidir:** kullanıcı silinince ona ait her satır
  `on delete cascade` ile gider — KVKK'daki silme hakkının teknik karşılığı.

### 3.2 Better Auth tabloları (göç `005_auth.sql`)

Kitaplığın CLI'si SQL üretir (`npx @better-auth/cli generate`); çıktı gözden
geçirilip `005_auth.sql` olarak kaydedilir ve **bizim** çalıştırıcımızla
uygulanır (CLI'nin kendi `migrate` komutu kullanılmaz — tek defter kuralı).
Sütun adları kitaplığın varsayılanıdır (camelCase, tırnaklı); projenin
snake_case üslubuna uymaz ama alan eşlemesiyle uğraşmak junior için gereksiz
risk. Göç dosyasının başına bu not yazılır.

| Tablo | Önemli alanlar | Ne tutar |
| --- | --- | --- |
| `user` | `id` (text, PK), `email` (unique), `emailVerified` (bool), `name`, `image`, `createdAt`, `updatedAt` | Hesap. `name` zorunlu tutulmaz (veri küçültme); `image` kullanılmaz |
| `session` | `id`, `userId` → user, `token` (unique), `expiresAt`, `ipAddress`, `userAgent` | Açık oturumlar. Çerezde yalnızca belirteç durur; oturum sunucudan iptal edilebilir |
| `account` | `id`, `userId` → user, `providerId` (`credential` / `google`), `accountId`, `password` (karma), OAuth belirteçleri | Giriş yöntemi. Bir kullanıcının hem şifresi hem Google bağlantısı olabilir |
| `verification` | `id`, `identifier`, `value`, `expiresAt` | E-posta doğrulama ve şifre sıfırlama belirteçleri (tek kullanımlık, süreli) |
| `rateLimit` | `key`, `count`, `lastRequest` | İstek sınırı sayaçları (IP + yol) |

Tam sütun listesi kurulu sürümün ürettiği SQL'dir; yukarısı okuyana fikir
vermek içindir.

### 3.3 Uygulama tabloları (göç `006_follows_notifications.sql`)

```sql
-- Kullanıcının takip ettiği bankalar. Satır varsa takip ediyor.
create table bank_follows (
  user_id    text        not null references "user" (id) on delete cascade,
  bank_code  text        not null references central_banks (code),
  created_at timestamptz not null default now(),
  primary key (user_id, bank_code)
);
-- Bildirim kuyruğu "bu bankayı kim takip ediyor" diye sorar.
create index bank_follows_bank_idx on bank_follows (bank_code);

-- Kullanıcı başına ayarlar. Satır yoksa varsayılanlar geçerlidir.
create table user_settings (
  user_id          text primary key references "user" (id) on delete cascade,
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
create table email_deliveries (
  id          bigint generated always as identity primary key,
  user_id     text        not null references "user" (id) on delete cascade,
  meeting_id  text        not null,               -- "tcmb-2026-12-24"
  kind        text        not null check (kind in ('reminder', 'result')),
  status      text        not null default 'pending'
                check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts    integer     not null default 0,
  last_error  text,                               -- adres içermez
  provider_id text,                               -- Resend'in ileti kimliği
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  unique (user_id, meeting_id, kind)
);
create index email_deliveries_pending_idx
  on email_deliveries (created_at) where status = 'pending';
```

İlişkiler:

```
user 1 ──── n session
user 1 ──── n account
user 1 ──── n bank_follows n ──── 1 central_banks
user 1 ──── 1 user_settings
user 1 ──── n email_deliveries   (meeting_id → seed dosyası, FK yok)
```

Varsayılan davranış: yeni kullanıcı **hiçbir bankayı** takip etmez, iki
bildirim anahtarı açıktır. Yani kullanıcı banka seçene kadar tek e-posta
gitmez; banka seçmek bildirimi istemenin kendisidir (§7.3).

### 3.4 Opsiyonel (yalnızca §10 uygulanırsa): `api_keys`

```sql
create table api_keys (
  id           bigint generated always as identity primary key,
  user_id      text not null references "user" (id) on delete cascade,
  name         text not null,                 -- kullanıcının verdiği etiket
  prefix       text not null,                 -- "fr_live_ab12" — listede gösterilir
  key_hash     text not null unique,          -- sha256(anahtar); anahtarın kendisi saklanmaz
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
```

---

## 4. API uç noktaları

Hata biçimi mevcut `apiError` ile aynı kalıpta, bir `code` alanı eklenerek:
`{ "error": { "status": 401, "code": "unauthenticated", "message": "…" } }`.
Hesap uç noktalarının hepsi `Cache-Control: no-store` döner (kişiye özel yanıt
CDN'de önbelleğe alınmamalı).

### 4.1 Kimlik — Better Auth sağlar (`/api/auth/[...all]`)

Tek bir rota dosyası kitaplığın bütün uç noktalarını bağlar. Adlar kurulu
sürümde doğrulanmalı (§2.3).

| Yöntem | Yol | Girdi | Çıktı / etki |
| --- | --- | --- | --- |
| POST | `/api/auth/sign-up/email` | `email`, `password`, `name?` | Hesap açılır, doğrulama e-postası gider. Oturum **açılmaz** (önce doğrulama) |
| GET | `/api/auth/verify-email?token=…` | bağlantıdaki belirteç | `emailVerified = true`, `/hesap`'a yönlendirir |
| POST | `/api/auth/send-verification-email` | `email` | Doğrulama e-postasını yeniden yollar |
| POST | `/api/auth/sign-in/email` | `email`, `password` | Oturum çerezi kurulur |
| POST | `/api/auth/sign-out` | — | Oturum silinir |
| GET | `/api/auth/get-session` | çerez | `{ user, session }` ya da `null` |
| POST | `/api/auth/request-password-reset` | `email` | Her zaman aynı yanıt (adres kayıtlı mı belli etmez); kayıtlıysa bağlantı gider |
| POST | `/api/auth/reset-password` | `token`, `newPassword` | Şifre değişir, diğer oturumlar kapanır |
| POST | `/api/auth/change-password` | `currentPassword`, `newPassword` | Oturumluyken şifre değişimi |
| POST | `/api/auth/sign-in/social` | `provider: "google"` | Google'a yönlendirme adresi (opsiyonel faz) |
| GET | `/api/auth/callback/google` | Google'ın dönüşü | Hesap bulunur/açılır, oturum kurulur |

### 4.2 Hesap — bizim yazdığımız

Hepsi oturum ister; oturum yoksa 401. Gövdeler JSON.

| Yöntem | Yol | Girdi | Çıktı |
| --- | --- | --- | --- |
| GET | `/api/account` | — | `{ email, emailVerified, locale, follows: ["fed","tcmb"], notifyReminder, notifyResult, emailBlocked }` |
| PUT | `/api/account/follows` | `{ banks: ["fed","tcmb"] }` — listenin tamamı | `{ follows: [...] }`. Geçersiz kod → 400. Tam liste göndermek "ekle/çıkar" çiftinden basit ve idempotent (tekrarlansa da sonuç aynı) |
| PATCH | `/api/account/settings` | `{ notifyReminder?, notifyResult?, locale? }` | Güncel ayarlar |
| GET | `/api/account/export` | — | Kullanıcının bütün verisi tek JSON'da (`Content-Disposition: attachment`) — KVKK erişim hakkı |
| DELETE | `/api/account` | `{ confirm: "<e-posta>" }` | 204. Kullanıcı ve zincirli bütün satırlar silinir, çerez temizlenir |

### 4.3 Abonelikten çıkma ve webhook — oturumsuz, imzalı

| Yöntem | Yol | Girdi | Çıktı |
| --- | --- | --- | --- |
| GET | `/abonelik?t=<belirteç>` (sayfa) | imzalı belirteç | "Bildirimleri kapatmak üzeresiniz" + onay düğmesi. GET hiçbir şeyi değiştirmez: e-posta tarayıcıları bağlantıları önceden açar |
| POST | `/api/unsubscribe?t=<belirteç>` | imzalı belirteç | İki bildirim anahtarını kapatır, 200. Posta istemcilerinin tek tık düğmesi (RFC 8058) de buraya POST eder |
| POST | `/api/webhooks/resend` | Resend olayı + imza başlıkları | `bounced` / `complained` olayında `email_blocked` dolar. İmza doğrulanmazsa 401 |

Belirteç: `base64url(userId) + "." + HMAC-SHA256(userId, UNSUBSCRIBE_SECRET)`.
(HMAC: gizli anahtarla üretilen imza; anahtarı bilmeyen geçerli belirteç
üretemez.) Süresi yoktur — eski bir e-postadaki bağlantı da çalışmalı.
Veritabanında saklanmaz.

### 4.4 Sayfalar

İki dilde, aynı yolla (`/en/…`). Hepsi `noindex`, `robots.ts`'te kapalı,
site haritasında yok.

| Yol | İçerik | Render |
| --- | --- | --- |
| `/kayit` | Kayıt formu + aydınlatma metni bağlantısı | statik (form istemci bileşeni) |
| `/giris` | Giriş formu, "Google ile devam et" (varsa) | statik |
| `/sifre-sifirla` | E-posta sor → "bağlantı gönderildi" | statik |
| `/sifre-yenile?token=` | Yeni şifre formu | statik (belirteci istemci okur) |
| `/hesap` | Banka seçimi, bildirim anahtarları, şifre değiştir, veriyi indir, hesabı sil | **dinamik** (çerez okur; oturum yoksa `/giris`'e yönlendirir) |
| `/abonelik` | Abonelikten çıkma onayı | statik (belirteci istemci okur) |

Üst menüdeki bağlantı **sabit** bir "Hesap" bağlantısıdır (`/hesap`). Menü
oturuma göre değişmez — değişseydi ortak düzen çerez okur, sitenin tamamı
dinamik render'a düşer ve ISR biterdi (REVIEW N-1'in geri gelmesi).

---

## 5. Bildirim sisteminin çalışma mantığı

### 5.1 Akış

```
fetch-meetings.yml (günlük, 08:00 TRT)        news.yml (30 dk'da bir)
──────────────────────────────────────        ───────────────────────────────
… veri adımları …                              … statements:fetch (karar oranı
telegram:post                                    meetings.json'a yazılır) …
veriyi commit'le + push                        veriyi commit'le + push
▼                                              ▼
notify:send -- --kind=reminder                 notify:send -- --kind=result
        │                                              │
        └──────────────┬───────────────────────────────┘
                       ▼
        scripts/send-notifications.ts
        1. PLANLA   meetings.json + şimdi → hangi (toplantı, tür) zamanı geldi?
                    saf fonksiyon: dueNotifications(meetings, now)
        2. KUYRUĞA  her biri için: o bankayı takip eden, e-postası doğrulanmış,
           AL       ilgili anahtarı açık, engelli olmayan kullanıcılara satır ekle
                    (insert … select … on conflict do nothing)
        3. ELE      zamanı geçmiş bekleyenleri 'skipped' yap
        4. GÖNDER   bekleyenleri sırayla Mailer.send(); başarı → 'sent',
                    hata → attempts+1, 3'te 'failed'; günlük tavana gelince dur
        5. ÖZETLE   yalnızca sayılar: "planlanan 2, kuyruğa 37, giden 37, hata 0"
```

Adım, veri commit'inden **sonra** gelir: e-postadaki bağlantıya tıklayan kişi
dağıtımı bitmiş sayfayı görsün (1–2 dakika fark kalabilir; e-postanın kendisi
sonucu zaten yazar). `if: ${{ !cancelled() }}` ile önceki adımlardan
bağımsızdır; secret yoksa betik "atlandı" deyip 0 ile çıkar.

### 5.2 "Zamanı geldi" kuralları

`duePosts()` ile aynı mantık, tek kaynakta (`src/lib/notify/due.ts`) saf
fonksiyon olarak:

| Tür | Koşul | Kaynağı |
| --- | --- | --- |
| `reminder` | Toplantı iptal değil, saati henüz geçmemiş ve TRT günü **yarın** (ya da cron kaçtıysa **bugün**) | Telegram ile aynı: 08:00 TRT'de RBA ve BoJ kararları çoktan açıklanmış olur, "bugün" hatırlatması geç kalırdı |
| `result` | `decisionRate` ve `previousRate` dolu, karar saati geçmiş, üzerinden **24 saatten az** geçmiş | Karar metni okunamazsa oran seriden günler sonra gelir; iki gün gecikmiş "karar açıklandı" e-postası bildirim değildir. (Telegram'da bu sınır 4 gün; e-posta daha kişisel, daha sıkı tutuldu) |

`timeTbd` (BoJ) kararlarında hatırlatma saat yerine "saat açıklanmadı" yazar —
`whenTr()` bunu zaten yapıyor.

İleride `post-telegram.ts` de `dueNotifications()`'ı kullanacak biçimde
sadeleştirilebilir; bu belgenin planında **yok** (çalışan kodu yeniden
düzenlememe ilkesi). İki yerde aynı kural durduğu için `due.ts`'in başına
çapraz not yazılır.

### 5.3 Çift gönderime ve yarıda kalmaya karşı

- **Benzersizlik kısıtı** (`user_id, meeting_id, kind`): betik aynı gün on kez
  çalışsa da kişi başına tek satır oluşur. `news.yml` 30 dakikada bir çalıştığı
  için bu şart.
- **Sıra:** satır önce `pending` yazılır, e-posta gider, sonra `sent` yapılır.
  Gönderimle işaretleme arasında betik ölürse bir sonraki koşu aynı satırı
  yeniden dener; Resend'e `Idempotency-Key: delivery-<id>` başlığı
  gönderildiği için sağlayıcı ikinci isteği yok sayar.
- **Eşzamanlılık:** iki iş aynı `concurrency: data-commit` grubunda, yani
  betiğin iki kopyası aynı anda çalışmaz; satır kilitleme (`for update skip
  locked`) gerekmez. Bu varsayım betiğin başına yorum olarak yazılır.
- **Yeniden deneme:** geçici hata (HTTP 5xx, 429, zaman aşımı —
  `src/lib/transient-error.ts`'teki sınıflama yeniden kullanılır) satırı
  `pending` bırakır; kalıcı hata (4xx) doğrudan `failed` yapar.
- **Geç kalanlar:** saati geçmiş `reminder` ve 24 saati aşmış `result`
  satırları `skipped` olur; kuyruk eski işle dolmaz.
- **Sonradan takip edenler:** kuyruğa alma her koşuda yeniden yapıldığı için,
  karardan bir saat önce bankayı takibe alan kişi de sonuç e-postasını alır.

### 5.4 E-postanın içeriği

- Konu ve ilk satır `announce.ts`'ten: "TCMB faizi 250 baz puan indirdi:
  %34,50" / "Yarın: Fed faiz kararı — 16 Aralık 2026, 22:00 TRT".
- Gövde kısa: karar, önceki oran, karar sayfasına bağlantı
  (`/karar/<id>?utm_source=email` — Telegram'daki `utm_source` kuralının eşi).
- Altbilgi (her e-postada): neden aldığınız ("Faiz Radar'da X bankasını takip
  ediyorsunuz"), tek tıkla çıkış bağlantısı, ayarlar bağlantısı, "yatırım
  tavsiyesi değildir", "e-posta gecikebilir; kesin bilgi için resmî kaynağa bakın".
- Başlıklar: `List-Unsubscribe: <https://www.faizradar.com/api/unsubscribe?t=…>`
  ve `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (Gmail ve Yahoo toplu
  gönderimde bunu arıyor).
- Hem düz metin hem HTML; HTML tablo düzeni ve satır içi stil (e-posta
  istemcileri modern CSS'i desteklemez). Görsel yok, izleme pikseli yok,
  bağlantı sarmalama kapalı (Resend'de "click/open tracking" kapatılır —
  hem gizlilik hem `/gizlilik`'te söylenebilecek net bir cümle).
- Dil: `user_settings.locale`. Şablonlar sitedeki `L(lang)` çiftli yazım
  kuralını kullanır; `announce.ts` yalnızca Türkçe olduğu için İngilizce sonuç
  cümlesi şablonun içinde yazılır.
- Reklam, tanıtım, kampanya **yok** (§7.6).

### 5.5 İzleme

- Betik çıkış kodu: herhangi bir satır `failed` olduysa ya da veritabanına
  bağlanılamadıysa 1 (iş kırmızı, GitHub e-posta atar).
- `$GITHUB_STEP_SUMMARY`'ye sayılar yazılır.
- Günlük tavana takılıp kuyrukta `result` kaldıysa `::warning::` — "kota
  yetmedi" işareti, §2.4'teki geçiş kararının tetikleyicisi.
- Günlüğe e-posta adresi, kullanıcı kimliği ya da sağlayıcı yanıt gövdesi
  **yazılmaz** (B-8). Test bunu denetler (§11).

### 5.6 Bakım işi

Günlük işte ikinci bir küçük adım (`npm run accounts:cleanup`):
- 7 günde doğrulanmamış hesapları siler (başkasının adresiyle açılmış kayıtlar birikmesin);
- süresi dolmuş `session` ve `verification` satırlarını siler;
- 90 günden eski `email_deliveries` satırlarını siler (saklama süresi, §7.4);
- 1 günden eski `rateLimit` satırlarını siler.

---

## 6. Kimlik doğrulama ve güvenlik

### 6.1 Oturum

- **Veritabanı oturumu** (çerezde rastgele belirteç, karşılığı `session`
  tablosunda). JWT (imzalı, sunucuda karşılığı olmayan belirteç) yerine bu
  seçildi: şifre değişince ya da hesap silinince oturum anında iptal edilebilir.
- Çerez: `HttpOnly` (JavaScript okuyamaz), `Secure` (yalnızca HTTPS),
  `SameSite=Lax` (başka siteden gelen POST'ta gönderilmez), `__Secure-` önekli.
  Süre 30 gün, kullanıldıkça uzar.
- Taban adres `https://www.faizradar.com` (kanonik alan adı) —
  `BETTER_AUTH_URL` ile sabitlenir; `www`'suz adres zaten yönleniyor.
- Önizleme dağıtımlarında (Vercel preview) hesap özelliği kapalıdır: secret'lar
  yalnızca Production ortamına tanımlanır.

### 6.2 Şifre ve hesap akışları

- En az 10 karakter, üst sınır 128; "büyük harf + simge" kuralı yok (güncel
  NIST önerisi: uzunluk, bileşim kuralından değerlidir).
- Karma: kitaplığın varsayılanı (scrypt — bilerek yavaş, kaba kuvvete dayanıklı).
- **E-posta doğrulanmadan oturum açılmaz ve bildirim gitmez.** Aksi halde site,
  başkasının adresine e-posta yollatmak için kullanılabilir.
- Sıfırlama belirteci tek kullanımlık, 1 saat geçerli; kullanılınca bütün
  oturumlar kapanır.
- **Hesap var mı sızdırılmaz:** "şifremi unuttum" her adrese aynı yanıtı verir;
  kayıtta mevcut adres için de aynı "e-postanızı kontrol edin" ekranı
  gösterilir (kitaplığın bu davranışı kurulu sürümde doğrulanmalı).
- Google ile giriş: Google'ın doğruladığı e-posta mevcut hesabın e-postasıyla
  aynıysa hesaplar bağlanır; yalnızca `email` ve `openid` kapsamı istenir
  (profil fotoğrafı ve ad alınmaz).

### 6.3 Yetkilendirme

- `src/lib/auth/session.ts` içinde tek fonksiyon: `requireUser()` — oturumu
  okur, yoksa sayfada `/giris`'e yönlendirir, uç noktada 401 fırlatır.
  Next belgesindeki "Data Access Layer" deseni.
- `src/lib/account/*` fonksiyonlarının hepsi `userId` parametresi alır ve her
  sorguda `where user_id = $1` kullanır; kullanıcı kimliği **asla** istek
  gövdesinden okunmaz. (En yaygın yetki hatası — IDOR: başkasının kimliğini
  yazıp verisine ulaşmak — böyle önlenir.)
- Proxy'ye oturum denetimi eklenmez (B-5).

### 6.4 CSRF, girdi doğrulama, istek sınırı

- **CSRF** (başka bir sitenin kullanıcının çereziyle istek yaptırması):
  `SameSite=Lax` + durum değiştiren her uç noktada `Origin` başlığı denetimi
  (`SITE_URL` ile aynı olmalı) + yalnızca `application/json` gövde kabulü.
  Better Auth kendi uç noktalarında bunu yapar; bizimkiler için
  `src/lib/http.ts`'te tek yardımcı.
- **Girdi doğrulama:** gövdeler çok küçük (banka listesi, üç boolean). Banka
  kodu için mevcut `isBankCode`, gerisi elle tip denetimi. Ayrı bir şema
  kitaplığı (zod) eklenmez; gövdeler büyürse eklenir.
- **İstek sınırı** (Better Auth, veritabanı depolamalı): giriş 5/dk, kayıt
  3/saat, şifre sıfırlama ve doğrulama e-postası 3/saat (IP başına). Ayrıca
  kayıt formunda görünmez bir "bal küpü" alanı (insan doldurmaz, bot doldurur).
- Vercel Firewall'da `/api/auth/*` için tek bir oran kuralı ikinci savunma
  hattı olarak eklenebilir (ücretsiz katmanda kural sayısı sınırlı; doğrulayın).

### 6.5 CSP'ye etkisi

Bugünkü rapor modundaki politika değişmeden kalabilir; nedenleri ve dikkat
edilecekler:

| Yönerge | Etki |
| --- | --- |
| `connect-src 'self'` | Kimlik ve hesap çağrıları aynı kaynağa gider — değişiklik yok |
| `form-action 'self'` | **Dikkat.** Chrome bu yönergeyi form gönderimini izleyen *yönlendirmelere* de uygular. "Google ile devam et" bir `<form>` POST'u olur ve sunucu Google'a yönlendirirse CSP zorlamaya alındığında engellenir. Çözüm: düğme `fetch` ile adresi alıp `window.location` ile gitsin (Better Auth istemcisinin varsayılanı). Form kullanılacaksa `form-action`'a `https://accounts.google.com` eklenir |
| `img-src 'self' data: blob:` | Google profil fotoğrafı gösterilmez (zaten alınmıyor) — değişiklik yok |
| `script-src` | Turnstile/reCAPTCHA eklenirse `challenges.cloudflare.com` ve `frame-src` gerekir. **İlk sürümde bot koruması eklenmiyor** (bal küpü + doğrulama + istek sınırı); kötüye kullanım görülürse eklenir |
| `frame-ancestors 'none'` | Giriş sayfasının başka sitede çerçevelenmesini (tıklama tuzağı) zaten engelliyor |

Hesap sayfalarının yanıtına ayrıca `Cache-Control: no-store` ve
`Referrer-Policy: no-referrer` (sıfırlama belirteci taşıyan adres başka siteye
sızmasın) eklenir. CSP'yi zorlamaya almadan önce yapılacak gerçek tarayıcı
denemesine (ARCHITECTURE §10) giriş, kayıt ve Google akışı da eklenmeli.

### 6.6 Sırlar ve veritabanı yetkisi

| Değişken | Nerede | Ne |
| --- | --- | --- |
| `ACCOUNTS_DATABASE_URL` | Vercel (Production), GitHub secret | Havuzlu bağlantı |
| `ACCOUNTS_DATABASE_URL_DIRECT` | yalnızca yerel `.env.local` | Göçler için doğrudan bağlantı |
| `BETTER_AUTH_SECRET` | Vercel | Çerez imzalama anahtarı (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | Vercel | `https://www.faizradar.com` |
| `RESEND_API_KEY` | Vercel, GitHub secret | Gönderim anahtarı — Resend'de "yalnızca gönderim" yetkili ve tek alan adına kısıtlı oluşturulur |
| `RESEND_WEBHOOK_SECRET` | Vercel | Webhook imza anahtarı |
| `UNSUBSCRIBE_SECRET` | Vercel, GitHub secret | Çıkış belirteci imzası |
| `MAIL_FROM` | Vercel, GitHub değişkeni | `Faiz Radar <karar@bildirim.faizradar.com>` |
| `GOOGLE_CLIENT_ID` / `_SECRET` | Vercel | Opsiyonel |

**Dar yetkili rol (önerilir, Adım 12):** GitHub'daki bağlantı adresi
uygulamanınkiyle aynı kullanıcı olmasın. Neon'da ikinci bir Postgres rolü
(`notifier`) açılır: `user` (yalnızca `id`, `email`, `emailVerified`
sütunları), `bank_follows`, `user_settings` üzerinde `select`;
`email_deliveries` üzerinde `select, insert, update`; bakım işi için gereken
`delete`'ler. Şifre karmalarını ve oturum belirteçlerini **okuyamaz**. GitHub
secret'ı sızsa bile hesaplar ele geçirilemez.

### 6.7 Hata yönetimi

- Uç noktalar tek bir sarmalayıcıdan geçer (`src/lib/http.ts`): bilinen hata
  sınıfları (`HttpError(status, code, message)`) JSON'a çevrilir; bilinmeyen
  hata `console.error` ile günlüğe yazılır ve kullanıcıya genel bir 500 döner
  (yığın izi ya da SQL metni sızmaz).
- Veritabanı ulaşılamazsa hesap sayfası "Hesap hizmeti şu an kullanılamıyor"
  gösterir (503); içerik sayfaları etkilenmez (ilke 1).
- Günlüklerde e-posta adresi yerine kullanıcı kimliği kullanılır.
- Hata izleme servisi (Sentry) ilk sürümde yok; Vercel günlükleri yeter.
  Kullanıcı sayısı artınca eklenir (ücretsiz katmanı var; KVKK'da yeni bir
  aktarım alıcısı demektir).

---

## 7. KVKK açısından yapılacaklar

> Hukuki görüş değildir. Özellikle §7.5 için bir avukata ya da KVKK
> danışmanına bir kez danışmanız iyi olur.

### 7.1 Veri envanteri

Gizlilik sayfasındaki tablonun kaynağı bu olacak.

| Veri | Amaç | Hukuki sebep (KVKK m.5) | Saklama |
| --- | --- | --- | --- |
| E-posta adresi | Hesap, giriş, bildirim gönderimi | Sözleşmenin kurulması ve ifası (m.5/2-c) | Hesap silinene kadar |
| Şifre karması | Giriş | m.5/2-c | Hesap silinene kadar |
| Takip edilen bankalar, bildirim tercihleri, dil | Hizmetin kendisi | m.5/2-c | Hesap silinene kadar |
| Oturum kaydı: IP adresi, tarayıcı bilgisi | Güvenlik, kötüye kullanımı önleme | Meşru menfaat (m.5/2-f) | Oturum süresi (30 gün) |
| İstek sınırı sayaçları (IP) | Kötüye kullanımı önleme | m.5/2-f | 1 gün |
| Gönderim kayıtları (kime, hangi karar, ne zaman) | Çift gönderimi önleme, sorun giderme | m.5/2-f | 90 gün |
| Google hesap kimliği (Google ile girişte) | Giriş | m.5/2-c | Hesap silinene kadar |
| Aydınlatma metni sürümü ve tarihi | İspat yükümlülüğü | Hukuki yükümlülük (m.5/2-ç) | Hesap silinene kadar |

**Veri küçültme:** ad-soyad, telefon, doğum tarihi istenmez. Google'dan ad ve
fotoğraf alınmaz. Özel nitelikli veri yok.

### 7.2 Aydınlatma metni (m.10)

`/gizlilik` sayfası güncellenir (iki dilde; bağlayıcı metin Türkçe). Zorunlu
içerik: veri sorumlusunun kimliği (zaten var), işlenen veriler ve amaçları
(§7.1 tablosu), kimlere ve hangi amaçla aktarıldığı (§7.5), toplama yöntemi
ve hukuki sebebi, m.11'deki haklar ve başvuru yolu (`iletisim@faizradar.com`).
Giriş cümlesi ("hesap, form, çerez yok") ve `UPDATED` tarihi değişir.

Kayıt formunda, düğmenin hemen üstünde: "Kayıt olarak
[Aydınlatma Metni](/gizlilik)'ni okuduğunuzu beyan edersiniz." Metnin sürümü
(`PRIVACY_VERSION = "2026-12"` gibi bir sabit) ve gösterildiği an
`user_settings`'e yazılır.

### 7.3 Açık rıza: bu tasarımda gerekmiyor — ve istenmemeli

Açık rıza, başka bir hukuki sebep **yokken** gerekir. Burada kullanıcı hesabı
kendisi açıyor, bankayı kendisi seçiyor ve bildirimi kendisi istiyor: işleme,
istediği hizmetin ifası için zorunlu (m.5/2-c). Kurul'un yerleşik görüşü,
başka sebep varken açık rıza istemenin yanıltıcı olduğu yönünde. Bu yüzden:

- "Kabul ediyorum" kutusuyla rıza **toplanmaz**; aydınlatma ile rıza zaten
  ayrı ayrı yapılmalıdır (Aydınlatma Yükümlülüğü Tebliği).
- Bildirimler varsayılan olarak hiçbir bankaya bağlı değildir; banka seçmek
  açık ve geri alınabilir bir istektir. Çift onay (e-posta doğrulama) adresin
  sahibinin istediğini kanıtlar.
- **Açık rıza ne zaman gerekir:** tanıtım/pazarlama e-postası (bülten, yeni
  özellik duyurusu, ücretli plan teklifi) göndermek isterseniz. O zaman ayrı,
  işaretlenmemiş bir kutu ve ayrı bir kayıt gerekir. İlk sürümde böyle bir
  e-posta yok.

### 7.4 Veri silme, erişim, saklama

- **Kendi kendine silme:** `/hesap` → "Hesabımı sil" → e-postayı yazarak onay
  → `DELETE /api/account`. Zincirli silme bütün tabloları temizler. Silme
  onayı e-postası gider (son e-posta).
- **Kendi kendine erişim:** "Verilerimi indir" → `GET /api/account/export`.
- **Başvuru:** e-postayla gelen talepler 30 gün içinde ücretsiz yanıtlanmalı
  (m.13). Kendi kendine silme ve indirme bunların çoğunu karşılar.
- **Üçüncü taraflardaki izler:** Resend gönderim günlükleri (panelden saklama
  süresi kısaltılır; hesap silme sonrası kalan kayıt için gizlilik sayfasında
  süre yazılır), Vercel istek günlükleri (kısa süreli), Neon yedekleri
  (ücretsiz katmanda geçmişe dönük geri yükleme penceresi kısa — süre
  aydınlatma metnine yazılır).
- **Otomatik silme:** §5.6'daki bakım işi saklama sürelerini uygular. Yazıp
  uygulamamak, hiç yazmamaktan kötüdür.
- **Hareketsiz hesap:** ilk sürümde kural yok. İleride "24 ay giriş yok →
  uyarı e-postası → silme" eklenebilir.

### 7.5 Yurt dışına aktarım (m.9) — en çetrefilli kısım

Neon, Resend, Vercel (ve Google girişi) yurt dışındadır; e-posta adresi bu
şirketlerin sunucularında işlenir. 2024'teki değişiklikten sonra yurt dışına
aktarımın olağan yolu **açık rıza değil**, "uygun güvence"dir — pratikte
Kurul'un yayımladığı **standart sözleşme** metninin alıcıyla imzalanması ve 5
iş günü içinde Kurul'a bildirilmesi. Açık rıza yalnızca arızi (tek seferlik)
aktarımlar için istisna olarak kaldı.

Dürüst durum: küçük sitelerin çoğu bunu yapmıyor, ama yükümlülük duruyor.
Seçenekler, tercih sırasıyla:

1. **Veriyi mümkün olduğunca AB'de tutun** (Neon'da Frankfurt bölgesi,
   Resend'de AB bölgesi). Aktarım yükümlülüğünü kaldırmaz (AB için yeterlilik
   kararı yok) ama riski ve soruları azaltır; ayrıca gecikme Türkiye'ye daha yakın.
2. **Sağlayıcıların veri işleme sözleşmelerini (DPA) kabul edin** ve bir
   kopyasını saklayın — ücretsiz, panelden yapılır, her durumda gerekli.
3. **Standart sözleşme** yolunu bir danışmanla değerlendirin. Yabancı
   sağlayıcılar Türk standart sözleşmesini imzalamaya çoğu zaman yanaşmaz;
   yanaşmazlarsa bu, gelir eklemeden önce çözülmesi gereken açık bir risktir.
4. Aydınlatma metninde aktarımı **açıkça yazın**: hangi şirket, hangi ülke,
   hangi amaç. Gizlemek, yapmamaktan kötüdür.

Bu madde, "şifresiz abonelik" alternatifinde de aynen geçerlidir; e-posta
adresi toplayan her tasarımın maliyetidir.

### 7.6 Diğer yükümlülükler

- **VERBİS (veri sorumluları sicili):** çalışan sayısı ve yıllık bilanço
  eşiklerinin altındaki, ana faaliyeti özel nitelikli veri işlemek olmayan veri
  sorumluları muaftır. Kişisel bir site büyük olasılıkla muaf; güncel eşikleri
  Kurul'un sitesinden doğrulayın.
- **Ticari elektronik ileti / İYS:** kullanıcının kendi istediği karar
  bildirimleri tanıtım içermediği sürece "ticari ileti" sayılmaz, İYS kaydı
  gerekmez. E-postalara reklam, kampanya ya da ücretli plan tanıtımı
  **koymayın**; koyacağınız gün İYS ve ayrı onay gündeme gelir.
- **Çerez:** oturum çerezi "zorunlu çerez"dir; onay bandı gerekmez ama
  gizlilik sayfasında adı, amacı ve süresi yazılır. Analitik hâlâ çerezsiz.
- **Veri ihlali:** kişisel veri sızarsa 72 saat içinde Kurul'a ve en kısa
  sürede ilgili kişilere bildirim (m.12/5). README'ye üç satırlık bir "ihlal
  olursa" notu: secret'ları döndür, oturumları sil (`delete from session`),
  bildir.
- **Yaş:** kayıt formunda "18 yaşından büyüğüm" beyanı tek cümleyle.
- **Kullanım koşulları:** kısa bir sayfa ya da `/gizlilik`'e bölüm: yatırım
  tavsiyesi değildir, e-postanın zamanında ulaşacağı garanti edilmez, hesap
  kötüye kullanımda kapatılabilir.

---

## 8. Vercel Hobby, ticari kullanım ve gelir

**Bugün:** Hobby planı ticari olmayan kişisel kullanım içindir. Hesap açtırmak
ve e-posta göndermek tek başına ticari kullanım değildir; site reklamsız ve
ücretsiz kaldıkça Hobby'de kalınabilir. Atlanta Fed lisansı da (kişisel ve
eğitim amaçlı, ARCHITECTURE §6) aynı şeyi istiyor — iki kısıt aynı yöne bakıyor.

**Gelir eklenmeden önce, sırasıyla:**

1. **Veri lisansları** (asıl engel bu, Vercel değil): Atlanta Fed MPT
   kaldırılır ya da lisanslanır; BoE OIS beklentisi (ticari olmayan) ve BoE
   metinleri gözden geçirilir; TCMB karar metinleri için yazılı izin.
2. **Vercel Pro** (aylık ~20 $): reklam, ödeme alma, ortaklık bağlantısı Hobby
   koşullarına aykırıdır. Bağışın kapsamı için Vercel'in "Fair Use" sayfasını
   okuyun (§13).
3. **KVKK yurt dışı aktarım** (§7.5) çözülmüş olmalı.
4. **Ödeme ve vergi:** şahıs şirketi/fatura, ödeme sağlayıcısı (iyzico,
   Paddle, Lemon Squeezy — son ikisi satıcı sıfatıyla vergiyi üstlenir).
5. **E-posta kotası:** ücretli kullanıcıya "kota doldu, e-postan gitmedi"
   denemez; ücretli e-posta katmanı.

**Tasarımın buna hazırlığı:**
- Vercel'e özgü servis yok; Pro'ya geçiş plan değişikliğidir, başka bir
  barındırıcıya (Cloudflare, kendi sunucunuz) taşımak da mümkün kalır.
- Hesap sistemi ücretli katmanın ön koşuludur ve hazır olur; `user`'a ileride
  `plan` alanı eklemek tek göçtür. **Şimdi eklenmez** (kullanılmayan alan).
- ARCHITECTURE'daki sıra korunur: v0 anahtarsız API → v1 ücretsiz anahtar →
  v2 ücretli.

**Ücretsiz katman sınırlarının özeti (hepsi §13'te doğrulanacak):**

| Servis | Sınır | Bu projede ilk dolacak olan |
| --- | --- | --- |
| Resend | ~100 e-posta/gün, ~3.000/ay | **Evet** — bir bankanın ~90 takipçisi |
| Neon | ~0,5 GB, sınırlı işlem saati | Hayır |
| Vercel Hobby | fonksiyon çağrısı ve süre kotaları | Hayır (hesap sayfaları az trafik alır) |
| GitHub Actions | herkese açık depoda ücretsiz | Hayır |
| cron-job.org | mevcut | Değişmiyor |

---

## 9. Klasör yapısı

Mevcut katman kuralları (ARCHITECTURE §3) aynen geçerli: sayfalar ince, gövde
`src/views/`'ta, iş mantığı `src/lib/`'te, yazma işleri `scripts/`'te.
`+` yeni, `~` değişen dosya.

```
db/migrations/
+ 005_auth.sql                     Better Auth tabloları (CLI çıktısı, gözden geçirilmiş)
+ 006_follows_notifications.sql    bank_follows, user_settings, email_deliveries

src/lib/
~ db.ts                            + getAccountsPool() (ACCOUNTS_DATABASE_URL); getPool() değişmez
+ http.ts                          HttpError, json(), handle() sarmalayıcı, Origin denetimi
+ auth/
+   auth.ts                        betterAuth({...}) yapılandırması — "server-only"
+   client.ts                      tarayıcı istemcisi ("use client" tarafı için)
+   session.ts                     getUser(), requireUser()
+ account/
+   follows.ts                     getFollows(userId), setFollows(userId, banks)
+   settings.ts                    getSettings(userId), updateSettings(userId, patch)
+   export.ts                      exportAccount(userId)
+   delete.ts                      deleteAccount(userId)
+ mail/
+   mailer.ts                      Mailer arayüzü + sürücü seçimi (resend | console | memory)
+   resend.ts                      fetch ile Resend API
+   templates.ts                   verifyEmail, resetPassword, reminder, result, accountDeleted
+   layout.ts                      ortak HTML iskeleti ve altbilgi
+ notify/
+   due.ts                         dueNotifications(meetings, now) — saf
+   outbox.ts                      enqueue(), expire(), drain() — veritabanı + Mailer
+   unsubscribe.ts                 signToken(), verifyToken()

src/app/api/
+ auth/[...all]/route.ts           Better Auth'un bütün uç noktaları
+ account/route.ts                 GET, DELETE
+ account/follows/route.ts         PUT
+ account/settings/route.ts        PATCH
+ account/export/route.ts          GET
+ unsubscribe/route.ts             POST
+ webhooks/resend/route.ts         POST

src/app/(tr)/  ve  src/app/en/     (ikisinde aynı ağaç — route-parity testi)
+ kayit/page.tsx
+ giris/page.tsx
+ sifre-sifirla/page.tsx
+ sifre-yenile/page.tsx
+ hesap/page.tsx
+ abonelik/page.tsx

src/views/
+ account/
+   SignUpPage.tsx  SignInPage.tsx  ResetRequestPage.tsx  ResetPage.tsx
+   AccountPage.tsx                veri çeker, bölümleri dizer
+   UnsubscribePage.tsx
~ PrivacyPage.tsx                  KVKK güncellemesi
~ SiteShell.tsx                    menüye sabit "Hesap" bağlantısı

src/components/account/            hepsi "use client"
+ AuthForm.tsx                     kayıt/giriş/sıfırlama formlarının ortak gövdesi
+ FollowsForm.tsx                  altı banka onay kutusu
+ SettingsForm.tsx                 bildirim anahtarları
+ DangerZone.tsx                   veriyi indir, hesabı sil

scripts/
~ db-migrate.ts                    adres seçimi + sertifika doğrulama
+ send-notifications.ts            notify:send (--kind, --dry-run, --now=)
+ accounts-cleanup.ts              accounts:cleanup
~ a11y-check.ts                    /giris ve /kayit listeye eklenir

tests/
+ notify-due.test.ts               saf
+ mail-templates.test.ts           saf
+ unsubscribe-token.test.ts        saf
+ http.test.ts                     saf
+ db/                              gerçek Postgres ister (TEST_DATABASE_URL)
+   migrations.test.ts
+   follows.test.ts
+   outbox.test.ts
+   account-delete.test.ts
+   helpers.ts                     boş şema kur, kullanıcı ekle

.github/workflows/
~ ci.yml                           postgres servis kabı + test:db
~ fetch-meetings.yml               notify:send (reminder) + accounts:cleanup adımları
~ news.yml                         notify:send (result) adımı

~ .env.example  ~ README.md  ~ ARCHITECTURE.md (§1 tablo, §2 şema, §4 yeni kurallar, §8.5, §9)
~ src/app/robots.ts                hesap yolları kapalı
~ package.json                     better-auth; test:db, notify:send, accounts:cleanup betikleri
```

`src/proxy.ts` ve `next.config.ts` **değişmez** (CSP zorlamaya alınana kadar).

---

## 10. `/api/v1` ile hesapların ilişkisi

### Öneri: şimdilik ilişkilendirmeyin

API anahtarı ve istek sınırı **gerekli değil**; eklemek bugün zarar verir:

1. **Önbelleği bozar.** `/api/v1` yanıtları statik üretilip CDN'den dönüyor
   (`s-maxage` 1 saat). Anahtar denetimi her isteğin bir fonksiyon çalıştırıp
   veritabanına (ya da Redis'e) gitmesi demek. Bugün kötüye kullanımın yükünü
   CDN taşıyor; anahtarla birlikte o yük Hobby kotanıza ve Neon'a biner —
   koruma eklerken dayanıklılığı azaltmış olursunuz.
2. **Korunacak bir şey yok.** API yalnızca yeniden dağıtılabilir veriyi
   veriyor (ARCHITECTURE §4, §6); lisanslı veri zaten dışarıda. Anahtar,
   kullanıcıya bugün hiçbir ek şey sunmaz.
3. **Söz verilmiş bir sıra var.** ARCHITECTURE: "Anahtar, kayıt ve ücretli
   katman ancak kullanım görülünce." Kullanım verisi henüz yok.
4. **KVKK yüzeyini büyütür:** anahtar başına kullanım kaydı yeni bir kişisel
   veri kategorisidir.

Bunun yerine şimdi yapılabilecek, bedelsiz iki şey:
- `/gelistiriciler` sayfasına "kullanım amacınızı yazın" için iletişim
  bağlantısı (kimin kullandığını öğrenmenin en ucuz yolu);
- Vercel Firewall'da `/api/*` için tek bir kaba oran kuralı (kod gerektirmez).

### Ne zaman gerekli olur

- Önbelleğe alınamayan bir uç nokta eklendiğinde (kişiye özel sorgu, geniş
  tarih aralığı filtresi, webhook aboneliği);
- ücretli katman açıldığında (anahtar = faturalama birimi);
- tek bir tüketici CDN'i atlatacak biçimde (rastgele sorgu parametreleriyle)
  kötüye kullandığında.

### O gün için tasarım (opsiyonel Faz 6)

- **Anonim erişim kalır**, önbellekten döner. Anahtar *ek* bir şey açar; v1
  sözleşmesi bozulmaz.
- **Anahtar biçimi:** `fr_live_<32 rastgele karakter>`. Yalnızca oluşturulduğu
  an bir kez gösterilir; veritabanında `sha256` karması ve ilk 12 karakteri
  (listede tanımak için) saklanır (§3.4). Kullanıcı başına en çok 3 anahtar.
- **Uç noktalar:** `GET /api/account/keys`, `POST /api/account/keys`
  (`{ name }` → anahtar bir kez döner), `DELETE /api/account/keys/:id`.
- **Denetim yeri proxy'dir, yalnızca anahtarlı isteklerde:** eşleyiciye
  `{ source: "/api/v1/:path*", has: [{ type: "header", key: "authorization" }] }`
  eklenir. Anahtarsız istek proxy'ye hiç uğramaz (bugünkü davranış); anahtarlı
  istek proxy'de doğrulanır, sayaç artar, yanıt yine önbellekten gelir.
- **Sayaç:** Upstash Redis + `@upstash/ratelimit` (kayan pencere). Postgres bu
  iş için yavaş ve her istekte yazma demek; proxy'de `pg` kullanmak da zahmetli.
- **Yanıt başlıkları:** `RateLimit-Limit`, `RateLimit-Remaining`,
  `RateLimit-Reset`; aşımda `429` + `Retry-After`.

Portföy açısından bu faz gösterişlidir ama ilk beş faz bitmeden başlamayın;
"neden eklemedim" gerekçesi (bu bölüm) de en az kod kadar iyi bir mülakat cevabıdır.

---

## 11. Test stratejisi

Mevcut düzen korunur: Node'un yerleşik çalıştırıcısı (`tsx --test`), yeni test
kitaplığı yok; Playwright yalnızca `a11y-check.ts` üzerinden.

### 11.1 Üç katman

| Katman | Ne | Nasıl | Nerede koşar |
| --- | --- | --- | --- |
| **Saf birim** | `dueNotifications`, şablonlar, çıkış belirteci, `http.ts` yardımcıları, banka listesi doğrulaması | Girdi → çıktı; ağ ve veritabanı yok | `npm test` (bugünkü gibi her push'ta) |
| **Veritabanı** | Göçler, `follows`, `outbox`, hesap silme | Gerçek Postgres; her test dosyası boş bir şemada göçleri kurar | `npm run test:db` — CI'da servis kabı, yerelde `TEST_DATABASE_URL` varsa |
| **Uçtan uca duman** | Kayıt → doğrulama → banka seç → çıkış → giriş | Playwright betiği, `console` sürücüsünün yazdığı bağlantıyı okur | CI'da a11y adımının yanında |

`npm test` veritabanı **istemez**: `tests/db/` ayrı klasörde ve ayrı betikte
(`"test:db": "tsx --test tests/db/*.test.ts"`). `TEST_DATABASE_URL` yoksa bu
testler `skip` ile atlanır, böylece katkıcı Postgres kurmadan çalışabilir.

### 11.2 Mutlaka yazılacak testler

**`notify-due.test.ts`** — projenin "gerçek örnekle sına" alışkanlığıyla:
- Yarınki karar → `reminder`; bugün ve saati geçmemiş → `reminder`; saati geçmiş → yok.
- TRT gün sınırı: 21:30 UTC'deki bir karar TRT'de ertesi gündür (mevcut
  `trtDayKey` davranışı — yaz/kış saati örnekleriyle: Fed Aralık 22:00, Eylül 21:00).
- Sonuç: oran dolu ve 2 saat önce → `result`; 25 saat önce → yok; oran boş → yok.
- İptal edilmiş toplantı → hiçbir şey. BoJ (`timeTbd`) → hatırlatma var, metinde saat yok.

**`mail-templates.test.ts`:**
- Her şablonun `text` ve `html` gövdesinde çıkış bağlantısı ve "yatırım
  tavsiyesi değildir" var.
- Türkçe karakterler bozulmadan çıkar; HTML'e giren her değişken kaçışlanır
  (`<script>` içeren bir banka notu düz metin olarak görünür).
- İngilizce şablonda Türkçe, Türkçe şablonda İngilizce kelime kalmaz
  (ARCHITECTURE'daki iki dil kuralının e-posta karşılığı).

**`unsubscribe-token.test.ts`:** imzala → doğrula; bir karakteri değişen
belirteç reddedilir; başka kullanıcının kimliğiyle imza tutmaz; karşılaştırma
`timingSafeEqual` ile (zamanlama saldırısına karşı sabit süreli karşılaştırma).

**`tests/db/outbox.test.ts`** — sistemin kalbi:
- `enqueue` iki kez çağrılır → satır sayısı değişmez.
- Doğrulanmamış, anahtarı kapalı ya da `email_blocked` kullanıcıya satır oluşmaz.
- `drain` + `memory` sürücüsü: 3 bekleyen → 3 gönderim, hepsi `sent`.
- Sürücü ikinci gönderimde geçici hata verir → o satır `pending`, `attempts = 1`,
  diğerleri `sent`; ikinci `drain` yalnızca kalanı gönderir.
- Günlük tavan 2 iken 3 bekleyen → 2 gider, 1 bekler.
- Saati geçmiş hatırlatma → `skipped`.
- **Günlük sızıntı testi:** `drain` sırasında `console.log/error` yakalanır;
  çıktıda `@` geçmez.

**`tests/db/account-delete.test.ts`:** silinen kullanıcının `session`,
`account`, `bank_follows`, `user_settings`, `email_deliveries` satırları sıfır;
başka kullanıcının satırlarına dokunulmamış.

**`tests/db/follows.test.ts`:** `setFollows` tam listeyi uygular (eksilen
silinir, eklenen eklenir); geçersiz kod hata verir ve hiçbir şey değişmez
(transaction); A kullanıcısının çağrısı B'nin satırını etkilemez.

**`tests/db/migrations.test.ts`:** boş veritabanında `001`→`006` hatasız;
ikinci çalıştırma hiçbir şey yapmaz.

**Mevcut testlere etkisi:** `route-parity.test.ts` yeni sayfalarla kendiliğinden
genişler (iki ağaçta da olmalılar). `seed.test.ts` değişmez.

### 11.3 CI değişikliği

`ci.yml`'e bir servis kabı (`postgres:17`) ve `npm test`'ten sonra
`npm run db:migrate && npm run test:db` adımı. A11y listesine `/giris` ve
`/kayit` (390 ve 1280 px). Uçtan uca duman testi `ACCOUNTS_DATABASE_URL` aynı
servis kabına, `MAIL_DRIVER=console` ayarlanarak koşar.

### 11.4 Elle doğrulama (otomatikleştirilemeyen)

- Gerçek gelen kutusu: Gmail, Outlook ve bir Türk sağlayıcıda e-posta spam'e
  düşmüyor, tek tık çıkış düğmesi görünüyor (mail-tester.com puanı ≥ 9/10).
- 390 px'te formlar (ARCHITECTURE: "gerçekten bakılarak denetlenir").
- Üretimde ilk hafta `notify:send -- --dry-run`: yalnızca sayıları yazar, göndermez.

---

## 12. Uygulama planı

**Boyut ölçütü — "Sonnet tek oturum":** tek bir konu, en çok ~10 dosya ve
~500 satır, doğrulaması komutla yapılabilen iş. ✅ sığar · ⚠️ sığar ama
sınırda (bölme önerisi yazılı) · 👤 kod değil, sizin elle yapacağınız iş.

Her adımın ortak "bitti" koşulu: `npx tsc --noEmit`, `npm run lint`,
`npm test`, `npx next build` yeşil; `ACCOUNTS_DATABASE_URL` **tanımsızken**
site bugünkü gibi çalışıyor. Aşağıda yalnızca adıma özgü ölçütler yazılı.

Her kod adımının başında ajan şunları okumalı: bu belgenin ilgili bölümü,
`node_modules/next/dist/docs/01-app/02-guides/authentication.md` ve
`data-security.md`, kurulu Better Auth sürümünün belgesi.

### Faz 0 — Hazırlık

**Adım 0 · Hesaplar ve DNS** 👤
- Neon projesi (Frankfurt), iki bağlantı adresi; Resend hesabı,
  `bildirim.faizradar.com` için SPF/DKIM/DMARC; §13'teki varsayımların doğrulanması.
- **Bitti:** `psql "$ACCOUNTS_DATABASE_URL_DIRECT" -c "select 1"` çalışıyor;
  Resend panelinde alan adı "verified"; §13 listesindeki her satırın yanına
  doğrulanan değer yazıldı.

### Faz 1 — Veritabanı temeli

**Adım 1 · Hesap havuzu, göç adresi, CI'da Postgres** ✅ — *yapıldı (11 Kasım 2026), commit'lenmedi*
- `getAccountsPool()`; `db-migrate.ts` adres seçimi ve sertifika doğrulaması;
  `test:db` betiği, `tests/db/helpers.ts`, `migrations.test.ts`; `ci.yml`'e
  servis kabı; `.env.example`. Göç mantığı `scripts/migrations.ts`'e alındı
  (betik ve testler aynı fonksiyonu çağırır); testler şema başına yalıtılır,
  bu yüzden CI'da ayrıca `db:migrate` koşmaz.
- **Bitti:** CI'da `test:db` yeşil ve mevcut dört göç boş veritabanına
  kuruluyor; `DATABASE_URL` davranışı değişmedi (README'deki iki kipli derleme
  hâlâ geçiyor).

### Faz 2 — Kimlik

**Adım 2 · Better Auth çekirdeği ve Mailer iskeleti** ✅ — *yapıldı (11 Kasım 2026)*
- `better-auth` (sürüm sabit), `005_auth.sql`, `auth.ts`, `session.ts`,
  `/api/auth/[...all]`, `Mailer` arayüzü + `console` ve `memory` sürücüleri,
  doğrulama ve sıfırlama şablonları (iki dilde) + `mail-templates.test.ts`.
  Arayüz yok.
- Uygulamada tasarımdan ayrılan yerler: yapılandırma `auth/config.ts`'te
  (bağımlılıkları parametre alır, testler aynısını kurar), tekil örnek
  `auth/auth.ts`'te; `session.ts` ilk tüketicisiyle birlikte Adım 5'e kaldı;
  curl ölçütü `tests/db/auth.test.ts` olarak otomatikleşti. Kitaplıkta
  doğrulananlar (1.7.20): uç nokta adları §4.1'deki gibi; kayıtlı adresle
  kayıt aynı yanıtı veriyor; 429 yanıtı `Retry-After` değil `X-Retry-After`
  taşıyor; e-postanın dili bağlantıdaki `callbackURL`'den okunuyor
  (`user_settings` gelene kadar tek kaynak).
- **Bitti:** yerelde `curl` ile kayıt → terminalde doğrulama bağlantısı →
  bağlantı açılınca `emailVerified = true` → `curl` ile giriş çerez döndürüyor;
  doğrulanmamış hesap giriş yapamıyor; 6. hatalı giriş denemesi 429.

**Adım 3 · Kayıt ve giriş sayfaları** ✅ — *yapıldı (11 Kasım 2026)*
- `/kayit`, `/giris` (iki dil), `AuthForm`, `client.ts`; form hataları
  erişilebilir (`aria-describedby`, `role="alert"`); `robots.ts`; a11y listesi.
- Uygulamada tasarımdan ayrılan yerler: `client.ts` yok — form kimlik uçlarına
  düz `fetch` ile gider (kitaplığın istemcisi iki çağrı için fazladan paket
  yüküydü); `robots.ts` değişmedi — sayfalar `/bu-hafta` gibi yalnızca
  `noindex` (robots'ta kapatılan sayfa taranamadığı için `noindex`'i de
  görülmez); a11y betiği artık 200 dönmeyen sayfada hata verir. Giriş sonrası
  `/hesap`'a gidilir; o sayfa Adım 5'e kadar 404'tür.
- **Bitti:** tarayıcıda kayıt → doğrulama → giriş akışı iki dilde çalışıyor;
  `npm run a11y` yeşil; `route-parity` yeşil; JS kapalıyken form anlamlı bir
  mesaj gösteriyor.

**Adım 4 · Şifre sıfırlama sayfaları** ✅ — *yapıldı (11 Kasım 2026)*
- `/sifre-sifirla`, `/sifre-yenile`. Dört kimlik sayfası tek görünümde
  (`AuthPages.tsx`), formların hepsi `AuthForm`'un bir kipi.
- **Bitti:** kayıtlı ve kayıtsız adres için ekran ve yanıt süresi ayırt
  edilemiyor; belirteç ikinci kullanımda reddediliyor; sıfırlamadan sonra eski
  oturum çerezi geçersiz.

**Adım 5 · Hesap sayfası iskeleti, çıkış, menü bağlantısı** ✅ — *yapıldı (11 Kasım 2026)*
- `/hesap` (e-posta, şifre değiştir, çıkış), `requireUser()`, `http.ts` +
  testi, `SiteShell`'e sabit "Hesap" bağlantısı.
- Uygulamada tasarımdan ayrılan yerler: `http.ts` ilk tüketicisiyle (kendi
  API uçlarımız) Adım 8'e kaldı. "Hesap" masaüstünde metin değil **simge**
  (dil ve tema düğmelerinin yanında), telefonda menü listesinin son öğesi:
  onuncu metin bağlantısı Türkçe menüyü 1024 px'te ikinci satıra düşürüyordu.
  Simgeye yer açmak için özellik açıkken masaüstü bağlantı araları 16'dan
  12 px'e indi (ölçüldü: Türkçede 5 px boşluk, eskisiyle aynı). Bağlantıda
  ön yükleme kapalı (`prefetch={false}`): sayfa dinamik.
- **Bitti:** oturumsuz `/hesap` → `/giris`'e yönleniyor; `next build`
  çıktısında ana sayfa, `/takvim` ve `/karar/[id]` hâlâ statik/ISR (dinamiğe
  düşen tek yeni sayfa `/hesap`); 390 px'te menü taşmıyor.

**Adım 6 · Resend sürücüsü** ✅ (kod) + 👤 (gelen kutusu denemesi) — *kod yapıldı (11 Kasım 2026); gerçek anahtarla gönderim denenmedi*
- `resend.ts` (`fetch`, idempotency başlığı, hata sınıflaması), sürücü seçimi.
- **Bitti:** sahte `fetch` ile birim testi (başarı, 429, 5xx, 4xx); gerçek
  anahtarla kendi adresinize doğrulama e-postası ulaşıyor ve spam'de değil.

**Adım 7 · Google ile giriş (opsiyonel)** ✅ + 👤 (Google Cloud'da istemci açmak)
- **Bitti:** Google ile yeni hesap açılıyor; aynı e-postalı şifreli hesapla
  bağlanıyor; `GOOGLE_CLIENT_ID` yokken düğme görünmüyor; CSP rapor modunda
  konsolda ihlal yok (§6.5).

### Faz 3 — Banka takibi

**Adım 8 · Takip ve ayarlar** ✅ — *yapıldı (11 Kasım 2026)*
- Uygulamada tasarımdan ayrılan yerler: iki uç (`PUT …/follows`,
  `PATCH …/settings`) ve iki form yerine **tek** uç ve tek form —
  `PUT /api/account/preferences` tercihlerin tamamını (bankalar, iki anahtar,
  e-posta dili) alır; mantık `src/lib/account/preferences.ts`. `GET
  /api/account` yazılmadı: sayfa tercihi sunucuda doğrudan okur, uçun
  tüketicisi yoktu (veri indirme Adım 13'te). `006` göçü üç tabloyu birden
  kurar (`email_deliveries` Adım 10'da kullanılacak).
- Bu adımda bulunan hata: `MAIL_DRIVER` tanımsız derlemede (CI) `/hesap` ön
  üretimi derlemeyi kırıyordu; `getUser()` artık önce `headers()` çağırır.
- `006_follows_notifications.sql`; `follows.ts`, `settings.ts`; `GET
  /api/account`, `PUT …/follows`, `PATCH …/settings`; `FollowsForm`,
  `SettingsForm`; `tests/db/follows.test.ts`.
- **Bitti:** `/hesap`'ta altı banka seçilip kaydediliyor, sayfa yenilenince
  duruyor; geçersiz banka kodu 400; oturumsuz istek 401; başka kullanıcının
  verisine erişilemediği testle kanıtlı.

### Faz 4 — Bildirim

**Adım 9 · "Zamanı geldi" mantığı ve karar şablonları** ✅ — *yapıldı (12 Kasım 2026)*
- `src/lib/notify/due.ts` (`dueNotifications`), `src/lib/notify/emails.ts`
  (`reminderEmail`, `resultEmail`), `tests/notify-due.test.ts`. Ortak iskelete
  (`renderEmail`) küçük bağlantılar için `links` alanı eklendi.
- Tasarımdan ayrılan yerler: çıkış adresi şablona parametre gelir (belirteç
  Adım 11'de); hatırlatmada "şu anki faiz" satırı yok (Telegram'da var —
  ikinci bir veri dosyası gerektirirdi, karar sayfası zaten gösteriyor);
  Fed'de önceki oran da aralık olarak yazılır ("%3,50–3,75").
- Gerçek `meetings.json` ile dört ayrı "şimdi" denendi: hatırlatmalar
  Telegram'ın `--dry-run` çıktısıyla birebir aynı; sonuçta tek fark beklenen
  tazelik sınırı (e-posta 24 saat, kanal 4 gün).
- `due.ts`, hatırlatma ve sonuç şablonları (iki dil), `notify-due.test.ts`.
  Veritabanı ve gönderim yok.
- **Bitti:** §11.2'deki `notify-due` vakaları yeşil; şablon testleri yeşil;
  gerçek `meetings.json` ile `--now=` verilen küçük bir deneme çıktısı
  Telegram'ın `--dry-run` çıktısıyla aynı toplantıları listeliyor.

**Adım 10 · Outbox ve gönderim betiği** ⚠️ — *yapıldı (12 Kasım 2026)*
- `src/lib/notify/outbox.ts`, `scripts/send-notifications.ts`
  (`npm run notify:send`), `tests/db/outbox.test.ts`; bölmeye gerek kalmadı.
- Tasarımdan ayrılan yerler: `expire` yalnızca zamanı geçeni değil, kuyrukta
  beklerken takibi bırakan, anahtarı kapatan ya da engellenen kullanıcının
  satırını da eler (çıkış bağlantısına basan kişiye bekleyen e-posta gitmesin);
  kural `enqueue` ile aynı SQL parçası. Günlük tavan takvim günü değil **son
  24 saat** sayılır. `--dry-run` aynı sorguları geri alınan bir transaction'da
  koşar: sayılar gerçek, satır yazılmaz. Sürücünün `MailError` olmayan hatası
  kalıcı sayılır ve `last_error`'a yalnızca hata adı girer (ileti adres
  taşıyabilir). Çıkış bağlantısı Adım 11'e kadar `/hesap`'a gider.
- Yerelde denendi (`--now=2026-12-09T05:00:00Z`, iki kullanıcı): deneme koşusu
  "kuyruğa 3" yazıp satır bırakmadı; gerçek koşu 3 gönderdi (biri İngilizce);
  ikinci koşu "gönderilecek yok".
- `outbox.ts` (`enqueue`, `expire`, `drain`), `send-notifications.ts`
  (`--kind`, `--dry-run`, `--now=`), `tests/db/outbox.test.ts`.
- Sınırda: uzarsa `enqueue + expire` (10a) ve `drain + betik` (10b) diye bölün.
- **Bitti:** §11.2'deki outbox vakaları yeşil (günlük sızıntı testi dahil);
  yerelde `--dry-run --now=…` doğru sayıları yazıyor; betik iki kez üst üste
  çalışınca ikinci koşu "gönderilecek yok" diyor.

**Adım 11 · Abonelikten çıkma ve webhook** ✅ — *yapıldı (12 Kasım 2026)* + 👤 (Resend panelinde webhook açmak)
- `src/lib/notify/unsubscribe.ts`, `src/lib/mail/webhook.ts`, iki uç,
  `/abonelik` (iki dil, `UnsubscribePage` + `UnsubscribeForm`);
  `disableNotifications` ve `blockEmails` `account/preferences.ts`'te.
  `MailMessage`'a `headers` alanı; `drain` belirteci kendisi imzalar
  (`unsubscribeSecret`), betik `UNSUBSCRIBE_SECRET` olmadan göndermez.
- Belgeden doğrulananlar (§13): Resend webhook'u Svix ile imzalar
  (`svix-id`, `svix-timestamp`, `svix-signature`; anahtar `whsec_` + base64;
  imzalanan `<id>.<zaman>.<ham gövde>`) — Svix'in yayımladığı test vektörü
  testte. Olay adları `email.bounced` / `email.complained`, alıcı `data.to`
  dizisinde. Başarısız teslim 8 kez, ~27 saate yayılarak yeniden denenir.
- Tasarımdan ayrılan yerler: Svix kitaplığı yerine elle doğrulama (tek HMAC);
  zaman damgası ±5 dakika dışındaysa reddedilir (yeniden oynatma); geçici
  geri dönüş (`bounce.type = "Temporary"`) engellemez; kullanıcı `data.to`
  adresinden bulunur (`provider_id` hâlâ yazılmıyor — gerek olmadı); ilk
  engel korunur. Belirtecin tek geçerli yazımı kabul edilir (base64 çözümü
  sondaki fazlalığı yok sayıyordu). `/abonelik` de diğer hesap sayfaları gibi
  yalnızca `noindex`.
- Yerelde denendi (`next start` + curl + Playwright 390 px): sayfayı ve ucu
  GET ile açmak hiçbir şeyi değiştirmedi (uç 405); tek tık POST iki anahtarı
  kapattı; bozuk ve bir saat eski imzalı webhook 401; geçerli `bounced`
  `email_blocked`'ı doldurdu; `npm run a11y` `/abonelik` dahil temiz.
- `unsubscribe.ts` + testi, `/abonelik` sayfası, `POST /api/unsubscribe`,
  `List-Unsubscribe` başlıkları, `POST /api/webhooks/resend` (imza doğrulama).
- **Bitti:** e-postadaki bağlantı oturumsuz çalışıyor ve iki anahtarı
  kapatıyor; GET hiçbir şeyi değiştirmiyor; bozuk imzalı webhook 401; sahte
  `bounced` olayı `email_blocked`'ı dolduruyor ve o kullanıcıya satır oluşmuyor.

**Adım 12 · Cron'a bağlama** ✅ (yaml) + 👤 (secret'lar, `notifier` rolü) — *kod yapıldı (12 Kasım 2026)*
- `fetch-meetings.yml` (hatırlatma + bakım) ve `news.yml` (sonuç) adımları,
  veri commit'inden sonra; `scripts/accounts-cleanup.ts` +
  `src/lib/account/cleanup.ts`; `db/roles/notifier.sql`;
  `tests/db/cleanup.test.ts`, `tests/db/notifier-role.test.ts`.
- Tasarımdan ayrılan yerler: `--dry-run` yaml'a sabit yazılmadı — repo
  değişkeni `NOTIFY_SEND` "true" olana kadar adım deneme koşusudur (Adım 15'te
  commit atmadan açılır, sorun çıkarsa aynı yerden kapanır). Rol dosyası göç
  değil (rol veritabanı düzeyinde, şifresi depoya girmez); test iki betiğin
  sorgularını o rolle koşar ve şifre karması, oturum belirteci, doğrulama
  değerinin okunamadığını denetler — betiklerin sorgusu değişip yetki eksik
  kalırsa CI'da yakalanır.
- Haber işi `--kind=result` ile koşar, bilerek: `--kind`'sız koşsaydı
  hatırlatmalar TRT gece yarısından sonraki ilk haber koşusunda (00:07)
  giderdi. Bedeli: günlük işte geçici hatayla bekleyen hatırlatma ancak
  ertesi sabah yeniden denenir (karar açıklanmadıysa "bugün" diye gider).
- Yerelde denendi: secret'sız iki betik "atlandı" + çıkış 0; `notifier`
  rolüyle deneme koşusu ve bakım çalıştı; ulaşılamayan veritabanında
  "✗ bildirim: ECONNREFUSED" + çıkış 1.
- 👤 kalanlar: GitHub secret'ları `ACCOUNTS_DATABASE_URL` (notifier rolünün
  havuzlu adresi), `RESEND_API_KEY`, `UNSUBSCRIBE_SECRET`; repo değişkenleri
  `MAIL_FROM`, sonra `NOTIFY_SEND=true`; Neon'da rol + `db/roles/notifier.sql`.
- `fetch-meetings.yml` ve `news.yml`'e adımlar; `accounts-cleanup.ts`;
  §6.6'daki dar yetkili rol.
- **Bitti:** secret'lar yokken adım "atlandı" yazıp yeşil bitiyor; varken
  `--dry-run` ile bir hafta koşup doğru sayıları özetliyor; günlüklerde `@`
  yok; adım kırılınca veri commit'i yine atılmış oluyor.

### Faz 5 — KVKK ve yayına alma

**Adım 13 · Veri indirme ve hesap silme** ✅
- `export.ts`, `delete.ts`, uç noktaları, `DangerZone`, silme onayı e-postası,
  `account-delete.test.ts`.
- **Bitti:** indirilen JSON §7.1'deki bütün kategorileri içeriyor; silme
  sonrası altı tabloda kullanıcıya ait satır yok (test); silinen hesabın
  çerezi 401 alıyor.

**Adım 14 · Gizlilik sayfası, kayıt beyanı, belgeler** ✅ (metin sizin onayınızla 👤)
- `PrivacyPage` (iki dil, §7.1 tablosu, §7.5 aktarımlar, çerez, haklar);
  kayıt formunda beyan + `privacy_version` kaydı; kullanım koşulları bölümü;
  `ARCHITECTURE.md` (§1, §2, §4'e yeni kurallar, §8.5, §9), `README.md`.
- **Bitti:** `/gizlilik`'te "hesap, form, çerez yok" cümlesi kalmadı; her yeni
  kullanıcıda sürüm ve tarih dolu; iki dil taraması (yanlış dilde metin) temiz.

**Adım 15 · Yayına alma** 👤
- Sıra: Vercel'e secret'lar → göçler → kendi hesabınızla tam akış →
  `--dry-run`'ı kaldır → bir sonraki gerçek kararı izle.
- **Bitti:** gerçek bir kararın hatırlatması ve sonucu kendi gelen kutunuza
  doğru saatte, bir kez ulaştı; `email_deliveries`'te karşılığı `sent`;
  mail-tester puanı ≥ 9/10.

**Yayın kapısı:** Adım 13 ve 14 bitmeden üretimde `ACCOUNTS_DATABASE_URL`
tanımlanmaz. Silemediğiniz hesabı açtırmayın.

### Faz 6 — Opsiyonel

**Adım 16 · API anahtarları** ⚠️ — §10. Üçe bölün: (a) tablo + hesap
sayfasında anahtar yönetimi, (b) proxy'de doğrulama, (c) Upstash sayaç ve
başlıklar. Faz 5 yayında ve gerçek kullanım görülmeden başlamayın.

### Tahmini süre

Akşam ve hafta sonu temposunda, tek kişi: Faz 1–2 iki hafta, Faz 3 iki üç
gün, Faz 4 bir buçuk hafta, Faz 5 bir hafta — toplam **beş altı hafta**.
"Şifresiz abonelik" alternatifinde Faz 2 iki üç güne iner.

---

## 13. Doğrulanmamış varsayımlar

ARCHITECTURE §10: "Dış kaynak hakkında bir varsayımı koda gömmeden önce
doğrulayın." Bu belge yazılırken hiçbir dış servise bağlanılmadı; aşağıdakiler
genel bilgiye dayanıyor ve Adım 0'da resmî sayfalarından doğrulanmalı.

| Varsayım | Yanlışsa ne değişir |
| --- | --- |
| Resend ücretsiz: ~100/gün, ~3.000/ay, 1 alan adı; idempotency başlığı ve AB bölgesi var | `DAILY_SEND_CAP`; kota çok düşükse Brevo ile başlanır |
| Brevo ücretsiz: ~300/gün | Yedek planın geçerliliği |
| Neon ücretsiz: ~0,5 GB, boşta kapanır, Frankfurt bölgesi ve havuzlu adres var | Sağlayıcı seçimi |
| Better Auth: `pg` havuzunu doğrudan kabul eder, CLI SQL üretir, veritabanı depolamalı istek sınırı var; uç nokta adları §4.1'deki gibi | Adım 2'nin kapsamı; tablodaki yol adları |
| Better Auth kayıtta mevcut e-postayı sızdırmayan yanıt verebilir | §6.2; gerekirse kayıt ucu sarmalanır |
| Vercel Hobby: ticari kullanım yasak, cron günde bir; bağışın kapsamı | §8 |
| Vercel Firewall ücretsiz katmanda oran kuralı sunar | §6.4 ve §10'daki "ikinci hat" |
| Gmail/Yahoo toplu gönderim kuralları (SPF+DKIM+DMARC, tek tık çıkış) | §5.4 başlıkları |
| KVKK: VERBİS muafiyet eşikleri, yurt dışı aktarımda standart sözleşme usulü | §7.5, §7.6 — danışmana sorulacak |
| `news.yml`'de `statements:fetch` karar oranını dakikalar içinde yazıyor (koddan okundu, canlı izlenmedi) | Sonuç e-postasının gecikmesi; ilk gerçek kararda ölçün |

---

## 14. Bilerek kapsam dışı bırakılanlar

- Banka başına ayrı bildirim tercihi, "bir hafta önce" hatırlatması, haftalık
  özet e-postası, haber/konuşma bildirimi — önce temel akış çalışsın.
- İki aşamalı doğrulama, passkey, "beni hatırla" seçeneği.
- Yönetim paneli (kullanıcı listesi): gerekirse `psql`.
- Push bildirimi, SMS.
- Telegram'ın karar sonucunu `news.yml`'e taşımak (B-4) ve `post-telegram.ts`'i
  `due.ts`'e bağlamak — ayrı ve küçük bir iyileştirme, bu işle karıştırılmamalı.
- `user.plan`, ödeme, faturalama (§8).
