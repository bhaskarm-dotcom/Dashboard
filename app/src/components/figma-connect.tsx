"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function FigmaConnect() {
  const [st, setSt] = useState<{ available: boolean; connected: boolean } | null>(null);
  const router = useRouter();
  const params = useSearchParams();
  const result = params.get("figma");
  const why = params.get("why");
  const shown = useRef(false);
  useEffect(() => { api<{ available: boolean; connected: boolean }>("/api/settings/figma").then(setSt).catch(() => toast.error("Could not load Figma status")); }, [result]);
  useEffect(() => {
    if (!result || shown.current) return;
    shown.current = true;
    if (result === "connected") toast.success("Figma connected");
    if (result === "failed") toast.error(`Figma connection failed${why ? ` (${why})` : ""}. Try again.`);
    if (result) router.replace("/settings");
  }, [result, why, router]);

  async function disconnect() {
    try { await api("/api/settings/figma", { method: "DELETE" }); setSt((s) => s && { ...s, connected: false }); toast.success("Figma disconnected"); }
    catch (e) { toast.error((e as Error).message); }
  }

  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle className="text-base">Figma</CardTitle>
        <CardDescription>Lets the app read the designs you add by link. Read-only; you can disconnect any time.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!st ? null : st.connected ? (
          <div className="flex items-center gap-3"><p className="text-sm">Connected</p><Button variant="outline" onClick={disconnect}>Disconnect</Button></div>
        ) : st.available ? (
          <Button nativeButton={false} render={<a href="/api/figma/connect" />}>Connect Figma</Button>
        ) : (
          <p className="text-sm text-muted-foreground">Not set up on this server yet: an admin must add the Figma app credentials.</p>
        )}
      </CardContent>
    </Card>
  );
}
