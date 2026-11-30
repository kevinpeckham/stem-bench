/**
 * Study 53's spend fences (docs/BRIEF-STUDY53.md, "Spend"). A call costs
 * what the gateway reports for it when it reports a cost, else its tokens
 * at the registered list prices (reasoning tokens are billed as output and
 * are inside the output count). A call starts only while the spend so far
 * plus a reserve (twice the dearest call so far, at least $0.05) stays
 * within the fence.
 */
export const FENCES = { pilot: 3, matrix: 15 } as const;

/** USD per token, input and output. */
export const PRICES: Record<string, { in: number; out: number }> = {
	"google/gemini-3-flash": { in: 0.5 / 1e6, out: 3 / 1e6 },
	"anthropic/claude-fable-5-1": { in: 10 / 1e6, out: 50 / 1e6 },
};

export function callCost(
	model: string,
	usage: { inputTokens: number; outputTokens: number },
	gatewayCost: number | null,
): number {
	if (gatewayCost != null && Number.isFinite(gatewayCost) && gatewayCost > 0) return gatewayCost;
	const p = PRICES[model];
	if (!p) throw new Error(`no registered price for ${model}`);
	return usage.inputTokens * p.in + usage.outputTokens * p.out;
}

export function mayCall(spent: number, dearest: number, fence: number): boolean {
	return spent + Math.max(0.05, 2 * dearest) <= fence;
}
