// Lessons from failed files, kept in omega-memory so later files benefit from them.
import { join } from "node:path";
import { FileMemoryStore, createMemoryRecord } from "@future-agi/omega-memory";
import { config } from "./config.mjs";

const AGENT = "nightshift-converter";
let store;
const getStore = () => (store ??= new FileMemoryStore(join(config.stateDir, "lessons.json"), { lexical: true }));

export async function recordLesson(file, text) {
  await getStore().put(
    createMemoryRecord({ content: `${file}: ${text}`.slice(0, 1200), scope: "agent", agentId: AGENT, tags: ["lesson", "failed-file"], importance: 0.8 })
  );
}

export async function recallLessons(file, limit = 4) {
  const hits = await getStore().search({ text: `${file} typescript strict type error test failure`, scopes: ["agent"], agentId: AGENT, limit });
  return hits.map((h) => h.record.content);
}
