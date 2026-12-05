"use client";

import { useState } from "react";
import {
  Badge,
  Button,
  Field,
  SelectInput,
  TextArea,
  TextInput,
} from "@/components/ui";
import {
  DEFAULT_INTERVIEW_QUESTIONS,
  INTERVIEW_PLAN_GUIDANCE,
} from "@/lib/validation/interviews";
import { displayDate, validationErrorMessage, validationRequest } from "./api";
import { InterviewObservationForm } from "./interview-observation-form";

type Plan = {
  id: string;
  version_number: number;
  questions: Array<{ prompt: string; followUp?: string }>;
};
type Participant = {
  id: string;
  experiment_id?: string;
  identity_mode: string;
  pseudonymous_reference?: string;
  status: string;
  consent_mode?: string | null;
  consent_purpose?: string | null;
  consent_captured_at?: string | null;
};
type Session = {
  id: string;
  participant_id: string;
  interview_plan_version_id: string;
  status: "draft" | "in_progress" | "completed" | "cancelled";
  participant_relevance: string;
  created_at: string;
};
export type InterviewObservation = {
  id: string;
  experiment_version_id: string;
  interview_session_id: string | null;
  participant_id: string | null;
  hypothesis_version_id: string;
  origin: string;
  source_type: string;
  collected_by: string;
  observed_at: string;
  collected_at: string;
  statement_kind: string | null;
  category: string | null;
  content: string | null;
  question_attribution: { planVersionId: string; position: number } | null;
};
export type InterviewClassification = {
  id: string;
  observation_id: string;
  polarity: string;
  classification_source: string;
  authority_status: string;
  rationale: string | null;
  classified_at: string;
  supersedes_classification_id: string | null;
};
type Feedback = { tone: "success" | "error"; message: string };

function ActionFeedback({ feedback }: { feedback?: Feedback }) {
  if (!feedback) return null;
  return (
    <p
      role={feedback.tone === "error" ? "alert" : "status"}
      className={
        feedback.tone === "error"
          ? "text-sm text-rose-200"
          : "text-sm text-emerald-200"
      }
    >
      {feedback.message}
    </p>
  );
}

export function CustomerInterviewWorkspace({
  experimentId,
  versionId,
  lifecycle,
  targetAudience,
  plans,
  participants,
  sessions,
  observations,
  classifications,
  onChange,
  suggestedQuestions,
  onSuggestionsDone,
}: {
  experimentId: string;
  versionId: string;
  lifecycle: string;
  targetAudience: string[];
  plans: Plan[];
  participants: Participant[];
  sessions: Session[];
  observations: InterviewObservation[];
  classifications: InterviewClassification[];
  onChange: () => Promise<void>;
  suggestedQuestions?: Array<{ prompt: string }>;
  onSuggestionsDone: () => void;
}) {
  const current = [...plans].sort(
    (a, b) => b.version_number - a.version_number,
  )[0];
  const [editing, setEditing] = useState(!current);
  const [saving, setSaving] = useState(false);
  const [questions, setQuestions] = useState(
    (
      current?.questions.map((question) => question.prompt) ??
      DEFAULT_INTERVIEW_QUESTIONS
    ).join("\n"),
  );
  const [questionsEdited, setQuestionsEdited] = useState(Boolean(current));
  const [replaceWarning, setReplaceWarning] = useState(false);
  const [alias, setAlias] = useState("");
  const [mode, setMode] = useState("experiment_pseudonymous");
  const [participantId, setParticipantId] = useState("");
  const [relevance, setRelevance] = useState("unknown_relevance");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [savedNotes, setSavedNotes] = useState<Record<string, string | null>>({});
  const [notesPending, setNotesPending] = useState<Record<string, boolean>>({});
  const [notesErrors, setNotesErrors] = useState<Record<string, string>>({});
  const classificationsByObservation = Map.groupBy(classifications, (entry) => entry.observation_id);
  const observationsBySession = Map.groupBy(observations, (entry) => entry.interview_session_id);
  const [planFeedback, setPlanFeedback] = useState<Feedback>();
  const [participantPending, setParticipantPending] = useState(false);
  const [participantFeedback, setParticipantFeedback] = useState<Feedback>();
  const [interviewPending, setInterviewPending] = useState(false);
  const [interviewFeedback, setInterviewFeedback] = useState<Feedback>();
  const [sessionPending, setSessionPending] = useState<Record<string, string>>(
    {},
  );
  const [sessionFeedback, setSessionFeedback] = useState<
    Record<string, Feedback>
  >({});

  function applySuggestions() {
    if (!suggestedQuestions) return;
    if (questionsEdited && !replaceWarning) {
      setReplaceWarning(true);
      return;
    }
    setQuestions(
      suggestedQuestions.map((question) => question.prompt).join("\n"),
    );
    setQuestionsEdited(false);
    setReplaceWarning(false);
    onSuggestionsDone();
  }

  async function savePlan() {
    if (saving) return;
    setSaving(true);
    setPlanFeedback(undefined);
    try {
      const items = questions
        .split("\n")
        .map((question) => question.trim())
        .filter(Boolean)
        .map((prompt) => ({ prompt }));
      await validationRequest("/api/validation/interview-plans", {
        method: "POST",
        body: JSON.stringify({
          experimentVersionId: versionId,
          questions: items,
          supersedesPlanVersionId: current?.id,
        }),
      });
      await onChange();
      setEditing(false);
      setPlanFeedback({ tone: "success", message: "Interview plan saved." });
    } catch (cause) {
      setPlanFeedback({
        tone: "error",
        message: validationErrorMessage(cause, "Could not save plan."),
      });
    } finally {
      setSaving(false);
    }
  }

  async function addParticipant() {
    if (participantPending) return;
    setParticipantPending(true);
    setParticipantFeedback(undefined);
    try {
      const participant = await validationRequest<{ id: string }>(
        "/api/validation/participants",
        {
          method: "POST",
          body: JSON.stringify({
            experimentId:
              mode === "experiment_pseudonymous" ? experimentId : undefined,
            identityMode: mode,
            pseudonymousReference: alias || undefined,
            consent: {
              mode: "acknowledged",
              purpose: "Private customer interview research",
            },
          }),
        },
      );
      setParticipantId(participant.id);
      setAlias("");
      await onChange();
      setParticipantFeedback({
        tone: "success",
        message: "Participant created and selected.",
      });
    } catch (cause) {
      setParticipantFeedback({
        tone: "error",
        message: validationErrorMessage(cause, "Could not add participant."),
      });
    } finally {
      setParticipantPending(false);
    }
  }

  async function createInterview() {
    if (!current || interviewPending) return;
    setInterviewPending(true);
    setInterviewFeedback(undefined);
    try {
      await validationRequest("/api/validation/interviews", {
        method: "POST",
        body: JSON.stringify({
          experimentVersionId: versionId,
          participantId,
          interviewPlanVersionId: current.id,
          participantRelevance: relevance,
        }),
      });
      await onChange();
      setInterviewFeedback({
        tone: "success",
        message: "Interview created.",
      });
    } catch (cause) {
      setInterviewFeedback({
        tone: "error",
        message: validationErrorMessage(cause, "Could not create interview."),
      });
    } finally {
      setInterviewPending(false);
    }
  }

  async function readNotes(id: string) {
    if (Object.hasOwn(savedNotes, id) || notesPending[id]) return;
    setNotesPending((pending) => ({ ...pending, [id]: true }));
    setNotesErrors((errors) => ({ ...errors, [id]: "" }));
    try {
      const result = await validationRequest<{ notes: string | null }>(`/api/validation/interviews/${id}`);
      setSavedNotes((current) => ({ ...current, [id]: result.notes }));
    } catch (cause) {
      setNotesErrors((errors) => ({ ...errors, [id]: validationErrorMessage(cause, "Could not open working notes.") }));
    } finally {
      setNotesPending((pending) => ({ ...pending, [id]: false }));
    }
  }
  async function move(session: Session, targetStatus: string) {
    if (sessionPending[session.id]) return;
    setSessionPending((pending) => ({
      ...pending,
      [session.id]: targetStatus,
    }));
    setSessionFeedback((feedback) => {
      const next = { ...feedback };
      delete next[session.id];
      return next;
    });
    try {
      const result = await validationRequest<{ notes: string | null }>(`/api/validation/interviews/${session.id}`, {
        method: "POST",
        body: JSON.stringify({
          expectedStatus: session.status,
          targetStatus,
          notes: notes[session.id]?.trim(),
        }),
      });
      await onChange();
      setSavedNotes((current) => ({ ...current, [session.id]: result.notes }));
      setNotes((drafts) => {
        const remaining = { ...drafts };
        delete remaining[session.id];
        return remaining;
      });
      const action =
        targetStatus === session.status
          ? "notes saved"
          : targetStatus === "in_progress"
          ? "started"
          : targetStatus === "completed"
            ? "completed"
            : "cancelled";
      setSessionFeedback((feedback) => ({
        ...feedback,
        [session.id]: {
          tone: "success",
          message: `Interview ${action}.`,
        },
      }));
    } catch (cause) {
      setSessionFeedback((feedback) => ({
        ...feedback,
        [session.id]: {
          tone: "error",
          message: validationErrorMessage(cause, "Could not update interview."),
        },
      }));
    } finally {
      setSessionPending((pending) => {
        const next = { ...pending };
        delete next[session.id];
        return next;
      });
    }
  }

  return (
    <div className="mt-6 space-y-5 border-t border-white/10 pt-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[.18em] text-cyan-300">
          Interview plan
        </p>
        <p className="mt-2 text-sm text-slate-400">
          Target participant: {targetAudience.join(" · ")}
        </p>
        <ul className="mt-3 grid gap-1 text-xs text-slate-400 sm:grid-cols-2">
          {INTERVIEW_PLAN_GUIDANCE.map((guidance) => (
            <li key={guidance}>• {guidance}</li>
          ))}
        </ul>
      </div>
      {editing || !current ? (
        <div className="space-y-3">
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
                <Button variant="secondary" onClick={applySuggestions}>
                  {replaceWarning
                    ? "Replace my questions"
                    : "Use AI suggested questions"}
                </Button>
                <Button variant="ghost" onClick={onSuggestionsDone}>
                  Dismiss
                </Button>
              </div>
            </div>
          )}
          <Field
            label="Primary questions"
            helper="One question per line. Keep the plan short and behavioral."
          >
            <TextArea
              rows={8}
              value={questions}
              disabled={saving}
              onChange={(event) => {
                setQuestions(event.target.value);
                setQuestionsEdited(true);
                setReplaceWarning(false);
              }}
              maxLength={6000}
            />
          </Field>
          <Button disabled={saving} onClick={savePlan}>
            {saving ? "Saving plan…" : "Save plan version"}
          </Button>
          {current && (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          )}
        </div>
      ) : (
        <div>
          <div className="flex items-center justify-between">
            <Badge tone="neutral">Plan V{current.version_number}</Badge>
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Revise plan
            </Button>
          </div>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-300">
            {current.questions.map((question, index) => (
              <li key={`${index}-${question.prompt}`}>{question.prompt}</li>
            ))}
          </ol>
        </div>
      )}
      <div aria-live="polite" aria-atomic="true">
        <ActionFeedback feedback={planFeedback} />
      </div>
      {current && ["running", "paused"].includes(lifecycle) && (
        <div className="grid gap-4 rounded-2xl bg-white/[.035] p-4 lg:grid-cols-2">
          <div className="space-y-3">
            <h4 className="font-semibold">Participant</h4>
            <Field label="Privacy mode">
              <SelectInput
                value={mode}
                disabled={participantPending}
                onChange={(event) => setMode(event.target.value)}
              >
                <option value="experiment_pseudonymous">
                  Experiment pseudonym
                </option>
                <option value="owner_pseudonymous">Owner pseudonym</option>
                <option value="identified_interview">
                  Identified with consent
                </option>
                <option value="anonymous">Anonymous</option>
              </SelectInput>
            </Field>
            <Field
              label="Optional research alias"
              helper="Do not enter contact details or sensitive data."
            >
              <TextInput
                value={alias}
                disabled={participantPending}
                onChange={(event) => setAlias(event.target.value)}
                maxLength={200}
              />
            </Field>
            <Button
              variant="secondary"
              disabled={participantPending}
              onClick={addParticipant}
            >
              {participantPending
                ? "Creating participant…"
                : "Create participant"}
            </Button>
            <div aria-live="polite" aria-atomic="true">
              <ActionFeedback feedback={participantFeedback} />
            </div>
          </div>
          <div className="space-y-3">
            <h4 className="font-semibold">New interview</h4>
            <Field label="Participant">
              <SelectInput
                value={participantId}
                disabled={interviewPending}
                onChange={(event) => setParticipantId(event.target.value)}
              >
                <option value="">Select a participant</option>
                {participants
                  .filter(
                    (participant) =>
                      !participant.experiment_id ||
                      participant.experiment_id === experimentId,
                  )
                  .map((participant) => (
                    <option key={participant.id} value={participant.id}>
                      {participant.pseudonymous_reference ||
                        participant.identity_mode.replaceAll("_", " ")}
                    </option>
                  ))}
              </SelectInput>
            </Field>
            <Field label="Research relevance">
              <SelectInput
                value={relevance}
                disabled={interviewPending}
                onChange={(event) => setRelevance(event.target.value)}
              >
                <option value="target_segment_match">
                  Target segment match
                </option>
                <option value="adjacent_segment">Adjacent segment</option>
                <option value="unknown_relevance">Unknown relevance</option>
              </SelectInput>
            </Field>
            <Button
              disabled={!participantId || interviewPending}
              onClick={createInterview}
            >
              {interviewPending ? "Creating interview…" : "Create interview"}
            </Button>
            <div aria-live="polite" aria-atomic="true">
              <ActionFeedback feedback={interviewFeedback} />
            </div>
          </div>
        </div>
      )}
      <div className="space-y-3">
        {sessions.length === 0 ? (
          <p className="text-sm text-slate-500">
            No interview sessions yet. Calls happen outside SaaSScout; this
            workspace records the research.
          </p>
        ) : (
          sessions.map((session) => {
            const pendingTarget = sessionPending[session.id];
            const plan = plans.find((item) => item.id === session.interview_plan_version_id);
            const participant = participants.find((item) => item.id === session.participant_id);
            const terminal = session.status === "completed" || session.status === "cancelled";
            return (
              <div
                key={session.id}
                className="rounded-2xl border border-white/10 p-4"
              >
                <div className="flex justify-between">
                  <Badge
                    tone={
                      session.status === "completed"
                        ? "green"
                        : session.status === "cancelled"
                          ? "red"
                          : "neutral"
                    }
                  >
                    {session.status.replaceAll("_", " ")}
                  </Badge>
                  <span className="text-xs text-slate-500">
                    {session.participant_relevance.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-300">
                  {displayDate(session.created_at)} · {plan ? `Interview plan V${plan.version_number}` : "Plan unavailable"}
                </p>
                <p className="mt-2 text-sm text-slate-400">
                  Participant record: {participant?.identity_mode.replaceAll("_", " ") ?? "unknown"}.
                  Real-world identity is unverified.
                  {participant?.status === "withdrawn" && " Withdrawn participant."}
                </p>
                <p className="mt-2 break-words text-sm text-slate-400">
                  Founder-recorded consent: {participant?.consent_mode ?? "unknown"}
                  {participant?.consent_purpose && ` · ${participant.consent_purpose}`}
                  {participant?.consent_captured_at && ` · ${displayDate(participant.consent_captured_at)}`}
                </p>
                <details className="mt-3" onToggle={(event) => {
                  if (event.currentTarget.open) void readNotes(session.id);
                }}>
                  <summary className="cursor-pointer text-sm font-medium">Private working notes</summary>
                  {notesPending[session.id] && <p role="status" className="mt-2 text-sm">Loading working notes…</p>}
                  {notesErrors[session.id] && (
                    <div className="mt-2">
                      <p role="alert" className="text-sm text-rose-200">{notesErrors[session.id]}</p>
                      <Button variant="secondary" onClick={() => void readNotes(session.id)}>Retry notes</Button>
                    </div>
                  )}
                  {Object.hasOwn(savedNotes, session.id) && (
                    terminal ? (
                      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-300">
                        {savedNotes[session.id] || "No working notes recorded."}
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        <Field label="Bounded working notes"
                          helper="Notes are private working material. They never become evidence automatically.">
                          <TextArea rows={5} maxLength={12000}
                            value={notes[session.id] ?? savedNotes[session.id] ?? ""}
                            disabled={Boolean(pendingTarget)}
                            onChange={(event) => setNotes({ ...notes, [session.id]: event.target.value })} />
                        </Field>
                        <Button variant="secondary"
                          disabled={Boolean(pendingTarget) || notes[session.id] === undefined}
                          onClick={() => move(session, session.status)}>
                          Save working notes
                        </Button>
                      </div>
                    )
                  )}
                </details>
                {!terminal && (
                  <>
                    {session.status === "in_progress" && (
                      <InterviewObservationForm
                        sessionId={session.id}
                        plan={plan}
                        onDone={onChange}
                      />
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {session.status === "draft" && (
                        <Button
                          disabled={Boolean(pendingTarget)}
                          onClick={() => move(session, "in_progress")}
                        >
                          {pendingTarget === "in_progress"
                            ? "Starting interview…"
                            : "Start interview"}
                        </Button>
                      )}
                      {session.status === "in_progress" && (
                        <Button
                          disabled={Boolean(pendingTarget)}
                          onClick={() => move(session, "completed")}
                        >
                          {pendingTarget === "completed"
                            ? "Completing interview…"
                            : "Complete interview"}
                        </Button>
                      )}
                      <Button
                        variant="destructive"
                        disabled={Boolean(pendingTarget)}
                        onClick={() => move(session, "cancelled")}
                      >
                        {pendingTarget === "cancelled"
                          ? "Cancelling interview…"
                          : "Cancel interview"}
                      </Button>
                    </div>
                  </>
                )}
                <ul className="mt-4 space-y-3">
                  {(observationsBySession.get(session.id) ?? []).map((observation) => (
                    <ObservationHistory key={observation.id} observation={observation} plan={plan}
                      history={classificationsByObservation.get(observation.id) ?? []}
                      onChange={onChange} />
                  ))}
                </ul>
                <div className="mt-3" aria-live="polite" aria-atomic="true">
                  <ActionFeedback feedback={sessionFeedback[session.id]} />
                </div>
              </div>
            );
          })
        )}
        {observations.some((item) => !sessions.some((session) => session.id === item.interview_session_id)) && (
          <section className="space-y-3">
            <h4 className="font-medium">Observations with unavailable session history</h4>
            <ul className="space-y-3">
              {observations.filter((item) => !sessions.some((session) => session.id === item.interview_session_id)).map((observation) => (
                <ObservationHistory key={observation.id} observation={observation}
                  plan={plans.find((item) => item.id === observation.question_attribution?.planVersionId)}
                  history={classificationsByObservation.get(observation.id) ?? []}
                  onChange={onChange} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function ObservationHistory({ observation, plan, history, onChange }: {
  observation: InterviewObservation;
  plan?: Plan;
  history: InterviewClassification[];
  onChange: () => Promise<void>;
}) {
  const [polarity, setPolarity] = useState("");
  const [rationale, setRationale] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const superseded = new Set(history.map((entry) => entry.supersedes_classification_id));
  const current = history.filter((entry) => !superseded.has(entry.id));
  const attribution = observation.question_attribution;
  const question = attribution && plan?.id === attribution.planVersionId
    ? plan.questions[attribution.position - 1]
    : undefined;
  const founderRecorded = observation.origin === "human_interview"
    && observation.source_type === "customer_interview" && observation.collected_by === "manual";
  const canClassify = current.length <= 1 && (current.length === 0 ||
    (current[0].classification_source === "user_supplied" && current[0].authority_status === "authoritative"));

  async function classify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await validationRequest("/api/validation/classifications", {
        method: "POST",
        body: JSON.stringify({
          observationId: observation.id,
          polarity,
          rationale: rationale.trim() || undefined,
          supersedesClassificationId: current[0]?.id,
        }),
      });
      await onChange();
      setPolarity("");
      setRationale("");
    } catch (cause) {
      setError(validationErrorMessage(cause, "Could not save classification."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="min-w-0 rounded-xl bg-white/[.04] p-3 text-sm">
      <p className="font-medium">{founderRecorded ? "Founder-recorded interview observation" : "Observation with unverified provenance"}</p>
      <p className="mt-1 text-xs text-slate-400">
        Observed {displayDate(observation.observed_at)} · Recorded {displayDate(observation.collected_at)}
        {observation.category && ` · ${observation.category.replaceAll("_", " ")}`}
      </p>
      <p className="mt-2 break-words text-slate-300">
        {attribution ? `Planned question ${attribution.position}` : "Question context unknown"}
        {question && ` · ${question.prompt}`}
      </p>
      {question?.followUp && <p className="mt-1 break-words text-xs text-slate-400">Follow-up · {question.followUp}</p>}
      {observation.content && (
        <p className="mt-2 whitespace-pre-wrap break-words text-slate-200">
          {observation.statement_kind === "direct_quote" ? "Founder-transcribed quotation" : "Recorded observation"} · {observation.content}
        </p>
      )}
      {current.length === 0 && <p className="mt-2 text-xs text-slate-400">Unclassified</p>}
      <ul className="mt-2 space-y-2">
        {history.map((entry) => (
          <li key={entry.id} className="break-words text-xs text-slate-400">
            <Badge tone={entry.polarity === "contradicting" ? "red" : "neutral"}>{entry.polarity}</Badge>
            {" "}{entry.classification_source === "user_supplied" ? "Founder interpretation" : "Historical classification"} · {displayDate(entry.classified_at)}
            {superseded.has(entry.id) ? " · Superseded" : entry.supersedes_classification_id ? " · Correction" : ""}
            {entry.rationale && <p className="mt-1 whitespace-pre-wrap">{entry.rationale}</p>}
          </li>
        ))}
      </ul>
      {canClassify && (
        <details className="mt-3">
          <summary className="cursor-pointer">{current.length ? "Correct classification" : "Classify observation"}</summary>
          <form className="mt-2 space-y-2" onSubmit={classify}>
            <SelectInput aria-label="Evidence polarity" required value={polarity} onChange={(event) => setPolarity(event.target.value)}>
              <option value="">Select a classification</option>
              {["supporting", "contradicting", "mixed", "neutral", "inconclusive"].map((value) => <option key={value}>{value}</option>)}
            </SelectInput>
            <TextArea aria-label="Classification rationale (optional)" rows={2} value={rationale}
              maxLength={4000} onChange={(event) => setRationale(event.target.value)} />
            <Button type="submit" variant="secondary" disabled={saving || !polarity}>Save classification</Button>
            {error && <p role="alert" className="text-rose-200">{error}</p>}
          </form>
        </details>
      )}
    </li>
  );
}
