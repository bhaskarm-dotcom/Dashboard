import { ComingSoon } from "@/components/layout/coming-soon";
export const metadata = { title: "WordPress Connections · Design to Elementor" };
export default function Page() {
  return <ComingSoon title="WordPress Connections" phase={5} description="Connect sites through the Design to Elementor Bridge plugin."
    items={["Encrypted connection details and a connection test", "Detected WordPress, PHP, Elementor and Elementor Pro versions", "Dry run, backup and rollback before any write"]} />;
}
