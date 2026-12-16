import type { AmountMismatch } from "../categorizer";
import type { Language } from "../translations";
import { createVoyageClient } from "./embeddings";
import { getVectorStore } from "./corpus";
import type { EmbeddingClient, ScoredChunk, VectorStore } from "./types";

export function buildRetrievalQuery(amountMismatches: AmountMismatch[]): string {
  const topics = new Set<string>();
  for (const m of amountMismatches) {
    topics.add(m.aangifte.field);
    for (const kind of Object.keys(m.jaaropgave.account.amounts)) topics.add(kind);
    const mortgageType = m.jaaropgave.statement.metadata.mortgageType;
    if (mortgageType) topics.add(`hypotheek ${mortgageType}`);
  }
  return `Nederlandse belastingaangifte aandachtspunten: ${[...topics].join(", ")}`;
}

export function formatRetrievedContext(chunks: ScoredChunk[], language: Language = "nl"): string {
  if (chunks.length === 0) return "";
  const sourceLabel = language === "en" ? "Source" : "Bron";
  return chunks
    .map(
      (c) => `### ${c.chunk.sourceTitle}\n${sourceLabel}: ${c.chunk.sourceUrl}\n\n${c.chunk.text}`
    )
    .join("\n\n---\n\n");
}

export async function retrieveKennisbankContext(
  amountMismatches: AmountMismatch[],
  opts: { k?: number; embeddingClient?: EmbeddingClient; store?: VectorStore } = {}
): Promise<ScoredChunk[]> {
  if (amountMismatches.length === 0) return [];

  const query = buildRetrievalQuery(amountMismatches);
  const client = opts.embeddingClient ?? createVoyageClient(process.env.VOYAGE_API_KEY);
  const [queryEmbedding] = await client.embed([query], "query");
  if (!queryEmbedding) return [];

  const store = opts.store ?? getVectorStore();
  return store.search(queryEmbedding, opts.k ?? 5);
}
