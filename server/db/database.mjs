import {
  closeSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync,
  readdirSync, readFileSync, realpathSync, rmSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const dbDirectory = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(dbDirectory, "../..");
const migrationDirectory = join(dbDirectory, "migrations");
const applicationId = 0x4d4f414f; // MOAO in the SQLite file header

// Resolve existing ancestors as well, so an alias into public/ cannot expose a new file.
function canonical(path) {
  try {
    return realpathSync(path);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return join(canonical(dirname(path)), basename(path));
  }
}

function inside(path, directory) {
  const target = path.toLowerCase();
  const root = directory.toLowerCase();
  return target === root || target.startsWith(root + sep);
}

function privatePath(path) {
  if (!path || !isAbsolute(path)) throw new Error("An absolute private database file path is required (MOAON_DB_PATH).");
  const absolute = resolve(path);
  if (lstatSync(absolute, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error("A database file cannot be a symbolic link.");
  const file = canonical(absolute);
  if (/-(?:wal|shm|journal)$/i.test(file)) throw new Error("Use a database filename, not a SQLite sidecar.");
  for (const dir of ["public", "out", ".next", ".sites-build"]) {
    const served = join(appRoot, dir);
    if (inside(absolute, served) || inside(file, canonical(served))) {
      throw new Error("The database and its backups must be outside web assets and build directories.");
    }
  }
  return file;
}

function checkFile(file) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1) throw new Error("A private regular database file is required.");
  if ((stat.mode & 0o077) !== 0) throw new Error("Restrict database permissions to the service account (chmod 600) before opening.");
}

function migrationFiles() {
  const ordered = readdirSync(migrationDirectory).filter(name => name.endsWith(".sql")).map(name => {
    const match = /^(\d+)-.+\.sql$/.exec(name);
    if (!match) throw new Error(`Invalid migration filename: ${name}`);
    return { version: Number(match[1]), path: join(migrationDirectory, name) };
  }).sort((a, b) => a.version - b.version);
  if (!ordered.length || ordered.some((migration, i) => migration.version !== i + 1)) {
    throw new Error("SQLite migrations must have consecutive versions starting at 1.");
  }
  return ordered;
}

function schemaVersion(db) {
  const { application_id: id } = db.prepare("PRAGMA application_id").get();
  const { user_version: version } = db.prepare("PRAGMA user_version").get();
  if (id === applicationId && version > 0) return version;
  if (id === 0 && version === 0 && !db.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get()) return 0;
  throw new Error("This SQLite file is not a recognized Moaon database.");
}

function openReadOnly(file) {
  checkFile(file);
  const db = new DatabaseSync(file, { readOnly: true });
  db.exec("PRAGMA busy_timeout=5000");
  return db;
}

export function openDatabase(path = process.env.MOAON_DB_PATH) {
  const file = privatePath(path);
  const migrations = migrationFiles();
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  try {
    closeSync(openSync(file, "wx", 0o600));
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  checkFile(file);
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL");
    db.exec("BEGIN IMMEDIATE");
    const current = schemaVersion(db);
    if (current > migrations.length) throw new Error("The SQLite schema is newer than this application.");
    for (const migration of migrations.slice(current)) {
      db.exec(readFileSync(migration.path, "utf8"));
      db.exec(`PRAGMA user_version=${migration.version}`);
    }
    if (current === 0) db.exec(`PRAGMA application_id=${applicationId}`);
    db.exec("COMMIT");
    const { journal_mode: mode } = db.prepare("PRAGMA journal_mode=WAL").get();
    if (mode !== "wal") throw new Error("SQLite WAL is unavailable; use a persistent local disk.");
    return db;
  } catch (error) {
    db.close(); // Any uncommitted migration is rolled back.
    throw error;
  }
}

/** Inspect an existing file. Never initializes or migrates a database. */
export function databaseStatus(path = process.env.MOAON_DB_PATH) {
  const expectedVersion = migrationFiles().length;
  const db = openReadOnly(privatePath(path));
  try {
    const version = schemaVersion(db);
    const { journal_mode: journalMode } = db.prepare("PRAGMA journal_mode").get();
    return { ready: version === expectedVersion && journalMode === "wal", schemaVersion: version, expectedVersion, journalMode };
  } finally {
    db.close();
  }
}

export function backupDatabase(destination, path = process.env.MOAON_DB_PATH) {
  const output = privatePath(destination);
  const db = openReadOnly(privatePath(path));
  let staging;
  try {
    if (schemaVersion(db) < 1) throw new Error("Initialize the database before backing it up.");
    mkdirSync(dirname(output), { recursive: true, mode: 0o700 });
    staging = mkdtempSync(join(dirname(output), ".moaon-backup-"));
    const snapshot = join(staging, "snapshot.sqlite");
    closeSync(openSync(snapshot, "wx", 0o600));
    // Includes committed WAL pages. Publish only a complete file, without replacing any backup.
    db.prepare("VACUUM INTO ?").run(snapshot);
    const verify = openReadOnly(snapshot);
    try {
      if (verify.prepare("PRAGMA quick_check").get().quick_check !== "ok") throw new Error("Backup integrity check failed.");
    } finally {
      verify.close();
    }
    linkSync(snapshot, output);
  } finally {
    db.close();
    if (staging) rmSync(staging, { recursive: true, force: true });
  }
}
