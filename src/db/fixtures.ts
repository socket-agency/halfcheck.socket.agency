import { notInArray, sql } from "drizzle-orm";
import { apiKeyPrefix, hashApiKey } from "@/lib/api-keys";
import { hashPassword } from "@/lib/password";
import type { Db } from "@/db";
import {
  agencies,
  agencyMembers,
  apiKeys,
  chatMessages,
  conversations,
  projectMembers,
  projects,
  tasks,
  users,
} from "./schema";

/** Accounts the seed creates; the E2E suite logs in with these. */
export const FIXTURE_USERS = {
  owner: { name: "Mykola", email: "admin@socket.agency", password: "admin123" },
  member: { name: "Jane", email: "jane@socket.agency", password: "member123" },
  alice: { name: "Client Alice", email: "alice@example.com", password: "client123" },
  bob: { name: "Client Bob", email: "bob@example.com", password: "client123" },
} as const;

/** Raw MCP key for the owner on Acme; only its hash is stored. */
export const FIXTURE_API_KEY =
  "sk_live_fixture-acme-owner-key-000000000000000000";

export const FIXTURE_CONVERSATION_ID = "conv-fixture-acme-owner";

export interface SeededFixtures {
  agencies: { acme: { id: string }; pixel: { id: string } };
  users: { owner: { id: string }; member: { id: string }; alice: { id: string }; bob: { id: string } };
  projects: {
    websiteRedesign: { id: string };
    mobileApp: { id: string };
    brandIdentity: { id: string };
  };
  apiKeyId: string;
  conversationId: string;
}

// Argon2 hashing is deliberately slow; seeding several times in one process
// (tests) should pay for each distinct password once.
const passwordHashes = new Map<string, Promise<string>>();

function memoizedHash(password: string): Promise<string> {
  let pending = passwordHashes.get(password);
  if (!pending) {
    pending = hashPassword(password);
    passwordHashes.set(password, pending);
  }
  return pending;
}

/**
 * Guards the wipe that precedes seeding. A database that holds accounts other
 * than the seeded fixtures is somebody's real data, so wiping it needs the
 * caller to name its host explicitly.
 */
export async function assertSafeToWipe(
  db: Db,
  target: { databaseHost: string; confirmedHost?: string },
): Promise<void> {
  const fixtureEmails = Object.values(FIXTURE_USERS).map((user) => user.email);
  const [row] = await db
    .select({ others: sql<number>`count(*)::int` })
    .from(users)
    .where(notInArray(users.email, fixtureEmails));
  if (row.others === 0 || target.confirmedHost === target.databaseHost) return;
  throw new Error(
    `Refusing to wipe ${target.databaseHost}: it holds ${row.others} account${row.others === 1 ? "" : "s"} that the seed did not create.\n` +
      `If this really is a throwaway database, run the seed again with --wipe=${target.databaseHost}`,
  );
}

/** Empties every table in the public schema; keeps structure and migrations. */
export async function truncateAllTables(db: Db): Promise<void> {
  const result = (await db.execute(sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `)) as { rows: { table_name: string }[] };
  const names = result.rows.map((r) => `"${r.table_name}"`);
  if (names.length === 0) return;
  await db.execute(sql.raw(`TRUNCATE ${names.join(", ")} RESTART IDENTITY CASCADE`));
}

/**
 * Seeds two agencies with members, projects and tasks into an empty database.
 * Shared by the `seed` script and the test suites; does no logging and never
 * touches `process`.
 */
export async function seedFixtures(db: Db): Promise<SeededFixtures> {
  const [acme] = await db
    .insert(agencies)
    .values({ name: "Acme Agency", slug: "acme" })
    .returning({ id: agencies.id });
  const [pixel] = await db
    .insert(agencies)
    .values({ name: "Pixel Studio", slug: "pixel-studio" })
    .returning({ id: agencies.id });

  const [owner, member, alice, bob] = await db
    .insert(users)
    .values([
      {
        ...FIXTURE_USERS.owner,
        password: await memoizedHash(FIXTURE_USERS.owner.password),
        lastActiveAgencyId: acme.id,
      },
      {
        ...FIXTURE_USERS.member,
        password: await memoizedHash(FIXTURE_USERS.member.password),
        lastActiveAgencyId: acme.id,
      },
      { ...FIXTURE_USERS.alice, password: await memoizedHash(FIXTURE_USERS.alice.password) },
      { ...FIXTURE_USERS.bob, password: await memoizedHash(FIXTURE_USERS.bob.password) },
    ])
    .returning({ id: users.id });

  await db.insert(agencyMembers).values([
    { agencyId: acme.id, userId: owner.id, role: "owner" },
    { agencyId: acme.id, userId: member.id, role: "member" },
    { agencyId: pixel.id, userId: owner.id, role: "owner" },
  ]);

  const [websiteRedesign, mobileApp, brandIdentity] = await db
    .insert(projects)
    .values([
      {
        agencyId: acme.id,
        name: "Website Redesign",
        slug: "website-redesign",
        description: "Complete overhaul of the client website",
      },
      {
        agencyId: acme.id,
        name: "Mobile App",
        slug: "mobile-app",
        description: "Native mobile app for iOS and Android",
      },
      {
        agencyId: pixel.id,
        name: "Brand Identity",
        slug: "brand-identity",
        description: "Full rebrand including logo, colors, typography",
      },
    ])
    .returning({ id: projects.id });

  await db.insert(projectMembers).values([
    { projectId: websiteRedesign.id, userId: owner.id, role: "manager" },
    { projectId: websiteRedesign.id, userId: member.id, role: "contributor" },
    { projectId: websiteRedesign.id, userId: alice.id, role: "client" },
    { projectId: mobileApp.id, userId: owner.id, role: "manager" },
    { projectId: mobileApp.id, userId: bob.id, role: "client" },
    { projectId: brandIdentity.id, userId: owner.id, role: "manager" },
    { projectId: brandIdentity.id, userId: alice.id, role: "client" },
  ]);

  await db.insert(tasks).values([
    // Website Redesign: backlog
    {
      projectId: websiteRedesign.id,
      title: "Add dark/light theme toggle",
      description:
        "Let users switch between dark and light mode. Persist preference in localStorage.",
      status: "backlog",
      priority: "low",
      team: "agency",
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: websiteRedesign.id,
      title: "Email notifications for task updates",
      description: "Send an email when a task assigned to the client changes status.",
      status: "backlog",
      priority: "medium",
      team: "agency",
      position: 2000,
      createdBy: owner.id,
    },
    {
      projectId: websiteRedesign.id,
      title: "Provide final copy for About page",
      description:
        "Draft the About page text: company story, team bios, and mission statement.",
      status: "backlog",
      priority: "medium",
      team: "client",
      position: 3000,
      createdBy: owner.id,
    },
    // Website Redesign: to do
    {
      projectId: websiteRedesign.id,
      title: "Design homepage hero section",
      description:
        "Create wireframes and mockups for the landing page hero. Include headline, subtext, and CTA button.",
      status: "todo",
      priority: "high",
      team: "agency",
      assignedTo: member.id,
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: websiteRedesign.id,
      title: "Decide on brand colors",
      description: "Review the color palette options and finalize brand colors for the project.",
      status: "todo",
      priority: "medium",
      team: "client",
      assignedTo: alice.id,
      position: 2000,
      createdBy: owner.id,
    },
    // Website Redesign: in progress
    {
      projectId: websiteRedesign.id,
      title: "Build REST API for tasks",
      description:
        "Implement CRUD endpoints for tasks with authentication and role-based access control.",
      status: "in_progress",
      priority: "urgent",
      team: "agency",
      assignedTo: owner.id,
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: websiteRedesign.id,
      title: "Implement drag-and-drop board",
      description:
        "Wire up @dnd-kit for task reordering and cross-column moves. Persist position changes to the database.",
      status: "in_progress",
      priority: "high",
      team: "agency",
      assignedTo: member.id,
      position: 2000,
      createdBy: owner.id,
    },
    // Website Redesign: in review
    {
      projectId: websiteRedesign.id,
      title: "Review login page design",
      description:
        "Check the login page mockup for branding consistency and approve or request changes.",
      status: "in_review",
      priority: "medium",
      team: "client",
      assignedTo: alice.id,
      reviewerId: owner.id,
      position: 1000,
      createdBy: owner.id,
    },
    // Website Redesign: done
    {
      projectId: websiteRedesign.id,
      title: "Deploy staging environment",
      description:
        "Set up Vercel project and deploy the staging build with environment variables.",
      status: "done",
      priority: "high",
      team: "agency",
      assignedTo: owner.id,
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: websiteRedesign.id,
      title: "Set up database and migrations",
      description:
        "Provision Neon Postgres, configure Drizzle ORM, and run initial schema migration.",
      status: "done",
      priority: "urgent",
      team: "agency",
      assignedTo: owner.id,
      position: 2000,
      createdBy: owner.id,
    },
    // Mobile App
    {
      projectId: mobileApp.id,
      title: "Set up React Native project",
      description: "Initialize the project with Expo and configure navigation.",
      status: "in_progress",
      priority: "high",
      team: "agency",
      assignedTo: owner.id,
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: mobileApp.id,
      title: "Design app icon and splash screen",
      description: "Create app icon in all required sizes and a branded splash screen.",
      status: "todo",
      priority: "medium",
      team: "agency",
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: mobileApp.id,
      title: "Provide beta test feedback",
      description: "Install the TestFlight build and report any bugs or UX issues.",
      status: "backlog",
      priority: "medium",
      team: "client",
      assignedTo: bob.id,
      position: 1000,
      createdBy: owner.id,
    },
    // Brand Identity (Pixel Studio)
    {
      projectId: brandIdentity.id,
      title: "Research competitor branding",
      description: "Analyze 5 competitor brands and create a mood board.",
      status: "done",
      priority: "high",
      team: "agency",
      assignedTo: owner.id,
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: brandIdentity.id,
      title: "Present logo concepts",
      description: "Design 3 logo concepts with rationale for each direction.",
      status: "in_review",
      priority: "urgent",
      team: "agency",
      assignedTo: owner.id,
      reviewerId: alice.id,
      position: 1000,
      createdBy: owner.id,
    },
    {
      projectId: brandIdentity.id,
      title: "Approve typography selection",
      description: "Review the proposed font pairings and select the final combination.",
      status: "todo",
      priority: "medium",
      team: "client",
      assignedTo: alice.id,
      position: 1000,
      createdBy: owner.id,
    },
  ]);

  const [apiKey] = await db
    .insert(apiKeys)
    .values({
      userId: owner.id,
      agencyId: acme.id,
      name: "Fixture key",
      keyHash: await hashApiKey(FIXTURE_API_KEY),
      keyPrefix: apiKeyPrefix(FIXTURE_API_KEY),
    })
    .returning({ id: apiKeys.id });

  await db.insert(conversations).values({
    id: FIXTURE_CONVERSATION_ID,
    userId: owner.id,
    agencyId: acme.id,
    title: "What is blocking the website launch?",
  });
  await db.insert(chatMessages).values([
    {
      id: `${FIXTURE_CONVERSATION_ID}-1`,
      conversationId: FIXTURE_CONVERSATION_ID,
      role: "user",
      parts: [{ type: "text", text: "What is blocking the website launch?" }],
    },
    {
      id: `${FIXTURE_CONVERSATION_ID}-2`,
      conversationId: FIXTURE_CONVERSATION_ID,
      role: "assistant",
      parts: [
        {
          type: "text",
          text: "Two tasks are still in progress: the REST API for tasks and the drag-and-drop board.",
        },
      ],
    },
  ]);

  return {
    agencies: { acme, pixel },
    users: { owner, member, alice, bob },
    projects: { websiteRedesign, mobileApp, brandIdentity },
    apiKeyId: apiKey.id,
    conversationId: FIXTURE_CONVERSATION_ID,
  };
}
