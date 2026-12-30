import { execSync } from "node:child_process";
import path from "node:path";
import { beforeEach, expect } from "vitest";

const root = path.join(__dirname, "..");
const testFile = path.basename(expect.getState().testPath ?? "suite", ".ts");
const dbUrl = `file:${path.join(root, `${testFile}.db`)}`;
process.env.DATABASE_URL = dbUrl;

execSync("npx prisma generate --schema prisma/schema.test.prisma", {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});

execSync(
  "npx prisma db push --schema prisma/schema.test.prisma --skip-generate --accept-data-loss",
  {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  },
);

const { prisma } = await import("../src/lib/db");

beforeEach(async () => {
  await prisma.alertDelivery.deleteMany();
  await prisma.alert.deleteMany();
  await prisma.watchRule.deleteMany();
  await prisma.clip.deleteMany();
  await prisma.event.deleteMany();
  await prisma.camera.deleteMany();
  await prisma.siteDevice.deleteMany();
  await prisma.site.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organization.deleteMany();
});
