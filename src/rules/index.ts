import type { FoundMedia } from "../shared/types";
import { genericRewrite } from "./generic";
import type { Rewrite, SiteRule } from "./types";

const rules: SiteRule[] = [];

export function registerRule(rule: SiteRule): void {
  rules.push(rule);
}

/** Test helper: forget every registered rule. */
export function clearRules(): void {
  rules.length = 0;
}

export function ruleFor(host: string): SiteRule | null {
  return rules.find((r) => r.matches(host)) ?? null;
}

export function ruleById(id: string): SiteRule | null {
  return rules.find((r) => r.id === id) ?? null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

/** The page's site rule, else the rule for the file's own host (e.g. Pinterest images embedded elsewhere), else generic. */
export function rewriteFound(found: FoundMedia, pageUrl: string, host: string): Rewrite & { rule: SiteRule | null } {
  for (const rule of [ruleFor(host), ruleFor(hostOf(found.url))]) {
    const r = rule?.rewrite(found, pageUrl);
    if (rule && r) return { ...r, rule };
  }
  return { ...genericRewrite(found), rule: null };
}
