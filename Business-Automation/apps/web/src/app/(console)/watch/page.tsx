import { CreateSiteForm } from "../create-site-form";
import { getSession } from "@/lib/session";
import { getOrgSite } from "@/lib/sites";
import { listAlerts } from "@/lib/watch";
import { WatchForm } from "./watch-form";

export default async function WatchPage() {
  const session = await getSession();
  if (!session) {
    return null;
  }
  const site = await getOrgSite(session.orgId);
  const alerts = await listAlerts(session.orgId);
  return (
    <main>
      <h1>Watch</h1>
      {site ? (
        <WatchForm siteId={site.id} timezone={site.timezone} />
      ) : (
        <CreateSiteForm />
      )}
      <h2>Inbox</h2>
      <ul>
        {alerts.map((alert) => (
          <li key={alert.id}>{alert.body}</li>
        ))}
      </ul>
    </main>
  );
}
