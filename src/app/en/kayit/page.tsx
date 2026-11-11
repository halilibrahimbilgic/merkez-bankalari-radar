import { AuthPage, authMetadata } from "@/views/account/AuthPages";

export const metadata = authMetadata("signup", "en");

export default function Page() {
  return <AuthPage mode="signup" lang="en" />;
}
