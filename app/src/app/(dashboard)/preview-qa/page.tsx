import { ComingSoon } from "@/components/layout/coming-soon";
export const metadata = { title: "Preview & QA · Design to Elementor" };
export default function Page() {
  return <ComingSoon title="Preview & QA" phase={6} description="Responsive previews and visual comparison."
    items={["Playwright screenshots at 1440, 1280, 1024, 768 and 375 px", "Side-by-side and difference overlays against the design", "QA issues with severity, status and suggested fix"]} />;
}
