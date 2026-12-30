import { NextResponse } from "next/server";
import { parseReview, REVIEW_SCHEMA, REVIEW_SYSTEM } from "@/coach/review";
import { askClaudeForJson } from "@/lib/claude";

export const runtime = "nodejs";

/** A one-pager for a busy split is around 10,000 characters. */
const MAX_BRIEF_CHARS = 40_000;

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ error: "Claude's review needs ANTHROPIC_API_KEY in .env.local." }, { status: 501 });
  }
  const body = (await request.json().catch(() => ({}))) as { brief?: unknown };
  const brief = typeof body.brief === "string" ? body.brief.trim() : "";
  if (!brief || brief.length > MAX_BRIEF_CHARS) {
    return NextResponse.json({ error: "There's no training summary to review." }, { status: 400 });
  }

  try {
    const raw = await askClaudeForJson({
      apiKey,
      task: "the plan review",
      system: REVIEW_SYSTEM,
      schema: REVIEW_SCHEMA,
      refusal: "Claude declined to review this plan.",
      effort: "medium",
      // The rules' plan is already good enough to show, so don't keep anyone waiting for long.
      timeoutMs: 75_000,
      maxRetries: 0,
      content: [{ type: "text", text: `Here is the one-pager.\n\n${brief}` }],
    });
    return NextResponse.json({ review: parseReview(raw) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The plan review failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
