import { inactivityEmailHtml } from "./inactive_account_emails.ts";

const supportEmail = "info@bandcalendar.eu";

export function renderVoluntaryDeletionEmail(
  language: string,
  deletedAt: Date,
) {
  const english = language === "en";
  const date = new Intl.DateTimeFormat(english ? "en-GB" : "it-IT", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  }).format(deletedAt);
  const title = english
    ? "Your account has been deleted"
    : "Il tuo account è stato eliminato";
  const text = english
    ? "This email is the receipt for the account deletion you requested in the app."
    : "Questa email è la ricevuta della cancellazione che hai richiesto dall’app.";
  const address = {
    label: english ? "DELETION COMPLETED" : "ELIMINAZIONE COMPLETATA",
    value: english ? `${date} (Italy time)` : `${date} (ora italiana)`,
  };
  const feedbackSubject = english
    ? "Band Calendar feedback"
    : "Feedback su Band Calendar";
  const feedback = {
    question: english
      ? "Would you like to tell us why you left Band Calendar?"
      : "Ti va di dirci perché hai lasciato Band Calendar?",
    text: english
      ? "You can reply with a line or two to help us understand what to improve."
      : "Puoi rispondere con una riga: ci aiuta a capire cosa migliorare.",
    url: `mailto:${supportEmail}?subject=${
      encodeURIComponent(feedbackSubject)
    }`,
    label: english ? "Write feedback" : "Scrivi un feedback",
  };
  const helpLabel = english
    ? "If you didn’t request this deletion, contact us at"
    : "Se non hai richiesto l’eliminazione, scrivici a";
  return {
    subject: english
      ? "Your Band Calendar account has been deleted"
      : "Il tuo account Band Calendar è stato eliminato",
    htmlContent: inactivityEmailHtml({
      title,
      text,
      language,
      address,
      feedback,
      helpLabel,
    }),
    textContent: [
      title,
      text,
      `${address.label}: ${address.value}`,
      `${feedback.question}\n${feedback.text}\n${feedback.label}: ${feedback.url}`,
      english
        ? "Keep making music,\nThe Band Calendar team"
        : "Buona musica,\nIl team di Band Calendar",
      `${helpLabel} ${supportEmail}.`,
    ].join("\n\n"),
  };
}

export async function sendVoluntaryDeletionEmail(
  receipt: { email: string; userId: string; language: string; deletedAt: Date },
  config: { apiKey?: string; sender?: string },
  request: typeof fetch = fetch,
) {
  if (!config.apiKey || !config.sender) {
    throw new Error("Missing deletion email configuration");
  }
  const response = await request("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": config.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { name: "Band Calendar", email: config.sender },
      to: [{ email: receipt.email, removeTrackingPixel: true }],
      replyTo: { name: "Band Calendar", email: supportEmail },
      ...renderVoluntaryDeletionEmail(receipt.language, receipt.deletedAt),
      tags: ["voluntary_account_deletion"],
      headers: { IdempotencyKey: receipt.userId },
    }),
    signal: AbortSignal.timeout(8000),
  });
  // An ambiguous provider response can still mean the email was accepted.
  await response.body?.cancel();
  if (!response.ok) throw new Error("Deletion email delivery failed");
}
