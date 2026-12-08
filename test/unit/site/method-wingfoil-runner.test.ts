import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { repoPath } from '../../support/paths.js';

const text = () => readFileSync(repoPath('site-content/method.md'), 'utf8');

/** The method page's paragraph at `anchor`, its words one space apart; empty when there is none. */
function paragraph(anchor: string): string {
  const line = text()
    .split('\n')
    .find((candidate) => candidate.includes(`{#${anchor}}`));
  return line?.replace(/\s+/g, ' ') ?? '';
}

describe('the method page on the wingfoil-runner arm (task-186, dl-037 B)', () => {
  it('names the arm and says the external runner launches its steps one per role', () => {
    const arm = paragraph('wingfoil-runner-arm');
    expect(arm).toContain('`wingfoil-runner`');
    expect(arm).toMatch(/step B/);
    expect(arm).toMatch(/external workflow runner/);
    expect(arm).toMatch(/one (new )?session per (workflow )?step/);
    expect(arm).toMatch(/\(material\/manual-wingfoil-runner\.html\)/);
  });

  it('states its hypothesis, written before any run, and its failure rule', () => {
    const arm = paragraph('wingfoil-runner-arm');
    expect(arm).toMatch(/before any run/);
    expect(arm).toContain(
      "per-role launches with a distinct reviewer catch more of the scenario's checks than step A's single session, " +
        "at a cost not above step A's by more than the variance",
    );
    expect(arm).toMatch(/M-Q1 and its scenario's content checks are above step A's beyond the variance/);
    expect(arm).toMatch(/M-K1 is not above step A's by more than the variance/);
    expect(arm).toMatch(/failure is published as a finding/);
    expect(arm).toContain('T1');
  });

  it("says it is reported apart: never the wingfoil arm's headline, nor a replacement for step A", () => {
    const arm = paragraph('wingfoil-runner-arm');
    expect(arm).toMatch(/reported apart/);
    expect(arm).toMatch(/never the wingfoil arm's headline/);
    expect(arm).toMatch(/never replaces the step-A arm/);
    expect(arm).toMatch(/0\.4[^.]*headless launch/);
  });

  it('states how its treatment differs from the other arms', () => {
    const arm = paragraph('wingfoil-runner-arm');
    expect(arm).toMatch(/no effort/);
    expect(arm).toMatch(/gates[^.]*fixed approver/);
  });

  it('says which of the runner’s notices its wrapper answers, with what, and where the run stops (task-191)', () => {
    const arm = paragraph('wingfoil-runner-arm');
    expect(arm).toMatch(/decision[^.]*fixed reply to a question/);
    expect(arm).toMatch(/intervention cap/);
    expect(arm).toMatch(/leaves[^.]*block/);
  });

  it('points to the paragraph from the list of arms and from the headline', () => {
    expect(paragraph('arms')).toContain('(#wingfoil-runner-arm)');
    expect(paragraph('headline')).toMatch(/reported apart[^{]*\(#wingfoil-runner-arm\)/);
  });
});
