import { AccountPage, accountMetadata } from "@/views/account/AccountPage";

export const metadata = accountMetadata("en");

export default function Page() {
  return <AccountPage lang="en" />;
}
