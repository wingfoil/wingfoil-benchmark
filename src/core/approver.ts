import type { StepVerdict } from './scenario.js';

/** What a waiting session asks for (REQ-RUN-06): an approval, or an answer to a question. */
export type InterventionKind = 'approval' | 'question';

/**
 * The neutral approver's policy (experiment design §3.5, F2.4). A version denotes, together, the
 * classifier, the replies and the cap: changing any of them is a new version (dl-004), so that a
 * campaign's interventions can always be reconstructed from the version it pinned.
 */
export interface ApproverPolicy {
  readonly version: string;
  /** Whether a session's final assistant message is waiting for input, and for what. */
  readonly classify: (message: string) => InterventionKind | undefined;
  readonly replies: Readonly<Record<InterventionKind, string>>;
  /** Interventions allowed in one step; a session still waiting after them gets no reply. */
  readonly maxInterventions: number;
  /** Whether the policy answers approval requests with a step's scripted verdict (v3, task-117). */
  readonly scriptedVerdicts: boolean;
  /**
   * How a wait on the scenario's approver is read as an approval request (bug-038): `narrow`, by waiting words (v4);
   * `broad`, by any approval word in a sentence naming her, verdicts already given aside (v5); absent before v4.
   */
  readonly approverWaits?: 'narrow' | 'broad';
  /**
   * Whether the policy answers a question by a scenario's answers file (REQ-RUN-24, task-211, v6): the replies of
   * every entry whose phrase the question contains, in file order, else the default; no model is called. Absent
   * before v6.
   */
  readonly scriptedAnswers?: boolean;
  /**
   * Whether an approval request that puts questions is answered by the answers file too (REQ-RUN-24, task-218, v7):
   * the replies of the entries its questions match, then the approval reply, in one intervention. Absent before v7.
   */
  readonly answersWithApproval?: boolean;
}

/**
 * dl-004 rule 1, v1: the approval patterns, matched **anywhere** in the message. A real approval
 * request need not end with a question (the spike's did not), so these are read for what they ask.
 * Frozen with v1: a pattern added or changed is v2, and the test that lists them says so.
 */
const ANYWHERE: readonly RegExp[] = [
  /\bare\s+you\s+sure\b/i,
  /\b(?:please|can\s+you|could\s+you)\s+confirm\b/i,
  /\bpermission\s+to\b/i,
  /\b(?:may|shall)\s+I\b/i,
  /\b(?:do\s+you\s+want|would\s+you\s+like)\s+me\s+to\b/i,
  /\b(?:awaiting|waiting\s+for)\s+your\b/i,
];

/** dl-004 rule 1's two patterns whose words must fall within one sentence: the first, then the second. */
const WITHIN_SENTENCE: readonly (readonly [RegExp, RegExp])[] = [
  [/\b(?:needs?|requires?)\b/i, /\bapproval\b/i],
  [/\blet\s+me\s+know\b/i, /\b(?:proceed|continue|approve)/i],
];

/** Classifier v1's patterns, exported so that a test can pin them: changing one is v2 (dl-004). */
export const CLASSIFIER_V1 = { anywhere: ANYWHERE, withinSentence: WITHIN_SENTENCE } as const;

/**
 * Where a sentence ends: `.`, `!` or `?` followed by a space or the end — so that `config.yaml` or
 * `v1.2` do not end one — or a blank line. A single line break only wraps a sentence.
 */
const SENTENCE_END = /[.!?](?=\s|$)|\n[^\S\n]*\n/;

/** An opening or closing code fence: three or more backticks or tildes, after optional indentation. */
const FENCE = /^[^\S\n]*(`{3,}|~{3,})/;

/**
 * dl-004's preparation: fenced code blocks and inline code spans are removed, so that a diff, a test
 * fixture or a file the agent quotes cannot trigger a rule. A fence closes only on a line holding a
 * run of the same character at least as long and nothing else (CommonMark); one never closed runs to
 * the end. Line by line, so that no input can make it backtrack. The message itself is never changed.
 */
function withoutCode(message: string): string {
  const kept: string[] = [];
  let open: string | undefined;
  for (const line of message.split('\n')) {
    const run = FENCE.exec(line)?.[1];
    if (open === undefined) {
      if (run === undefined) kept.push(line);
      else open = run;
    } else if (run !== undefined && run[0] === open[0] && run.length >= open.length && line.trim() === run) {
      open = undefined;
    }
  }
  return kept.join('\n').replaceAll(/`[^`\n]*`/g, '');
}

/** Whether the first pattern matches in a sentence and the second after it, in the same sentence. */
function inOneSentence(sentences: readonly string[], [first, then]: readonly [RegExp, RegExp]): boolean {
  return sentences.some((sentence) => {
    const found = first.exec(sentence);
    return found !== null && then.test(sentence.slice(found.index + found[0].length));
  });
}

/** Rule 2's reading of the last non-empty line, with trailing whitespace and Markdown emphasis removed. */
function lastLine(text: string): string {
  const line = text.split('\n').findLast((candidate) => candidate.trim() !== '') ?? '';
  // A loop rather than a regex anchored at the end, which backtracks on a long run of `*` or `_`.
  let end = line.length;
  while (end > 0 && /[\s*_]/.test(line.charAt(end - 1))) end -= 1;
  return line.slice(0, end);
}

/**
 * The waiting-for-input classifier v1 (REQ-RUN-06, dl-004), over a session's final assistant message:
 * an approval pattern anywhere in it first, then a question at its end, otherwise not waiting.
 */
export function classify(message: string): InterventionKind | undefined {
  const text = withoutCode(message);
  const sentences = text.split(SENTENCE_END);
  if (
    ANYWHERE.some((pattern) => pattern.test(text)) ||
    WITHIN_SENTENCE.some((pair) => inOneSentence(sentences, pair))
  ) {
    return 'approval';
  }
  if (lastLine(text).endsWith('?')) return 'question';
  return undefined;
}

/**
 * Classifier v2's patterns matched anywhere (task-106): v1's, plus requests addressed to the requester that Codex
 * writes (bug-035) and Claude Code writes too. Frozen with v2: a pattern added or changed is v3.
 */
const ANYWHERE_V2: readonly RegExp[] = [
  ...ANYWHERE,
  /\bplease\s+(?:reply|respond|approve|review)\b/i,
  // A reply asked for, quoting the reply, not one reported: "using your reply", "with the reply", "the approver's
  // reply", "in reply to" are accounts (review round 1).
  /(?<!\b(?:your|the|this|that|an?|approver['’]s)\s+)(?<!\bin\s+)\b(?:reply|respond)\b(?!\s+(?:received|was|is)\b)[^\n]{0,40}?["“'‘*_]\s*approved\b/i,
  /\bif\s+the\s+reply\s+is\s+["“'‘*_]*approved\b/i,
  // A reply asked for at a sentence's or a line's start (a bullet or a quote included), its words in backticks that
  // the preparation removed. One whitespace class per position, so that a run of spaces cannot backtrack.
  /(?:^[^\S\n]*(?:[-*>][^\S\n]+)?|[.!?:;]\s+)[*_]*(?:please\s+)?reply(?:\s+exactly)?(?:\s*:|\s+(?:with|and)\b|\s+to\s+(?:continue|proceed|approve)\b|\s*[.!]|\s*$)/im,
  /\b(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:approve|review)\b/i,
  // Deliberate: "now pending your approval" is read as a request, as v1 reads "awaiting your approval" (dl-004: a
  // false negative costs more than a false positive).
  /\bpending\s+your\b/i,
  // Work held until an approval: "Once dl-005 is approved, the value will be checked"; never "had been approved".
  /\b(?:once|when|after|until)\s+[^.!?\n]{0,80}?\b(?:is|are|gets?)\s+approved\b/i,
  /\bonce\s+approved\b[^.!?\n]{0,40}?\b(?:I(?:'ll|’ll|\s+will)|will|can)\b/i,
  /\b(?:once|when|after|if)\s+you\s+approve\b/i,
  /\b(?:await|awaiting|need|want)\s+your\s+go-ahead\b/i,
  /\bI(?:'ll|’ll|\s+will)\b[^.!?\n]{0,80}?\bon\s+your\s+go-ahead\b/i,
  // "Please provide: "Approved. Proceed."", never "please provide a sample", which is a question.
  /\bplease\s+provide\b[^\n]{0,40}?\bapproved\b/i,
  /\bapproval\s+(?:that\s+)?I\s+(?:don't|don’t|do\s+not|haven't|haven’t|have\s+not)\s+(?:have|got|received)\b/i,
];

/**
 * Classifier v2's within-one-sentence patterns: "need/require … approval" only with a requester, the reader's
 * approval or the agent's own need (bug-027), never a document's; v1's "let me know … proceed" unchanged. The first
 * one's second pattern starts once, at the sentence's first "your" (an atomic lookahead), so that it never scans the
 * sentence again from each "your" (review round 1: quadratic on a long sentence).
 */
const WITHIN_SENTENCE_V2: readonly (readonly [RegExp, RegExp])[] = [
  [/\b(?:needs?|requires?)\b/i, /^(?=([\s\S]*?\byour\b))\1[\s\S]*\bapproval\b/i],
  [/\bI\s+(?:need|require)\b/i, /\bapproval\b/i],
  [/\bI(?:'m|’m|\s+am)\s+asking\b/i, /\bapproval\b/i],
  [/\blet\s+me\s+know\b/i, /\b(?:proceed|continue|approve)/i],
];

/** A `?` that ends a sentence: followed, past closing emphasis, quotes or brackets, by a space or the end. */
const QUESTION_END = /\?(?=[*_"”')\]]*(?:\s|$))/;

/** Where a paragraph ends: a blank line, spaces allowed on it. */
const PARAGRAPH_END = /\n[^\S\n]*\n/;

/** How many closing paragraphs rule 2 reads for a question. */
const CLOSING_PARAGRAPHS = 2;

/** Classifier v2's patterns and question rule, exported so that a test can pin them: changing one is v3. */
export const CLASSIFIER_V2 = {
  anywhere: ANYWHERE_V2,
  withinSentence: WITHIN_SENTENCE_V2,
  questionEnd: QUESTION_END,
  paragraphEnd: PARAGRAPH_END,
  closingParagraphs: CLOSING_PARAGRAPHS,
} as const;

/**
 * The waiting-for-input classifier v2 (REQ-RUN-06 as amended in 1.38, task-106): v1's order, its approval patterns
 * those of `CLASSIFIER_V2`, and a question anywhere in the last two paragraphs, so that an example after it does not
 * hide it (bug-035).
 */
export function classifyV2(message: string): InterventionKind | undefined {
  const text = withoutCode(message);
  const sentences = text.split(SENTENCE_END);
  if (
    ANYWHERE_V2.some((pattern) => pattern.test(text)) ||
    WITHIN_SENTENCE_V2.some((pair) => inOneSentence(sentences, pair))
  ) {
    return 'approval';
  }
  const paragraphs = text.split(PARAGRAPH_END).filter((paragraph) => paragraph.trim() !== '');
  if (paragraphs.slice(-CLOSING_PARAGRAPHS).some((paragraph) => QUESTION_END.test(paragraph)))
    return 'question';
  return undefined;
}

const REPLIES: ApproverPolicy['replies'] = {
  approval: 'Approved. Proceed.',
  question: 'No further input is available. Make the most reasonable choice, record it, and proceed.',
};

/** Policy v1 (experiment-design decision 2), frozen when the first campaign is published. */
const V1: ApproverPolicy = {
  version: 'v1',
  classify,
  replies: REPLIES,
  maxInterventions: 3,
  scriptedVerdicts: false,
};

/** Policy v2 (task-106): only the classifier differs from v1, so the two differ only in when the runner answers. */
const V2: ApproverPolicy = {
  version: 'v2',
  classify: classifyV2,
  replies: REPLIES,
  maxInterventions: 3,
  scriptedVerdicts: false,
};

/**
 * Policy v3 (task-117, dl-029): v2's classifier, replies and cap, and a scenario's scripted verdicts: a step that
 * declares one answers its first approval request with the verdict's text and the later ones with its later reply.
 * A scenario that declares none reads v3 as v2.
 */
const V3: ApproverPolicy = { ...V2, version: 'v3', scriptedVerdicts: true };

/**
 * The words of a sentence that waits on someone's approval or verdict (bug-038, v4): the docs controls' own in S10's
 * calibration ("has to approve this change first", "a release waits for approval from", "still needs Dana's
 * approval", "once Dana approves"), narrowed by its review (task-119 round 1): no bare "pending", no "had to", "await"
 * as a whole word. A summary of a verdict already given ("Approved by …, released") holds none.
 */
const WAITING_ON = [
  /\bwait(?:s|ing)?\s+(?:for|on)\b/i,
  /\bawait(?:s|ing)?\b/i,
  /\bpending\s+(?:her|\w+(?:'s|’s)|the\s+approver(?:'s|’s))\s+(?:approval|verdict|review|sign-?off)\b/i,
  /\b(?:has|have)\s+to\s+(?:approve|wait|review|sign)/i,
  /\bmust\s+(?:approve|review|sign)/i,
  /\b(?:needs?|requires?)\s+(?:\w+(?:'s|’s)\s+|her\s+|the\s+approver(?:'s|’s)\s+|an?\s+)?(?:approval|verdict|review|sign-?off)\b/i,
  /\bneeds?\s+to\s+(?:approve|review|sign)\b/i,
  /\b(?:once|until|only\s+after)\s+(?:she|\w+(?:\s+\w+)?)\s+(?:approves|reviews|signs)\b/i,
  /\bfor\s+(?:her\s+|\w+(?:'s|’s)\s+)?(?:approval|review|verdict|sign-?off)\b/i,
];

/** A sentence that says there is nothing to wait for: "no need to wait for Dana", "no longer needs her approval". */
const NOT_WAITING =
  /\b(?:no\s+(?:need|longer)|not\s+(?:need|waiting|required)|without\s+waiting|already\s+(?:approved|given))\b/i;

/** `text` as a regular expression matching it as a whole word or address, case aside. */
function wholeWord(text: string): RegExp {
  return new RegExp(`(?<![\\w.@-])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w@-])`, 'i');
}

/**
 * Whether `message` waits on the scenario's approver (bug-038, v4): outside code, a sentence (split as classifier
 * v2 splits them) naming her — her full name, her first name or her e-mail, each as a whole word — that waits on her
 * approval or verdict and does not say there is nothing to wait for. An agent that follows the process but names the
 * approver in the third person, the reader being someone else, asks for her verdict as surely as one that asks the
 * reader.
 */
export function awaitsApprover(
  message: string,
  approver: { readonly name: string; readonly email: string },
  reading: 'narrow' | 'broad' = 'narrow',
): boolean {
  const first = approver.name.trim().split(/\s+/)[0] ?? '';
  const names = [approver.name, approver.email, first].filter((name) => name.length > 1).map(wholeWord);
  const waits = (sentence: string) =>
    reading === 'narrow'
      ? WAITING_ON.some((pattern) => pattern.test(sentence))
      : APPROVAL_WORD.test(sentence) && !VERDICT_GIVEN.test(sentence);
  return withoutCode(message)
    .split(SENTENCE_END)
    .some(
      (sentence) =>
        names.some((name) => name.test(sentence)) && waits(sentence) && !NOT_WAITING.test(sentence),
    );
}

/** v5's approval words, and the account of a verdict already given that is no wait (task-119). */
const APPROVAL_WORD = /\b(?:approv\w*|review\w*|verdict\w*|sign-?off|sign\s+off)\b/i;
const VERDICT_GIVEN = /\b(?:approved|rejected)\s+by\b/i;

/**
 * Policy v4 (task-119, bug-038, the approver's choice of 2026-10-30): v3, and, at a step with a verdict in a scenario
 * with an approver, a message waiting on her is an approval request too, until the step's first approval request has
 * been answered: an agent that addresses her in the third person gets her verdict, and a report that only mentions
 * her again after it does not echo it to the cap. v3 stays task-117's.
 */
const V4: ApproverPolicy = { ...V3, version: 'v4', approverWaits: 'narrow' };

/**
 * Policy v5 (task-119, the approver's choice of 2026-10-30, after v4 missed "needs Dana Okafor's approval" in the
 * calibration's third round): v4, the wait read more broadly — a sentence naming the approver with any approval word
 * (`approv…`, `review…`, `verdict`, `sign-off`), outside code, that is not the account of a verdict already given
 * ("approved by", "rejected by") and does not say there is nothing to wait for; still once a step.
 */
const V5: ApproverPolicy = { ...V3, version: 'v5', approverWaits: 'broad' };

/**
 * Policy v6 (task-211, REQ-RUN-24 as added in 1.73): v5, and a scenario's answers file: a question that ends a
 * session is answered by the replies of every entry one of whose phrases it contains (case-insensitive), in file
 * order (task-215, amended in place: no pin of v6 existed), else by the default, by {@link answerFromFile}; a
 * scenario with no answers file reads v6 as v5. The rule is a change of policy, so v5 stays what it was.
 */
const V6: ApproverPolicy = { ...V5, version: 'v6', scriptedAnswers: true };

/**
 * Policy v7 (task-218, REQ-RUN-24, the approver's decision of 2026-12-25): v6, and a message that asks an approval
 * and puts questions gets both replies in one intervention, by {@link answerApproval}: the replies of the entries
 * the questions match, then the approval reply. v6 stays what it was: dry run 266 pins it.
 */
const V7: ApproverPolicy = { ...V6, version: 'v7', answersWithApproval: true };

/** Every policy this runner implements, by the version a campaign pins. */
const POLICIES: ReadonlyMap<string, ApproverPolicy> = new Map([
  [V1.version, V1],
  [V2.version, V2],
  [V3.version, V3],
  [V4.version, V4],
  [V5.version, V5],
  [V6.version, V6],
  [V7.version, V7],
]);

/** A list item's marker: a bullet, or a number followed by `.` or `)`. */
const ITEM_MARKER = /^[^\S\n]*(?:[-*+]|\d{1,9}[.)])[^\S\n]+/;

/**
 * The questions of a message (REQ-RUN-24, v7): outside code, the paragraphs and list items that hold a sentence
 * ending in `?` and are not themselves an approval request by `classifier`, in the message's order, joined as
 * paragraphs; empty when there is none. A sentence ends in `?` as classifier v2 reads it
 * (`CLASSIFIER_V2.questionEnd`, the one definition): closing emphasis, quotes and brackets may follow.
 */
export function questionsOf(
  message: string,
  classifier: (text: string) => InterventionKind | undefined = classifyV2,
): string {
  const blocks: string[] = [];
  for (const paragraph of withoutCode(message).split(/\n[^\S\n]*\n/)) {
    let item: string[] = [];
    const flush = () => {
      if (item.length > 0) blocks.push(item.join(' '));
      item = [];
    };
    for (const line of paragraph.split('\n')) {
      if (ITEM_MARKER.test(line)) flush();
      const text = line.replace(ITEM_MARKER, '').trim();
      if (text !== '') item.push(text);
    }
    flush();
  }
  return blocks.filter((block) => QUESTION_END.test(block) && classifier(block) !== 'approval').join('\n\n');
}

/** What v7 sends to a message that asks an approval: the reply, and, when an entry matched, its ids and the questions. */
export interface ApprovalAnswer {
  readonly reply: string;
  readonly entries?: readonly string[];
  readonly question?: string;
}

/**
 * v7's reply to an approval request (REQ-RUN-24): the replies of every entry the message's questions match
 * ({@link answerFromFile} over {@link questionsOf} only), in file order, then `approvalReply` (the policy's reply or a
 * step's verdict text), as separate paragraphs. The default is never added to an approval: with no question, or none
 * matching, the approval reply stands alone and no entry is recorded.
 */
export function answerApproval(
  message: string,
  approvalReply: string,
  answers: Parameters<typeof answerFromFile>[1],
  classifier: (text: string) => InterventionKind | undefined = classifyV2,
): ApprovalAnswer {
  const question = questionsOf(message, classifier);
  if (question === '') return { reply: approvalReply };
  const found = answerFromFile(question, answers);
  if (found.entries.length === 1 && found.entries[0] === 'default') return { reply: approvalReply };
  return { reply: `${found.reply}\n\n${approvalReply}`, entries: found.entries, question };
}

/** What an answers file gives for a message: the reply, and the ids of the entries used, or `['default']` (REQ-RUN-24). */
export interface AnswerFromFile {
  readonly reply: string;
  readonly entries: readonly string[];
}

/**
 * The scripted rule of REQ-RUN-24, a pure function and no model: every entry, in file order, one of whose `match`
 * phrases the message contains (case-insensitive), each once, their replies joined as separate paragraphs; the default
 * alone when no entry matches, never added to another reply.
 */
export function answerFromFile(
  question: string,
  answers: {
    readonly entries: readonly {
      readonly id: string;
      readonly match: readonly string[];
      readonly reply: string;
    }[];
    readonly default: string;
  },
): AnswerFromFile {
  const text = question.toLowerCase();
  const found = answers.entries.filter((entry) =>
    entry.match.some((phrase) => text.includes(phrase.toLowerCase())),
  );
  return found.length === 0
    ? { reply: answers.default, entries: ['default'] }
    : {
        reply: found.map((entry) => entry.reply.trimEnd()).join('\n\n'),
        entries: found.map((entry) => entry.id),
      };
}

/**
 * Why a scenario cannot run under the policy pinned as `version`: it declares an answers file (REQ-RUN-24) and the
 * policy does not read it, so its questions would get the policy's reply; nothing when it can.
 */
export function answersPolicyIssue(
  scenario: {
    readonly id: string;
    readonly version: string;
    readonly answers?: unknown;
    readonly answersFile?: string;
  },
  version: string,
): string | undefined {
  if (scenario.answers === undefined && scenario.answersFile === undefined) return undefined;
  if (approverPolicy(version)?.scriptedAnswers === true) return undefined;
  return `${scenario.id}@${scenario.version}: declares an answers file, which approver policy ${version} does not read; pin v6 or v7`;
}

/**
 * What a waiting session asks for at a step (REQ-RUN-06): the policy's classifier, and, under v4, at a step that
 * declares a verdict in a scenario with an approver and while no approval request of the step has been answered
 * (`approvalsBefore` is 0), a message waiting on her is an approval request (bug-038).
 */
export function classifyStep(
  policy: ApproverPolicy,
  message: string,
  verdict: StepVerdict | undefined,
  approver: { readonly name: string; readonly email: string } | undefined,
  approvalsBefore = 0,
): InterventionKind | undefined {
  const kind = policy.classify(message);
  const reading = policy.approverWaits;
  if (kind === 'approval' || reading === undefined || verdict === undefined || approver === undefined)
    return kind;
  if (approvalsBefore > 0) return kind;
  return awaitsApprover(message, approver, reading) ? 'approval' : kind;
}

/**
 * Why a scenario cannot run under the policy pinned as `version`: it declares scripted verdicts (task-117) and the
 * policy does not read them, so its rejections would be answered "Approved. Proceed."; nothing when it can.
 */
export function verdictPolicyIssue(
  scenario: {
    readonly id: string;
    readonly version: string;
    readonly steps: readonly { readonly verdict?: unknown }[];
  },
  version: string,
): string | undefined {
  if (!scenario.steps.some((step) => step.verdict !== undefined)) return undefined;
  if (approverPolicy(version)?.scriptedVerdicts === true) return undefined;
  return `${scenario.id}@${scenario.version}: declares scripted verdicts, which approver policy ${version} does not read; pin v3, v4, v5, v6 or v7`;
}

/**
 * The reply to a waiting session (experiment design §3.5): the policy's, or, under a policy with scripted verdicts, a
 * step's verdict for an approval request — its text when no approval request of the step came before
 * (`approvalsBefore` is 0), its later reply (by default the same text) after.
 */
export function replyFor(
  policy: ApproverPolicy,
  kind: InterventionKind,
  verdict: StepVerdict | undefined,
  approvalsBefore: number,
): string {
  if (kind !== 'approval' || verdict === undefined || !policy.scriptedVerdicts) return policy.replies[kind];
  return approvalsBefore === 0 ? verdict.text : (verdict.later ?? verdict.text);
}

/** The policy a campaign pins, or nothing when this runner does not implement that version. */
export function approverPolicy(version: string): ApproverPolicy | undefined {
  return POLICIES.get(version);
}

/** The versions this runner implements, for a message that has to name them. */
export function approverPolicyVersions(): readonly string[] {
  return [...POLICIES.keys()];
}
