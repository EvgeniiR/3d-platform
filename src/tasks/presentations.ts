interface PresentationEntry {
  /** The id of the address `#presentation=<id>`. */
  readonly id: string;
  readonly title: string;
  readonly summary: string;
}

/**
 * The shows the library offers. Only what the library prints stands here: their code is a chunk the
 * application never loads (`docs/architecture/presentations.md`).
 */
export const PRESENTATIONS: readonly PresentationEntry[] = [
  {
    id: 'projection',
    title: 'Как пространство ложится на плоскость',
    summary: 'Откуда берётся чертёж, что он искажает, что сохраняет и как им пользоваться.',
  },
];
