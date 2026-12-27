type Environment = Record<string, string | undefined>;

const TEST_VARIABLE = "DATABASE_URL_TEST";
const POSTGRES_PROTOCOLS = ["postgres:", "postgresql:"];
const POOLER_SUFFIX = /-pooler$/;
const DATABASE_ADDRESS_NAME = /^(DATABASE|POSTGRES)\w*_URL(_\w+)?$|^DATABASE_URL$/;

function databaseName(pathname: string): string {
  const name = pathname.replace(/^\/+|\/+$/g, "");
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function databaseIdentity(value: string | undefined): string | null {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (!POSTGRES_PROTOCOLS.includes(url.protocol)) return null;
  const [endpoint, ...domain] = url.hostname.toLowerCase().replace(/\.$/, "").split(".");
  return `${[endpoint.replace(POOLER_SUFFIX, ""), ...domain].join(".")}/${databaseName(url.pathname)}`;
}

export function disposableTestDatabaseUrl(environment: Environment): string {
  const url = environment[TEST_VARIABLE];
  if (!url) throw new Error(`${TEST_VARIABLE} is not set; point it at a disposable Neon branch.`);
  const identity = databaseIdentity(url);
  if (!identity) throw new Error(`${TEST_VARIABLE} is not a Postgres URL.`);
  const unreadable = Object.keys(environment).find(
    (name) => name !== TEST_VARIABLE && DATABASE_ADDRESS_NAME.test(name) && environment[name] && !databaseIdentity(environment[name]),
  );
  if (unreadable) {
    throw new Error(`${unreadable} is set but is not a Postgres URL, so it cannot be compared (refusing to wipe).`);
  }
  const sameDatabase = Object.keys(environment).find(
    (name) => name !== TEST_VARIABLE && databaseIdentity(environment[name]) === identity,
  );
  if (sameDatabase) {
    throw new Error(`${TEST_VARIABLE} names the same database as ${sameDatabase} (refusing to wipe it).`);
  }
  return url;
}
