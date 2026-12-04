import type { Metadata } from "next";
import { TextPage } from "@/components/layout/text-page";
import { StaffView } from "./staff-view";

export const metadata: Metadata = {
  title: "Staff",
  robots: { index: false, follow: false },
};

export default function Staff() {
  return (
    <TextPage eyebrow="Team only" title="Orders and consultations" plain>
      <StaffView />
    </TextPage>
  );
}
