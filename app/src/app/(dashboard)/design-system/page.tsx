import { ComingSoon } from "@/components/layout/coming-soon";
export const metadata = { title: "Design System · Design to Elementor" };
export default function Page() {
  return <ComingSoon title="Design System" phase={4} description="Extracted tokens for approval."
    items={["Global colours, typography, spacing and layout tokens", "Approval screen for Gate 1", "Uncertain measurements flagged for review"]} />;
}
