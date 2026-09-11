# Shared parser correction found during the help review

The numeric practice exposed a pre-existing arithmetic defect: `abs` returned its argument unchanged. The parser now calls the existing exact `radAbs` operation. No floating-point sign comparison or symbolic-algebra expansion was introduced.

The required near-cancellation sweep then exposed an underlying `radSign` defect. Its fixed tolerance counted terms but ignored the coefficients multiplying rounded square roots. For example, `564459384575477049359 − 399133058537705128729√2` was classified positive although the integer identity `p² − 2q² = −1` proves it negative.

The sign calculation now certifies its fixed-point sum using a conservative coefficient-dependent error bound. Flooring a scaled root introduces an error below one, multiplied by the absolute rational coefficient; truncating the resulting rational product adds less than one. The bound sums `ceil(|coefficient|) + 1` per radical term, or just one for a rational term whose scaled root is exact. A sign is accepted only outside that bound. The existing precision schedule and refusal on unresolved sign are preserved.

Parser diagnostics now distinguish unsupported computations from mathematically undefined operations. Negative square roots receive a real-number-domain diagnostic after an exact sign check. Unsupported roots, wide division, trigonometric cases and negative powers no longer claim that mathematics cannot express the value exactly. Empty/unfinished input and unsupported-symbol messages provide a concise next action. Division by zero and undefined tangent/cotangent retain specific messages.

Verification completed:

- Signed rational/fraction/radical grids with exact expected magnitudes.
- Pell-identity cancellation sweeps with both signs and several denominator scales; the expected sign is derived independently of `radSign`.
- Sums of independent radicals, exact zero, and refusal beyond the existing precision budget.
- Diagnostic distinctions, existing math/dimension regressions, and all advertised help input examples.
- `npm run typecheck`.

Focused command: `npm test -- src/math/parse.test.ts src/math/math.test.ts src/math/dimension.test.ts src/ui/help/inputExamples.test.ts`.

The coordinating agent owns full regression, product documentation integration, and the independent review of this implementation. This note records implementation evidence; it is not an approval gate. No commit was created.
