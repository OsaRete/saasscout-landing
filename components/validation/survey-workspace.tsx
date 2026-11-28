"use client";
import { PublicationExpiration } from "./publication-expiration";
import { useValidationCapabilities } from "./release-capabilities";
import { useEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  Field,
  SelectInput,
  TextArea,
  TextInput,
} from "@/components/ui";
import { validationErrorMessage, validationRequest } from "./api";
import { card } from "./validation-shell";
import { SURVEY_RESULT_PAGE_SIZE, type SurveyQuestionnaireResults } from "@/lib/validation/surveys";
import type { SurveyQuestion as Q } from "@/lib/validation/types";

type Plan = {
  id: string;
  experiment_version_id: string;
  version_number: number;
  title: string;
  purpose: string;
  questions: Q[];
};
type Pub = {
  id: string;
  survey_plan_version_id: string;
  state: "published" | "revoked";
  expires_at: string;
};
type SuggestedQuestion = Q & { options: string[] };
const isChoice = (type: Q["type"]) =>
  type === "single_choice" || type === "multiple_choice";
const choiceKey = (option: string) =>
  option.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
function choiceError(question: Q): string {
  if (!isChoice(question.type)) return "";
  const options = question.options || [];
  if (options.length < 2 || options.some((option) => !option.trim()))
    return "Add at least two complete choices before saving this survey.";
  if (new Set(options.map(choiceKey)).size !== options.length)
    return "Each choice must be distinct.";
  return "";
}
export function SurveyWorkspace({
  versionId,
  lifecycle,
  plans,
  publications,
  onChange,
  suggestedQuestions,
  onSuggestionsDone,
}: {
  versionId: string;
  lifecycle: string;
  plans: Plan[];
  publications: Pub[];
  onChange: () => Promise<unknown> | void;
  suggestedQuestions?: SuggestedQuestion[];
  onSuggestionsDone: () => void;
}) {
  const capabilities = useValidationCapabilities();
  const versions = [...plans].sort((a, b) => b.version_number - a.version_number);
  const current = versions[0];
  const publication = publications.find((p) => p.state === "published"),
    [editing, setEditing] = useState(!current),
    [title, setTitle] = useState(current?.title || ""),
    [purpose, setPurpose] = useState(current?.purpose || ""),
    [questions, setQuestions] = useState<Q[]>(current?.questions || []),
    [questionsEdited, setQuestionsEdited] = useState(Boolean(current)),
    [replaceWarning, setReplaceWarning] = useState(false),
    [link, setLink] = useState(""),
    [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">(
      "idle",
    ),
    [error, setError] = useState(""),
    [questionErrors, setQuestionErrors] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    copyReset = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [publicationPending, setPublicationPending] = useState(false);
  const [publicationError, setPublicationError] = useState("");
  const canAuthor = lifecycle !== "completed" && lifecycle !== "cancelled";
  useEffect(
    () => () => {
      if (copyReset.current) clearTimeout(copyReset.current);
    },
    [],
  );
  function add() {
    if (questions.length < 15) {
      setQuestionsEdited(true);
      setQuestions((q) => [
        ...q,
        {
          questionRef: crypto.randomUUID().replaceAll("-", "_"),
          prompt: "",
          type: "short_text",
          required: false,
        },
      ]);
    }
  }
  function applySuggestions() {
    if (!suggestedQuestions) return;
    if (questionsEdited && !replaceWarning) {
      setReplaceWarning(true);
      return;
    }
    setQuestions(
      suggestedQuestions.map((question) => ({
        ...question,
        options: isChoice(question.type) ? [...question.options] : undefined,
      })),
    );
    setQuestionErrors({});
    setQuestionsEdited(false);
    setReplaceWarning(false);
    onSuggestionsDone();
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const nextQuestionErrors = Object.fromEntries(
      questions
        .map((question) => [question.questionRef, choiceError(question)])
        .filter(([, message]) => message),
    );
    setQuestionErrors(nextQuestionErrors);
    if (Object.keys(nextQuestionErrors).length) return;
    setBusy(true);
    try {
      await validationRequest("/api/validation/survey-plans", {
        method: "POST",
        body: JSON.stringify({
          experimentVersionId: versionId,
          title,
          purpose,
          questions,
          supersedesSurveyPlanVersionId: current?.id,
        }),
      });
      await onChange();
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save plan.");
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!current || publicationPending) return;
    setPublicationError("");
    setPublicationPending(true);
    try {
      const result = await validationRequest<{ publicPath: string }>(
        "/api/validation/survey-publications",
        {
          method: "POST",
          body: JSON.stringify({ surveyPlanVersionId: current.id }),
        },
      );
      setLink(`${location.origin}${result.publicPath}`);
      setCopyStatus("idle");
      await onChange();
    } catch (cause) {
      setPublicationError(validationErrorMessage(cause, "Could not publish the survey."));
    } finally {
      setPublicationPending(false);
    }
  }
  async function copyLink() {
    if (!link) return;
    if (copyReset.current) clearTimeout(copyReset.current);
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(link);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
    copyReset.current = setTimeout(() => setCopyStatus("idle"), 2500);
  }
  async function revoke() {
    if (!publication || publicationPending) return;
    setPublicationError("");
    setPublicationPending(true);
    try {
      await validationRequest(
        `/api/validation/survey-publications/${publication.id}/revoke`,
        { method: "POST" },
      );
      setLink("");
      setCopyStatus("idle");
      await onChange();
    } catch (cause) {
      setPublicationError(validationErrorMessage(cause, "Could not revoke the link."));
    } finally {
      setPublicationPending(false);
    }
  }
  return (
    <div className="mt-6 space-y-5 border-t border-white/10 pt-6">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Survey plan</p>
          <p className="mt-1 text-xs text-slate-400">
            Keep it short: 5–10 high-value questions. Changing it creates an
            immutable version.
          </p>
        </div>
        {current && !editing && canAuthor && (
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Create new version
          </Button>
        )}
      </div>
      {editing && canAuthor ? (
        <form
          onSubmit={save}
          className="space-y-4 rounded-xl bg-white/[.035] p-4"
        >
          {suggestedQuestions && (
            <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/[.06] p-3">
              <p className="text-sm font-medium text-cyan-200">
                AI suggested questions available
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Applying only changes this editable draft. Review it before
                saving an immutable plan.
              </p>
              {replaceWarning && (
                <p role="alert" className="mt-2 text-xs text-amber-200">
                  This will replace your edited question draft. Select replace
                  to confirm.
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={applySuggestions}
                >
                  {replaceWarning
                    ? "Replace my questions"
                    : "Use AI suggested questions"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={onSuggestionsDone}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          )}
          <Field label="Participant-facing title">
            <TextInput
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Research purpose">
            <TextArea
              required
              maxLength={1000}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
            />
          </Field>
          {questions.map((q, i) => (
            <div
              key={q.questionRef}
              className="grid gap-3 rounded-xl border border-white/10 p-3"
            >
              <Field label={`Question ${i + 1}`}>
                <TextInput
                  required
                  maxLength={500}
                  value={q.prompt}
                  onChange={(e) => (
                    setQuestionsEdited(true),
                    setQuestions((old) =>
                      old.map((x) =>
                        x === q ? { ...x, prompt: e.target.value } : x,
                      ),
                    )
                  )}
                />
              </Field>
              <SelectInput
                aria-label={`Question ${i + 1} type`}
                value={q.type}
                onChange={(e) =>
                  setQuestions((old) =>
                    old.map((x) =>
                      x === q
                        ? {
                            ...x,
                            type: e.target.value as Q["type"],
                            options: e.target.value.includes("choice")
                              ? x.options || ["", ""]
                              : undefined,
                          }
                        : x,
                    ),
                  )
                }
              >
                <option value="single_choice">Single choice</option>
                <option value="multiple_choice">Multiple choice</option>
                <option value="short_text">Short text</option>
                <option value="long_text">Long text</option>
                <option value="number">Number</option>
              </SelectInput>
              {q.type === "number" && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {(["min", "max"] as const).map((bound) => (
                    <Field key={bound} label={`Question ${i + 1} ${bound === "min" ? "minimum" : "maximum"} (optional)`}>
                      <TextInput type="number" step="any" value={q[bound] ?? ""}
                        onChange={(event) => {
                          const value = event.target.valueAsNumber;
                          setQuestions((old) => old.map((item) =>
                            item === q ? { ...item, [bound]: Number.isFinite(value) ? value : undefined } : item,
                          ));
                        }} />
                    </Field>
                  ))}
                </div>
              )}
              {q.options && (
                <div>
                  <p className="text-sm font-medium">Options</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Enter 2–12 distinct choices.
                  </p>
                  <div className="mt-2 space-y-2">
                    {q.options.map((option, optionIndex) => (
                      <div key={optionIndex} className="flex gap-2">
                        <TextInput
                          aria-label={`Question ${i + 1} option ${optionIndex + 1}`}
                          maxLength={200}
                          value={option}
                          placeholder={`Option ${optionIndex + 1}`}
                          onChange={(e) =>
                            setQuestions((old) =>
                              old.map((x) =>
                                x === q
                                  ? {
                                      ...x,
                                      options: x.options?.map((value, index) =>
                                        index === optionIndex
                                          ? e.target.value
                                          : value,
                                      ),
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            setQuestions((old) =>
                              old.map((x) =>
                                x === q
                                  ? {
                                      ...x,
                                      options: x.options?.filter(
                                        (_, index) => index !== optionIndex,
                                      ),
                                    }
                                  : x,
                              ),
                            )
                          }
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                  {q.options.length < 12 && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        setQuestions((old) =>
                          old.map((x) =>
                            x === q
                              ? { ...x, options: [...(x.options || []), ""] }
                              : x,
                          ),
                        )
                      }
                    >
                      Add choice
                    </Button>
                  )}
                  {questionErrors[q.questionRef] && (
                    <p role="alert" className="mt-2 text-sm text-rose-200">
                      {questionErrors[q.questionRef]}
                    </p>
                  )}
                </div>
              )}
              <label className="text-sm">
                <input
                  type="checkbox"
                  checked={q.required}
                  onChange={(e) =>
                    setQuestions((old) =>
                      old.map((x) =>
                        x === q ? { ...x, required: e.target.checked } : x,
                      ),
                    )
                  }
                />{" "}
                Required
              </label>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setQuestionsEdited(true);
                  setQuestions((old) => old.filter((item) => item !== q));
                }}
              >
                Remove question
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={add}
              disabled={questions.length >= 15}
            >
              Add question
            </Button>
            <Button type="submit" disabled={busy || !questions.length}>
              {busy ? "Saving…" : "Save immutable plan"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-rose-200">
              {error}
            </p>
          )}
        </form>
      ) : (
        current && (
          <div className="rounded-xl bg-white/[.035] p-4">
            <Badge>Plan V{current.version_number}</Badge>
            <p className="mt-3 font-semibold">{current.title}</p>
            <p className="mt-1 break-words text-sm text-slate-400">{current.purpose}</p>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">Preview questionnaire</summary>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-slate-300">
                {current.questions.map((question) => (
                  <li key={question.questionRef} className="break-words">
                    {question.prompt} · {question.type.replaceAll("_", " ")} · {question.required ? "Required" : "Optional"}
                    {question.options && <p className="text-xs text-slate-400">{question.options.join(" · ")}</p>}
                    {question.min !== undefined && <p className="text-xs text-slate-400">Minimum {question.min}</p>}
                    {question.max !== undefined && <p className="text-xs text-slate-400">Maximum {question.max}</p>}
                  </li>
                ))}
              </ol>
            </details>
          </div>
        )
      )}
      <div className={`${card} !bg-white/[.025]`}>
        <p className="font-semibold">Publication</p>
        <p className="mt-2 text-sm text-slate-400">
          {publication ? `Issued for questionnaire V${versions.find((plan) => plan.id === publication.survey_plan_version_id)?.version_number ?? "unknown"}` : "Unpublished or closed"}
        </p>
        {publication && <PublicationExpiration expiresAt={publication.expires_at} />}
        {!capabilities.publicSurveyParticipation && <p className="mt-2 text-sm text-slate-400">Public collection is disabled.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {capabilities.publicSurveyParticipation && current?.experiment_version_id === versionId && lifecycle === "running" && (
            <Button onClick={publish} disabled={publicationPending}>
              {publication ? "Replace public link" : "Publish public link"}
            </Button>
          )}
          {publication && (
            <Button variant="destructive" onClick={revoke} disabled={publicationPending}>
              Revoke link
            </Button>
          )}
        </div>
        {publication && capabilities.publicSurveyParticipation && (
          <p className="mt-2 text-xs text-slate-400">
            Replacing the link closes the previous link. Its responses stay with their original questionnaire.
          </p>
        )}
        {publicationError && <p role="alert" className="mt-2 text-sm text-rose-200">{publicationError}</p>}
        {link && (
          <div className="mt-3">
            <label
              className="text-xs text-slate-400"
              htmlFor={`survey-link-${versionId}`}
            >
              Shareable public URL
            </label>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row">
              <input
                id={`survey-link-${versionId}`}
                readOnly
                value={link}
                className="min-w-0 flex-1 rounded-lg bg-black/30 p-2 text-xs"
              />
              <Button
                variant="secondary"
                onClick={copyLink}
                aria-label="Copy shareable public Survey link"
              >
                {copyStatus === "copied" ? "Copied" : "Copy link"}
              </Button>
            </div>
            {copyStatus === "failed" && (
              <p role="status" className="mt-2 text-xs text-rose-200">
                Could not copy. Select the URL and copy it manually.
              </p>
            )}
          </div>
        )}
      </div>
      {current && <SurveyResults versions={versions} />}
    </div>
  );
}

function SurveyResults({ versions }: { versions: Plan[] }) {
  const [selectedId, setSelectedId] = useState("");
  const plan = versions.find((version) => version.id === selectedId) ?? versions[0];
  return (
    <section aria-label="Questionnaire results" className="space-y-3">
      <h4 className="font-semibold">Responses by questionnaire</h4>
      <Field label="Questionnaire version">
        <SelectInput value={plan.id} onChange={(event) => setSelectedId(event.target.value)}>
          {versions.map((version) => (
            <option key={version.id} value={version.id}>V{version.version_number} · {version.title}</option>
          ))}
        </SelectInput>
      </Field>
      <QuestionnaireResults key={plan.id} plan={plan} />
    </section>
  );
}

function QuestionnaireResults({ plan }: { plan: Plan }) {
  const [offset, setOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; data?: SurveyQuestionnaireResults } | null>(null);
  const requestKey = `${offset}:${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    validationRequest<SurveyQuestionnaireResults>(
      `/api/validation/survey-plans/${plan.id}/results?offset=${offset}`,
      { signal: controller.signal },
    ).then((data) => {
      if (!controller.signal.aborted) setState({ key: requestKey, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ key: requestKey });
    });
    return () => controller.abort();
  }, [plan.id, offset, requestKey]);

  if (state?.key !== requestKey) return <p role="status">Loading questionnaire results…</p>;
  if (!state.data) return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert">Could not load questionnaire results.</p>
      <Button variant="secondary" onClick={() => setAttempt((value) => value + 1)}>Retry results</Button>
    </div>
  );
  const { submissionCount, questions } = state.data;
  const hasNextPage = questions.some((result) => result.values.length > 0 && result.answered > offset + SURVEY_RESULT_PAGE_SIZE);
  return (
    <>
      <p className="text-sm font-medium">{submissionCount} accepted {submissionCount === 1 ? "submission" : "submissions"}</p>
      <p className="text-sm text-slate-400">
        Participant-submitted responses. Identity and respondent uniqueness are unverified and this sample may be self-selected.
      </p>
      <p className="text-sm text-slate-300">
        {submissionCount === 0
          ? "Share the questionnaire with your target audience to collect the first responses."
          : "Use these answers to choose a behavior or disagreement to investigate in a follow-up interview."}
      </p>
      {plan.questions.map((question) => {
        const result = questions.find((item) => item.questionRef === question.questionRef);
        if (!result) return null;
        return (
          <section key={question.questionRef} className="min-w-0 rounded-xl bg-white/[.035] p-3">
            <h5 className="break-words text-sm font-medium">{question.prompt}</h5>
            <p className="mt-1 text-xs text-slate-400">
              {result.answered} of {submissionCount} submissions answered · {submissionCount - result.answered} unanswered
            </p>
            {isChoice(question.type) && (
              <ul className="mt-2 space-y-1 text-sm text-slate-300">
                {result.choices.map(({ value, count }) => (
                  <li key={value} className="break-words">{value} · {count} of {result.answered} answered</li>
                ))}
              </ul>
            )}
            {result.numbers?.mean != null && (
              <p className="mt-2 text-sm text-slate-300">
                Mean {new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(result.numbers.mean)}
                {" · "}Range {result.numbers.min} to {result.numbers.max}
              </p>
            )}
            {result.values.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-200">
                {result.values.map((value, i) => <li key={i} className="whitespace-pre-wrap break-words">{value}</li>)}
              </ul>
            )}
          </section>
        );
      })}
      {(offset > 0 || hasNextPage) && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={offset === 0} onClick={() => setOffset(offset - SURVEY_RESULT_PAGE_SIZE)}>Newer answers</Button>
          <Button variant="secondary" disabled={!hasNextPage} onClick={() => setOffset(offset + SURVEY_RESULT_PAGE_SIZE)}>Older answers</Button>
        </div>
      )}
    </>
  );
}
