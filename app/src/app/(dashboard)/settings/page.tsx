import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/layout/page-header";
import { Suspense } from "react";
import { FigmaConnect } from "@/components/figma-connect";
import { AiSettings } from "@/components/ai-settings";
import { ProfileForm } from "@/components/profile-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Settings · Design to Elementor" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("display_name,email,role").maybeSingle();
  return (
    <>
      <PageHeader title="Settings" description="Your account, Figma connection, OpenRouter key and model settings." />
      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle className="text-base">Profile</CardTitle>
          <CardDescription>{profile?.email} · role: {profile?.role}</CardDescription>
        </CardHeader>
        <CardContent><ProfileForm displayName={profile?.display_name ?? ""} /></CardContent>
      </Card>
      <div className="mt-6"><Suspense><FigmaConnect /></Suspense></div>
      <div className="mt-6"><AiSettings /></div>
    </>
  );
}
