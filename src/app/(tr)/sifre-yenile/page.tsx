import { AuthPage, authMetadata } from "@/views/account/AuthPages";

export const metadata = authMetadata("reset", "tr");

export default function Page() {
  return <AuthPage page="reset" lang="tr" />;
}
