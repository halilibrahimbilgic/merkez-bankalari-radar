import { MethodologyPage, methodologyMetadata } from "@/views/MethodologyPage";

export const revalidate = 3600;
export const metadata = methodologyMetadata("tr");

export default function Page() {
  return <MethodologyPage lang="tr" />;
}
