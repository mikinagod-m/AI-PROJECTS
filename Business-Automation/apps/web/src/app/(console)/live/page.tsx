import { AddCameraForm } from "../add-camera-form";
import { CreateSiteForm } from "../create-site-form";
import { cameraPublicStatus } from "@/lib/cameras";
import { getSession } from "@/lib/session";
import { getOrgSite } from "@/lib/sites";
import { isSiteOnline } from "@/lib/site-status";
import { getLatestSnapshot } from "@/lib/snapshots";

export const dynamic = "force-dynamic";

export default async function LivePage() {
  const session = await getSession();
  if (!session) {
    return null;
  }
  const site = await getOrgSite(session.orgId);
  if (!site) {
    return (
      <main>
        <h1>Live</h1>
        <CreateSiteForm />
      </main>
    );
  }
  const siteOnline = isSiteOnline(site.devices[0]?.lastHeartbeatAt ?? null);
  const tiles = await Promise.all(
    site.cameras.map(async (camera) => {
      const status = cameraPublicStatus(camera, siteOnline);
      const snapshot = await getLatestSnapshot(camera.id);
      return { camera, status, hasSnapshot: snapshot !== null };
    }),
  );
  return (
    <main>
      <meta httpEquiv="refresh" content="5" />
      <h1>Live</h1>
      <AddCameraForm siteId={site.id} />
      <ul>
        {tiles.map(({ camera, status, hasSnapshot }) => {
          const showSnapshot = siteOnline && (status === "online" || hasSnapshot);
          return (
            <li key={camera.id}>
              <span>{camera.displayName}</span> <span>{status}</span>
              {showSnapshot ? (
                <img
                  src={`/api/live/${camera.id}`}
                  alt={camera.displayName}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
