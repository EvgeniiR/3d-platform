/** Preparation enumeration is a resource observation, independent of proof truth and quality. */
export interface GenerationStage {
  readonly id: string;
  readonly examined: number;
  readonly generated: number;
  readonly capHit: boolean;
  readonly limits: Readonly<Record<string, number>>;
  readonly reasons?: Readonly<Record<string, number>>;
}
