import { AuthPage, authMetadata } from "@/views/account/AuthPages";

export const metadata = authMetadata("reset", "en");

export default function Page() {
  return <AuthPage page="reset" lang="en" />;
}
