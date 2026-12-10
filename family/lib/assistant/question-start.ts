/**
 * A message that opens with one of these words is a question, not a log: "Is she asleep",
 * "When did she feed". Shared by the phone's own reader (quick-log.ts) and the routing rules
 * (model-route.ts). Pure, no imports, so the unit tests load it on its own.
 */
export const QUESTION = /^(is|was|are|were|did|does|do|has|have|had|when|how|what|why|who|where|which|should|can|could|will|would|shall)\b/i;
