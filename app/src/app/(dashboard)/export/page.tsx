import { ComingSoon } from "@/components/layout/coming-soon";
export const metadata = { title: "Elementor Export · Design to Elementor" };
export default function Page() {
  return <ComingSoon title="Elementor Export" phase={7} description="Download or publish the finished site."
    items={["Page, template, header/footer and kit exports", "Export manifest, plugin list and asset manifest", "Validated ZIP package with import instructions"]} />;
}
