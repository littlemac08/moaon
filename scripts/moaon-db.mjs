import { backupDatabase, databaseStatus, openDatabase } from "../server/db/database.mjs";

const [command, ...args] = process.argv.slice(2);
try {
  if (command === "backup" && args.length === 1) {
    backupDatabase(args[0]);
    console.log("Moaon SQLite backup verified and saved.");
  } else if ((command === "init" || command === "status") && args.length === 0) {
    if (command === "init") openDatabase().close();
    const status = databaseStatus();
    console.log(JSON.stringify(status));
    if (!status.ready) process.exitCode = 1;
  } else {
    throw new Error("Usage: node scripts/moaon-db.mjs init | status | backup /absolute/path/to/backup.sqlite");
  }
} catch (error) {
  console.error(`Moaon SQLite: ${error.message}`);
  process.exitCode = 1;
}
