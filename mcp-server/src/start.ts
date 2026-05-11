import { writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { execSync } from "node:child_process";

const DOCKER_COMPOSE_CONTENT = `services:
  qdrant:
    image: qdrant/qdrant:latest
    restart: unless-stopped
    ports:
      - "6333:6333"
      - "6334:6334"
    volumes:
      - qdrant_data:/qdrant/storage
    environment:
      QDRANT__SERVICE__GRPC_PORT: 6334

volumes:
  qdrant_data:
`;

async function waitForQdrant(url: string, maxRetries: number): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const resp = await fetch(url, { method: "GET" });
      // Any response means Qdrant is accepting connections
      if (resp.status || resp.status === 0) return;
    } catch {
      // Not ready yet
    }
    process.stdout.write(".");
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Qdrant did not become ready in time");
}

export async function runStart(): Promise<void> {
  // Check Docker
  try {
    execSync("docker --version", { stdio: "pipe" });
  } catch {
    console.error("\x1b[31mERROR: Docker not found. Install Docker first.\x1b[0m");
    process.exit(1);
  }

  // Find or create docker-compose file
  const composePath = resolve(process.cwd(), "docker-compose.iremember.yml");
  if (!existsSync(composePath)) {
    console.log("Creating docker-compose.iremember.yml...");
    writeFileSync(composePath, DOCKER_COMPOSE_CONTENT, "utf-8");
  }

  console.log("Starting Qdrant...");
  try {
    execSync(`docker compose -f "${composePath}" up -d`, { stdio: "inherit" });
  } catch {
    console.error("\x1b[31mERROR: Failed to start Qdrant. Is Docker running?\x1b[0m");
    process.exit(1);
  }

  const qdrantUrl = "http://localhost:6333";
  console.log(`Waiting for Qdrant at ${qdrantUrl}`);

  try {
    await waitForQdrant(qdrantUrl, 30);
    console.log("");
    console.log(`\x1b[32mQdrant is running on ${qdrantUrl}\x1b[0m`);
  } catch (err) {
    console.log("");
    console.error(
      `\x1b[31mERROR: ${err instanceof Error ? err.message : String(err)}\x1b[0m`
    );
    process.exit(1);
  }
}
