import { L, type Lang } from "../i18n";
import { renderEmail } from "./layout";

/**
 * Hesap e-postaları. Metinler sitedeki gibi kullanıldığı yerde çift yazılır
 * (L(lang)) — bir dil sessizce boş kalamaz.
 */

/** Kayıttan sonra: adresin sahibi olduğunu kanıtlayan bağlantı. */
export function verifyEmail(lang: Lang, url: string) {
  const t = L(lang);
  return renderEmail({
    lang,
    subject: t("Faiz Radar: e-posta adresinizi doğrulayın", "Faiz Radar: verify your email address"),
    paragraphs: [
      t(
        "Faiz Radar hesabınızı açmak için e-posta adresinizi doğrulayın.",
        "Verify your email address to finish creating your Faiz Radar account.",
      ),
    ],
    action: { label: t("E-postamı doğrula", "Verify my email"), url },
    notes: [
      t("Bağlantı 1 saat geçerlidir.", "The link is valid for 1 hour."),
      t(
        "Bu hesabı siz açmadıysanız bu e-postayı yok sayabilirsiniz; doğrulanmayan hesap silinir.",
        "If you did not create this account, you can ignore this email; unverified accounts are deleted.",
      ),
    ],
  });
}

/** "Şifremi unuttum" isteği: yeni şifre belirleme bağlantısı. */
export function resetPassword(lang: Lang, url: string) {
  const t = L(lang);
  return renderEmail({
    lang,
    subject: t("Faiz Radar: şifre sıfırlama", "Faiz Radar: password reset"),
    paragraphs: [
      t(
        "Faiz Radar hesabınız için şifre sıfırlama isteği aldık.",
        "We received a request to reset the password of your Faiz Radar account.",
      ),
    ],
    action: { label: t("Yeni şifre belirle", "Set a new password"), url },
    notes: [
      t(
        "Bağlantı 1 saat geçerlidir ve yalnızca bir kez kullanılabilir.",
        "The link is valid for 1 hour and can be used only once.",
      ),
      t(
        "Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz; şifreniz değişmez.",
        "If you did not request this, you can ignore this email; your password will not change.",
      ),
    ],
  });
}

/**
 * E-postanın dili, bağlantının döneceği sayfadan okunur: kimlik uçları
 * bağlantıya `callbackURL` ekler ve formu gönderen sayfa oraya kendi dilindeki
 * yolu yazar ("/en/hesap"). Kullanıcı ayarları tablosu henüz yokken (ve hiç
 * giriş yapmamış kullanıcıda) dilin tek kaynağı budur.
 */
export function langFromLink(url: string): Lang {
  const callback = new URL(url).searchParams.get("callbackURL") ?? "";
  return callback === "/en" || callback.startsWith("/en/") ? "en" : "tr";
}
