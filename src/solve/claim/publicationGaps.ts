/** Data-only observation of independently checked publication omissions. */
export function presentationGaps(finalized: unknown): readonly string[] {
  return (finalized as { readonly derivation?: { readonly gaps: readonly string[] } }).derivation?.gaps ?? [];
}
