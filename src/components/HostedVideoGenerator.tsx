import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

// Keep this surface inert until the hosted route passes ownership and cost review.
export default function HostedVideoGenerator() {
  return (
    <Card className="border-primary/30 bg-card/60">
      <CardHeader><CardTitle>Hosted video generation paused</CardTitle></CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        Local video editing and export remain available. Hosted creation, provider status and provider downloads are unavailable until security and cost controls are verified.
      </CardContent>
    </Card>
  );
}
