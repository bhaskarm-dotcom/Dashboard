import { PageHeader } from "@/components/layout/page-header";
import { NewConversionForm } from "@/components/new-conversion-form";

export const metadata = { title: "New conversion · Design to Elementor" };

export default function Page() {
  return (
    <>
      <PageHeader title="New conversion" description="Create a project and attach your design. Running the agents is enabled in Phase 3." />
      <NewConversionForm />
    </>
  );
}
