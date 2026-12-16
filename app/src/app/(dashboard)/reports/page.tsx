import { ComingSoon } from "@/components/layout/coming-soon";
export const metadata = { title: "Reports · Design to Elementor" };
export default function Page() {
  return <ComingSoon title="Reports" phase={7} description="Project, QA and final summary reports."
    items={["Downloadable final summary per project", "QA report with issue history", "AI usage and cost by model"]} />;
}
