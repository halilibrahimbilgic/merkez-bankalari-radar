import { AuthPage, authMetadata } from "@/views/account/AuthPages";

export const metadata = authMetadata("signin", "en");

export default function Page() {
  return <AuthPage mode="signin" lang="en" />;
}
