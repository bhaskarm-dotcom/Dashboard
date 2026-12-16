import { ComingSoon } from "@/components/layout/coming-soon";
export const metadata = { title: "AI Agents · Design to Elementor" };
export default function Page() {
  return <ComingSoon title="AI Agents" phase={3} description="Run and monitor the nine skill agents."
    items={["Agent list with assigned OpenRouter model (model choice is Phase 2)", "Live status, duration, tokens and cost from real run events", "Pause, resume, cancel and retry from checkpoints", "Approval gates (Gate 1 and Gate 2)"]} />;
}
