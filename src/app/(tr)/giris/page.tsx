import { AuthPage, authMetadata } from "@/views/account/AuthPages";

export const metadata = authMetadata("signin", "tr");

export default function Page() {
  return <AuthPage page="signin" lang="tr" />;
}
