"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Button,
  Field,
  TextArea,
  TextInput,
  SelectInput,
} from "@/components/ui";
import {
  BackLink,
  ContextNotice,
  ValidationPage,
  card,
} from "@/components/validation/validation-shell";
import { validationRequest } from "@/components/validation/api";
import {
  findValidationMethod,
  methodAvailable,
} from "@/components/validation/methods";
import { useValidationCapabilities } from "@/components/validation/release-capabilities";
const origins = [
  "saved_idea",
  "opportunity",
  "discover",
  "scan",
  "weekly",
] as const;
export default function NewValidation() {
  const router = useRouter();
  const query = useSearchParams();
  const capabilities = useValidationCapabilities();
  const chosen = findValidationMethod(query.get("method"));
  const selected =
    chosen && methodAvailable(chosen, capabilities) ? chosen : undefined;
  const seeded = query.get("sourceType");
  const sourceSeeded = origins.includes(seeded as never);
  const [mode, setMode] = useState<"user" | "source">(
    sourceSeeded ? "source" : "user",
  );
  const [draftLabel, setLabel] = useState<string | undefined>();
  const [draftDescription, setDescription] = useState<string | undefined>();
  const [sourceContext, setSourceContext] = useState<{ label: string; description: string }>();
  const [sourceError, setSourceError] = useState("");
  const [origin, setOrigin] = useState<(typeof origins)[number]>(
    sourceSeeded ? (seeded as (typeof origins)[number]) : "saved_idea",
  );
  const [sourceId, setSourceId] = useState(query.get("sourceId") || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const seededId = query.get("sourceId");
  const useSeed = mode === "source" && origin === seeded && sourceId === seededId;
  const label = draftLabel ?? (useSeed ? sourceContext?.label : undefined) ?? "";
  const description = draftDescription ?? (useSeed ? sourceContext?.description : undefined) ?? "";

  useEffect(() => {
    if (!sourceSeeded || !seeded || !seededId) return;
    const controller = new AbortController();
    const parameters = new URLSearchParams({ type: seeded, id: seededId });
    validationRequest<{ label: string; description: string }>(
      `/api/validation/sources?${parameters}`, { signal: controller.signal },
    ).then((context) => {
      if (!controller.signal.aborted) setSourceContext(context);
    }).catch(() => {
      if (!controller.signal.aborted) setSourceError("The source could not be loaded. Check that the reference is available to your account.");
    });
    return () => controller.abort();
  }, [sourceSeeded, seeded, seededId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const contextSnapshot = {
      ...(description.trim() ? { description: description.trim() } : {}),
      label: label.trim(),
    };
    const body =
      mode === "user"
        ? { creationOrigin: "user_entered", label, contextSnapshot }
        : {
            creationOrigin: origin,
            label,
            contextSnapshot,
            provenance: {
              sourceType: origin,
              sourceRowId: sourceId,
              contextSnapshot,
            },
          };
    try {
      const result = await validationRequest<
        { subject: { id: string } } | { id: string }
      >("/api/validation/subjects", {
        method: "POST",
        body: JSON.stringify(body),
      });
      router.push(
        `/validation/${"subject" in result ? result.subject.id : result.id}${selected ? `?method=${selected.family}` : ""}`,
      );
    } catch (err) {
      setError(
        err instanceof Error && err.message !== "auth"
          ? err.message
          : "Please sign in again to continue.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <ValidationPage>
      <BackLink />
      <div className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[.2em] text-violet-300">
          New study
        </p>
        <h1 className="mt-3 text-4xl font-bold">
          What idea do you want to test?
        </h1>
        <p className="mt-3 text-slate-400">
          Create a study for your idea. Next, define a testable hypothesis and
          prepare your experiment.
        </p>
        {selected && (
          <p role="status" className="mt-4 text-cyan-200">
            Selected method: {selected.label}. You can change it before creating
            the experiment.
          </p>
        )}
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <button
            aria-pressed={mode === "user"}
            onClick={() => setMode("user")}
            className={`${card} text-left ${mode === "user" ? "border-violet-400/50 ring-1 ring-violet-400/30" : ""}`}
          >
            <strong>Enter my own idea</strong>
            <p className="mt-2 text-sm text-slate-400">
              Start independently with your own context.
            </p>
          </button>
          <button
            aria-pressed={mode === "source"}
            onClick={() => setMode("source")}
            className={`${card} text-left ${mode === "source" ? "border-cyan-400/50 ring-1 ring-cyan-400/30" : ""}`}
          >
            <strong>Use SaaSScout context</strong>
            <p className="mt-2 text-sm text-slate-400">
              Use your research or a published Weekly opportunity.
            </p>
          </button>
        </div>
        {mode === "source" && (
          <div className="mt-5">
            <ContextNotice>
              The selected item provides context from SaaSScout. It is not
              real-world validation evidence and will never be counted as an
              observation.
            </ContextNotice>
          </div>
        )}
        <form onSubmit={submit} className={`${card} mt-6 grid gap-5`}>
          <Field label="Idea / validation label">
            <TextInput
              required
              maxLength={200}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Automated reconciliation for boutique agencies"
            />
          </Field>
          <Field label="Context description (optional)">
            <TextArea
              maxLength={4000}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What should remain in view while testing this idea?"
            />
          </Field>
          {mode === "source" && (
            <>
              <Field label="SaaSScout source">
                <SelectInput
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value as typeof origin)}
                >
                  {origins.map((x) => (
                    <option key={x} value={x}>
                      {x.replaceAll("_", " ")}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field
                label="Source reference"
                helper="Enter an owned research reference or a published Weekly opportunity reference."
              >
                <TextInput
                  required
                  value={sourceId}
                  onChange={(e) => setSourceId(e.target.value)}
                  placeholder="Source item ID"
                />
              </Field>
            </>
          )}
          {(error || (useSeed && sourceError)) && (
            <p
              role="alert"
              className="rounded-xl border border-rose-400/20 bg-rose-400/10 p-3 text-sm text-rose-200"
            >
              {error || sourceError}
            </p>
          )}
          <div>
            <Button type="submit" disabled={saving}>
              {saving ? "Creating…" : "Create validation"}
            </Button>
          </div>
        </form>
      </div>
    </ValidationPage>
  );
}
