import { AuthPage, authMetadata } from "@/views/account/AuthPages";

export const metadata = authMetadata("reset-request", "tr");

export default function Page() {
  return <AuthPage page="reset-request" lang="tr" />;
}
