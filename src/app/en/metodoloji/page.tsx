import { MethodologyPage, methodologyMetadata } from "@/views/MethodologyPage";

export const revalidate = 3600;
export const metadata = methodologyMetadata("en");

export default function Page() {
  return <MethodologyPage lang="en" />;
}
