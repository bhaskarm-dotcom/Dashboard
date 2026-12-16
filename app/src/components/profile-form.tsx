"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ProfileForm({ displayName }: { displayName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("display_name")).trim().slice(0, 80);
    setBusy(true);
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    const { error } = await supabase.from("profiles").update({ display_name: name || null }).eq("id", data.user!.id);
    setBusy(false);
    if (error) return toast.error("Could not save");
    toast.success("Saved");
    router.refresh();
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="display_name">Display name</Label>
        <Input id="display_name" name="display_name" defaultValue={displayName} maxLength={80} />
      </div>
      <Button type="submit" disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />} Save</Button>
    </form>
  );
}
