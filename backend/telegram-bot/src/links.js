import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LINKS_PATH = path.resolve(__dirname, "../data/links.json");

const SessionEntrySchema = z.object({
  userId: z.string().min(1),
  token: z.string().min(1),
  email: z.string().nullable().optional().default(null),
  name: z.string().nullable().optional().default(null),
  businessName: z.string().nullable().optional().default(null),
});

const LinksMapSchema = z.record(z.string().min(1), z.union([SessionEntrySchema, z.string()]));

/**
 * Persistent customer session store mapping telegramUserId -> { userId, token, ... }
 * inside telegram-bot/data/links.json (git-ignored).
 */
export function createLinksStore(linksFilePath = DEFAULT_LINKS_PATH) {
  let writeQueue = Promise.resolve();

  async function readAll() {
    try {
      const raw = await fs.readFile(linksFilePath, "utf8");
      const parsed = LinksMapSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : {};
    } catch (err) {
      if (err?.code === "ENOENT") return {};
      throw new Error(`Failed to read links store: ${err?.message || "unknown error"}`);
    }
  }

  async function writeAll(map) {
    const dir = path.dirname(linksFilePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${linksFilePath}.${process.pid}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(map, null, 2) + "\n", "utf8");
    await fs.rename(tmpPath, linksFilePath);
  }

  function enqueueWrite(mutator) {
    const next = writeQueue.then(async () => {
      const current = await readAll();
      const updated = await mutator({ ...current });
      await writeAll(updated);
      return updated;
    });
    writeQueue = next.catch(() => {});
    return next;
  }

  return {
    filePath: linksFilePath,

    async get(telegramUserId) {
      const key = String(telegramUserId ?? "").trim();
      if (!key) return null;
      const all = await readAll();
      const entry = all[key];
      if (!entry || typeof entry === "string") return null;
      const parsed = SessionEntrySchema.safeParse(entry);
      return parsed.success ? parsed.data : null;
    },

    async set(telegramUserId, session) {
      const tgKey = String(telegramUserId ?? "").trim();
      const parsed = SessionEntrySchema.parse(session);
      if (!tgKey) {
        throw new Error("telegramUserId is required");
      }
      await enqueueWrite((map) => {
        map[tgKey] = parsed;
        return map;
      });
      return parsed;
    },

    async remove(telegramUserId) {
      const tgKey = String(telegramUserId ?? "").trim();
      if (!tgKey) return false;
      let existed = false;
      await enqueueWrite((map) => {
        if (Object.prototype.hasOwnProperty.call(map, tgKey)) {
          existed = true;
          delete map[tgKey];
        }
        return map;
      });
      return existed;
    },
  };
}
