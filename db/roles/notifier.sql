-- Cron'un (GitHub Actions) hesap veritabanına bağlandığı dar yetkili rol.
--
-- GitHub'daki ACCOUNTS_DATABASE_URL secret'ı uygulamanın kullanıcısı OLMAMALI:
-- bu rol şifre karmalarını ve oturum belirteçlerini okuyamaz; secret sızsa
-- bile hesaplar ele geçirilemez. Vercel'deki adres uygulama rolüyle kalır.
--
-- Göç değildir (rol veritabanı düzeyindedir, şifresi depoya girmez). Kurulum:
--   1. Neon panelinde `notifier` adlı rol açın (şifreyi panel üretir).
--   2. Bu dosyayı tabloların sahibi rolle çalıştırın:
--        psql "$ACCOUNTS_DATABASE_URL_DIRECT" -f db/roles/notifier.sql
--   3. GitHub secret'ı ACCOUNTS_DATABASE_URL = notifier rolünün HAVUZLU adresi.
--
-- İki betiğin (notify:send, accounts:cleanup) sorguları değişirse bu dosya da
-- değişmeli; tests/db/notifier-role.test.ts ikisini bu rolle koşar ve eksik
-- yetkiyi yakalar. Dosya yeniden çalıştırılabilir.

-- notify:send — kime gidecek: yalnızca gereken sütunlar.
grant select ("id", "email", "emailVerified", "createdAt") on "user" to notifier;
grant select on bank_follows, user_settings to notifier;
grant select, insert, update on email_deliveries to notifier;

-- accounts:cleanup — saklama süresi dolan satırlar. Silmek için koşuldaki
-- sütunu okumak yeter; oturum belirteci ve doğrulama değeri okunamaz.
-- (Hesap silinince zincirli silme tablo sahibinin yetkisiyle çalışır.)
grant delete on "user", "session", "verification", "rateLimit", email_deliveries to notifier;
grant select ("expiresAt") on "session", "verification" to notifier;
grant select ("lastRequest") on "rateLimit" to notifier;
