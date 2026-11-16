import { spawnSync } from "node:child_process";

function run(command, args) {
  const options = { stdio: "inherit", env: process.env };
  const result = process.platform === "win32"
    ? spawnSync([command, ...args].join(" "), { ...options, shell: true })
    : spawnSync(command, args, options);
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log("Generating Prisma client for this clean deployment...");
run("npx", ["prisma", "generate"]);

if (process.env.RUN_DATABASE_MIGRATIONS === "true") {
  console.log("Applying approved production database migrations...");
  run("npx", ["prisma", "migrate", "deploy"]);
} else {
  console.log("Database migration skipped for this deployment environment.");
}

run("npm", ["run", "build"]);
