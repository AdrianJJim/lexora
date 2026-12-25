import type { Metadata } from "next";
import { ConflictsPageView } from "@/components/legal/ConflictsPageView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Conflicto de intereses",
};

export default function ConflictosPage() {
  return <ConflictsPageView />;
}
