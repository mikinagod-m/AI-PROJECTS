import { CreateSiteForm } from "../create-site-form";
import { getSession } from "@/lib/session";
import { getOrgSite } from "@/lib/sites";
import { AskForm } from "./ask-form";

export default async function AskPage() {
  const session = await getSession();
  if (!session) {
    return null;
  }
  const site = await getOrgSite(session.orgId);
  return (
    <main>
      <h1>Ask</h1>
      {site ? <AskForm siteId={site.id} /> : <CreateSiteForm />}
    </main>
  );
}
