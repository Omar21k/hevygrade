import { askClaudeForJson } from "@/lib/claude";
import { PHYSIQUE_RESPONSE_SCHEMA, PHYSIQUE_VISION_PROMPT, parsePhysiqueJson, trainingContext } from "./parse";
import type { PhysiqueAssessment, PhysiqueView } from "./types";

type AnthropicMedia = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

function asMediaType(mime: string): AnthropicMedia {
  if (mime === "image/png" || mime === "image/webp" || mime === "image/gif") {
    return mime;
  }
  return "image/jpeg";
}

export async function assessPhysiqueFromImages(
  images: { view: PhysiqueView; mime: string; base64: string }[],
  apiKey: string,
  /** One-pager of logged training, so weak points are read next to what trains them. */
  training?: string,
): Promise<PhysiqueAssessment> {
  const views = images.map((image) => image.view);
  const text = await askClaudeForJson({
    apiKey,
    task: "photo analysis",
    system: "You are a strict visual hypertrophy assessor who is also generous about what is genuinely good.",
    schema: PHYSIQUE_RESPONSE_SCHEMA,
    refusal: "Claude declined to grade these photos. Photos in gym or swim wear, in even light, usually go through.",
    content: [
      ...images.map((image) => ({
        type: "image" as const,
        source: { type: "base64" as const, media_type: asMediaType(image.mime), data: image.base64 },
      })),
      {
        type: "text" as const,
        text: `Views in order: ${views.join(", ")}.\n\n${PHYSIQUE_VISION_PROMPT}${training ? trainingContext(training) : ""}`,
      },
    ],
  });
  return parsePhysiqueJson(text, views);
}
