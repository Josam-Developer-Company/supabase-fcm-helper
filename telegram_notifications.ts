const operationTitles = {
  profile_created: "👤 Profilo creato",
  profile_updated: "✏️ Profilo aggiornato",
  project_created: "🎵 Progetto creato",
  project_deleted: "🗑️ Progetto eliminato",
  account_deleted: "🚪 Account eliminato",
} as const;

type Operation =
  & { requestId: string; name?: string | null }
  & (
    | { kind: "profile_created" | "profile_updated" | "account_deleted" }
    | { kind: "project_created"; groups: number; invites: number }
    | { kind: "project_deleted"; emails: number }
  );

declare const EdgeRuntime: { waitUntil(task: Promise<void>): void };

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(
    ">",
    "&gt;",
  );
}

function oneLine(text: string, limit: number): string {
  return Array.from(text.replace(/\s+/gu, " ").trim()).slice(0, limit).join("");
}

function reference(prefix: string, requestId: string): string {
  return `Rif. ${prefix}-${
    requestId.replaceAll("-", "").slice(0, 12).toUpperCase()
  }`;
}

export function formatOperationNotification(operation: Operation): string {
  const name = oneLine(operation.name ?? "", 160);
  const title = operationTitles[operation.kind];
  const details = [];
  switch (operation.kind) {
    case "project_created":
      details.push(
        operation.groups === 1 ? "1 gruppo" : `${operation.groups} gruppi`,
      );
      details.push(
        operation.invites === 1
          ? "1 invito richiesto"
          : `${operation.invites} inviti richiesti`,
      );
      break;
    case "project_deleted":
      details.push(
        operation.emails === 1
          ? "1 email inviata"
          : `${operation.emails} email inviate`,
      );
      break;
    case "account_deleted":
      details.push("Cancellazione volontaria");
      break;
  }
  details.push(reference("OP", operation.requestId));

  return [
    `<b>${title}</b>`,
    name ? `<b>${escapeHtml(name)}</b>` : "",
    details.join(" · "),
  ].filter(Boolean).join("\n");
}

export function formatQuickFeedback(input: {
  requestId: string;
  message: string;
  platform?: string;
  version?: string;
}): string {
  const metadata = [
    oneLine(input.platform ?? "", 32),
    oneLine(input.version ?? "", 64),
  ]
    .filter(Boolean).join(" · ");
  return [
    "<b>💬 Nuovo feedback</b>",
    escapeHtml(metadata),
    `<blockquote>${escapeHtml(input.message)}</blockquote>`,
    reference("FB", input.requestId),
  ].filter(Boolean).join("\n");
}

export async function sendTelegramNotification(text: string): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN")?.trim();
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID")?.trim();
  if (!token || !chatId) throw new Error("Telegram is not configured");

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      },
    );
    const result = await response.json();
    if (response.ok && result?.ok === true) return;
  } catch {
    // Network errors may include the URL, which contains the token.
  }
  throw new Error("Telegram delivery failed");
}

export async function notifyTelegramOperation(
  operation: Operation,
): Promise<void> {
  const task = sendTelegramNotification(formatOperationNotification(operation))
    .catch(() => {
      console.warn(
        "Telegram operation notification failed",
        operation.kind,
        operation.requestId,
      );
    });
  if (typeof EdgeRuntime !== "undefined") {
    EdgeRuntime.waitUntil(task);
  } else {
    await task;
  }
}
