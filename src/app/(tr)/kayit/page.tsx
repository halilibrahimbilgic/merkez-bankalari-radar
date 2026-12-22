import { AuthPage, authMetadata } from "@/views/account/AuthPages";

export const metadata = authMetadata("signup", "tr");

export default function Page() {
  return <AuthPage page="signup" lang="tr" />;
}
