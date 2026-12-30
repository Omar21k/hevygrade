import Anthropic from "@anthropic-ai/sdk";

const DEFAULT_MODEL = "claude-sonnet-5-5";

export type ClaudeContent = Anthropic.Beta.BetaContentBlockParam[];

/** Turns SDK errors into something a page can show as-is. `task` reads like "photo analysis". */
function readableError(error: unknown, task: string): Error {
  const Task = task.charAt(0).toUpperCase() + task.slice(1);
  if (error instanceof Anthropic.AuthenticationError) {
    return new Error(`The server's ANTHROPIC_API_KEY was rejected, so ${task} can't run right now.`);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new Error(`${Task} is busy right now. Try again in a minute.`);
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new Error(`Claude couldn't take this request: ${error.message.slice(0, 200)}`);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new Error(`Couldn't reach Claude for ${task}. Check the connection and try again.`);
  }
  if (error instanceof Anthropic.APIError) {
    return new Error(`${Task} failed (${error.status ?? "unknown"}). Try again.`);
  }
  return error instanceof Error ? error : new Error(`${Task} failed.`);
}

/** One structured-output call. Returns the JSON text; callers parse and validate it. Server only. */
export async function askClaudeForJson(input: {
  apiKey: string;
  task: string;
  system: string;
  content: ClaudeContent;
  schema: Record<string, unknown>;
  refusal: string;
  effort?: "low" | "medium" | "high";
  timeoutMs?: number;
  maxRetries?: number;
}): Promise<string> {
  const client = new Anthropic({
    apiKey: input.apiKey,
    timeout: input.timeoutMs ?? 120_000,
    maxRetries: input.maxRetries ?? 2,
  });

  let response: Anthropic.Beta.BetaMessage;
  try {
    response = await client.beta.messages.create({
      model: process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
      // Thinking counts against this, so leave room for it plus the JSON.
      max_tokens: 16000,
      // Re-runs declines in the categories the server knows how to route.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: input.system,
      output_config: {
        format: { type: "json_schema", schema: input.schema },
        ...(input.effort ? { effort: input.effort } : {}),
      },
      messages: [{ role: "user", content: input.content }],
    });
  } catch (error) {
    throw readableError(error, input.task);
  }

  if (response.stop_reason === "refusal") throw new Error(input.refusal);
  if (response.stop_reason !== "end_turn") {
    throw new Error(`Claude's answer was cut off during ${input.task}. Try again.`);
  }
  return response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
}
