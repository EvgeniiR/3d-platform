import { tr } from '../i18n/messages';

export interface DocumentIssue {
  /** Where exactly: `scene.points[2].def.a`. */
  path: string;
  message: string;
}

export function describeIssues(issues: readonly DocumentIssue[], limit = 5): string {
  const shown = issues.slice(0, limit).map((issue) => `${issue.path}: ${issue.message}`);
  const rest = issues.length - shown.length;
  return rest > 0 ? tr('{{0}} — и ещё {{1}}', [shown.join('; '), rest]) : shown.join('; ');
}

export class Issues {
  readonly errors: DocumentIssue[] = [];
  readonly warnings: DocumentIssue[] = [];

  error(path: string, message: string): null {
    this.errors.push({ path, message });
    return null;
  }

  warn(path: string, message: string): void {
    this.warnings.push({ path, message });
  }

  get failed(): boolean {
    return this.errors.length > 0;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A value from a closed list of codes (the `as const` arrays in `model/types.ts`). */
export function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T);
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function optionalString(value: unknown): string | undefined {
  return isString(value) ? value : undefined;
}
