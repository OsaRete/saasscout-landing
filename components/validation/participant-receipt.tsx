import { ParticipantPrivacyLink } from "./participant-privacy-link";

export function ParticipantReceipt({ code }: { code: string }) {
  return (
    <section className="mt-5 space-y-2 text-sm">
      <h3 className="font-semibold">Private submission receipt</h3>
      <p>
        Save this receipt before closing the page. Share it only with SaaSScout
        support if you need access to, a correction of, or removal of this submission.
      </p>
      <code className="block select-all break-all rounded border border-current/20 p-2">{code}</code>
      <ParticipantPrivacyLink />
    </section>
  );
}
