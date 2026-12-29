/**
 * Local 384-dim sentence-transformer embedder for offline evaluation scripts.
 *
 * Uses the quantized ONNX build of `Xenova/all-MiniLM-L6-v2` (~23 MB, downloaded
 * once and cached locally by Transformers.js) so `evalRetrieval.ts --local`
 * and `calibrateDuplicateThreshold.ts --local` can run with zero API credits.
 *
 * Dev/script-only: never imported by the production Vercel serverless app.
 */
import type { EmbeddingProvider } from "../services/ai/types.js";

const LOCAL_MODEL = "Xenova/all-MiniLM-L6-v2";
const LOCAL_DIMENSIONS = 384;

export const createLocalEmbeddingProvider = (): EmbeddingProvider => {
  type Extractor = (
    inputs: string[],
    options: { pooling: "mean"; normalize: boolean },
  ) => Promise<{ tolist: () => number[][] }>;

  let extractorPromise: Promise<Extractor> | null = null;

  const getExtractor = (): Promise<Extractor> => {
    extractorPromise ??= (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      return (await pipeline("feature-extraction", LOCAL_MODEL, {
        dtype: "q8",
      })) as unknown as Extractor;
    })();
    return extractorPromise;
  };

  return {
    model: LOCAL_MODEL,
    dimensions: LOCAL_DIMENSIONS,
    async embed(texts: string[]): Promise<number[][]> {
      if (texts.length === 0) return [];
      const extractor = await getExtractor();
      const output = await extractor(texts, { pooling: "mean", normalize: true });
      const vectors = output.tolist();
      if (vectors.length !== texts.length) {
        throw new Error(
          `Expected ${texts.length} embeddings, got ${vectors.length}`,
        );
      }
      return vectors;
    },
  };
};
