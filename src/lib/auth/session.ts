import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { accountsEnabled } from "../db";
import { localePath, type Lang } from "../i18n";
import { getAuth } from "./auth";

/** Oturumdaki kullanıcının sayfalara verilen hâli — yalnızca gereken alanlar. */
export interface SessionUser {
  id: string;
  email: string;
}

/**
 * İstekteki oturum çerezinden kullanıcıyı okur; oturum yoksa null.
 * Çerez okuduğu için çağıran sayfa dinamik render edilir — yalnızca hesap
 * sayfalarında çağrılmalı, ortak düzende (layout) asla: site ISR'dan çıkardı.
 */
export async function getUser(): Promise<SessionUser | null> {
  // headers() önce: derleme sırasındaki ön üretim burada durur ve sayfa
  // dinamik işaretlenir. Kimlik örneği ondan sonra kurulur — e-posta sürücüsü
  // gibi çalışma zamanı ayarları derlemede aranmaz (MAIL_DRIVER tanımsız bir
  // derleme, ör. CI, /hesap yüzünden kırılıyordu).
  const requestHeaders = await headers();
  const auth = getAuth();
  if (!auth) return null;
  const session = await auth.api.getSession({ headers: requestHeaders });
  return session ? { id: session.user.id, email: session.user.email } : null;
}

/**
 * Oturum şart olan sayfalar için: hesap özelliği kapalıysa 404, oturum yoksa
 * giriş sayfasına yönlendirir. Yetki denetimi proxy'de değil burada yapılır
 * (proxy bilinçli olarak dardır; bkz. src/proxy.ts).
 */
export async function requireUser(lang: Lang): Promise<SessionUser> {
  if (!accountsEnabled()) notFound();
  const user = await getUser();
  if (!user) redirect(localePath(lang, "/giris"));
  return user;
}
