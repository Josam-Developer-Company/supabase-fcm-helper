const operationTitles = {
  profile_created: "👤 Profilo creato",
  profile_updated: "✏️ Profilo aggiornato",
  project_created: "🎸 Progetto creato",
  project_deleted: "🗑️ Progetto eliminato",
  account_deleted: "🚪 Account eliminato",
} as const;

type Operation =
  & { name?: string | null }
  & (
    | {
      kind: "profile_created";
      access?: string;
      accountCreatedAt?: string;
      requestId?: string;
      total?: number | null;
      countProfiles?: () => Promise<number | null>;
    }
    | {
      kind: "profile_updated";
      previousName?: string | null;
      avatarChanged?: boolean;
    }
    | { kind: "account_deleted" }
    | {
      kind: "project_created";
      groups: number;
      invites: number;
      creator?: string | null;
    }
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

// Use only after auth.getUser has validated the same bearer token.
// A linked account's default provider may differ from this session's method.
export function profileAccessMethod(
  authorization: string,
  metadata: { provider?: string; providers?: string[] },
): string {
  const providers =
    Array.isArray(metadata.providers) && metadata.providers.length
      ? metadata.providers
      : [metadata.provider];
  let method: string | undefined;
  try {
    const payload = authorization.split(".")[1].replaceAll("-", "+").replaceAll(
      "_",
      "/",
    );
    const { amr } = JSON.parse(atob(payload));
    method = amr?.find((entry: { method: string }) =>
      [
        "password",
        "otp",
        "oauth",
        "oauth_provider",
        "id_token",
        "oidc",
        "signup",
        "magiclink",
        "recovery",
      ].includes(entry.method)
    )?.method;
  } catch {
    // Older sessions may have no usable authentication method.
  }
  if (method === "password") return "Email e password";
  if (method === "otp") return "Codice monouso";
  if (method === "magiclink" || method === "recovery") return "Link via email";
  if (method === "signup" && providers.includes("email")) return "Email";
  const social = !!method &&
    ["oauth", "oauth_provider", "id_token", "oidc"].includes(method);
  const candidates = social
    ? providers.filter((p) => p !== "email")
    : providers;
  if (candidates.length === 1) {
    if (candidates[0] === "google") return "Google";
    if (candidates[0] === "facebook") return "Facebook";
    if (candidates[0] === "email") return "Email";
  }
  return social ? "Accesso social" : "Metodo di accesso non disponibile";
}

export function formatOperationNotification(operation: Operation): string {
  const name = oneLine(operation.name ?? "", 160);
  const title = operationTitles[operation.kind];
  const details = [];
  switch (operation.kind) {
    case "profile_created":
      if (operation.access) details.push("🔐 " + escapeHtml(operation.access));
      if (operation.accountCreatedAt) {
        const date = new Date(operation.accountCreatedAt);
        if (Number.isFinite(date.getTime())) {
          const registered = date.toLocaleString("it-IT", {
            timeZone: "Europe/Rome",
            dateStyle: "short",
            timeStyle: "medium",
          });
          details.push("📅 Account creato · " + registered + " (Roma)");
        }
      }
      if (operation.total) {
        details.push("👥 Profili totali · " + operation.total);
      }
      if (operation.requestId) {
        const code = operation.requestId.slice(0, 8).toUpperCase();
        details.push("🔎 Richiesta · <code>" + escapeHtml(code) + "</code>");
      }
      break;
    case "profile_updated": {
      const before = oneLine(operation.previousName ?? "", 160);
      if (before && before !== name) {
        details.push("Nome · " + escapeHtml(before) + " → " + escapeHtml(name));
      }
      if (operation.avatarChanged) details.push("Avatar modificato");
      break;
    }
    case "project_created": {
      const creator = oneLine(operation.creator ?? "", 160);
      if (creator) {
        details.push("👤 Creato da <b>" + escapeHtml(creator) + "</b>");
      }
      details.push(
        operation.groups === 1
          ? "👥 1 gruppo"
          : "👥 " + operation.groups + " gruppi",
      );
      if (operation.invites > 0) {
        details.push(
          operation.invites === 1
            ? "✉️ 1 invito richiesto"
            : "✉️ " + operation.invites + " inviti richiesti",
        );
      }
      break;
    }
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

  return [
    `<b>${title}</b>`,
    name ? `<b>${escapeHtml(name)}</b>` : "",
    ...details,
  ].filter(Boolean).join("\n");
}

export function formatQuickFeedback(input: {
  message: string;
  senderName?: string | null;
  platform?: string;
  version?: string;
}): string {
  const senderName = oneLine(input.senderName ?? "", 160);
  const metadata = [
    oneLine(input.platform ?? "", 32),
    oneLine(input.version ?? "", 64),
  ]
    .filter(Boolean).join(" · ");
  return [
    "<b>💬 Nuovo feedback</b>",
    `<b>Da</b> ${escapeHtml(senderName || "Nome non disponibile")}`,
    escapeHtml(metadata),
    `<blockquote>${escapeHtml(input.message)}</blockquote>`,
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
  operation: Operation & { requestId: string },
): Promise<void> {
  const task = (async () => {
    if (operation.kind === "profile_created" && operation.countProfiles) {
      const total = await operation.countProfiles().catch(() => null);
      return sendTelegramNotification(
        formatOperationNotification({ ...operation, total }),
      );
    }
    return sendTelegramNotification(formatOperationNotification(operation));
  })()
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
