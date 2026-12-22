import { AccountPage, accountMetadata } from "@/views/account/AccountPage";

export const metadata = accountMetadata("tr");

export default function Page() {
  return <AccountPage lang="tr" />;
}
