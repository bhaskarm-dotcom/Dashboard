import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/layout/page-header";
import { ProfileForm } from "@/components/profile-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Settings · Design to Elementor" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("display_name,email,role").maybeSingle();
  return (
    <>
      <PageHeader title="Settings" description="Your account. OpenRouter and model settings arrive in Phase 2." />
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle className="text-base">Profile</CardTitle>
          <CardDescription>{profile?.email} · role: {profile?.role}</CardDescription>
        </CardHeader>
        <CardContent><ProfileForm displayName={profile?.display_name ?? ""} /></CardContent>
      </Card>
    </>
  );
}
