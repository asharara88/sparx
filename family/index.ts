// Vercel AI Gateway with the AI SDK: one call, printed.
// Run from family/:  node --env-file=.env.local --experimental-strip-types index.ts
// The AI SDK reads AI_GATEWAY_API_KEY itself; a "provider/model" string goes through the gateway.
import { generateText } from "ai";

const { text } = await generateText({
  model: "google/gemini-2.5-flash-lite",
  prompt: "Invent a new holiday and describe its traditions.",
});

console.log(text);
