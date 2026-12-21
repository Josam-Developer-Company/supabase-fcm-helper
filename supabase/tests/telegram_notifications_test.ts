import { assertEquals, assertMatch } from "jsr:@std/assert@1";
import { formatOperationNotification } from "../functions/_shared/telegram_notifications.ts";

Deno.test("Telegram uses the mockup titles, names, counts without references", () => {
  const name = "Band <Live> & Co.";
  const cases = [
    [{ kind: "profile_created" }, "👤 Profilo creato", ""],
    [{ kind: "profile_updated" }, "✏️ Profilo aggiornato", ""],
    [
      { kind: "project_created", groups: 1, invites: 3 },
      "🎵 Progetto creato",
      "1 gruppo · 3 inviti richiesti",
    ],
    [
      { kind: "project_deleted", emails: 2 },
      "🗑️ Progetto eliminato",
      "2 email inviate",
    ],
    [
      { kind: "account_deleted" },
      "🚪 Account eliminato",
      "Cancellazione volontaria",
    ],
  ] as const;

  for (const [operation, title, detail] of cases) {
    assertEquals(
      formatOperationNotification({ ...operation, name }),
      [`<b>${title}</b>`, "<b>Band &lt;Live&gt; &amp; Co.</b>", detail]
        .filter(Boolean).join("\n"),
    );
  }
});

Deno.test("quick feedback authenticates, validates and waits for Telegram", async () => {
  type Handler = (request: Request) => Promise<Response>;
  let handle!: Handler;
  const originalServe = Deno.serve;
  const originalFetch = globalThis.fetch;
  const env = {
    SUPABASE_URL: "https://supabase.example.test",
    API_PUBLISHABLE_KEY: "test-key",
    TELEGRAM_BOT_TOKEN: "123:test-token",
    TELEGRAM_CHAT_ID: "-123",
  };
  const previous = Object.keys(env).map((key) =>
    [key, Deno.env.get(key)] as const
  );
  const telegramMessages: Array<Record<string, unknown>> = [];
  let telegramOk = true;

  try {
    for (const [key, value] of Object.entries(env)) Deno.env.set(key, value);
    Deno.serve = ((handler: Handler) => {
      handle = handler;
    }) as unknown as typeof Deno.serve;
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      if (request.url === `${env.SUPABASE_URL}/auth/v1/user`) {
        return request.headers.get("authorization") === "Bearer valid"
          ? Response.json({ id: "test-user", email: "private@example.test" })
          : Response.json({ message: "Invalid session" }, { status: 401 });
      }
      assertEquals(
        request.url,
        "https://api.telegram.org/bot123:test-token/sendMessage",
      );
      assertEquals(request.method, "POST");
      telegramMessages.push(await request.json());
      return Response.json({ ok: telegramOk });
    };

    await import("../functions/send-quick-feedback/index.ts");
    const submit = (body: unknown, jwt?: string) =>
      handle(
        new Request("https://edge.example.test", {
          method: "POST",
          headers: jwt ? { Authorization: `Bearer ${jwt}` } : {},
          body: JSON.stringify(body),
        }),
      );

    assertEquals((await submit({ message: "Feedback" })).status, 401);
    assertEquals(
      (await submit({ message: "Feedback" }, "invalid")).status,
      401,
    );
    assertEquals((await submit({ message: " " }, "valid")).status, 400);
    assertEquals(
      (await submit({ message: "x".repeat(3501) }, "valid")).status,
      400,
    );
    assertEquals(telegramMessages.length, 0);

    const sent = await submit({
      message: " Più prove <live> & date ",
      platform: "Android",
      version: "1.15.4 (1154)",
      chat_id: "untrusted",
    }, "valid");
    assertEquals(sent.status, 200);
    assertEquals(await sent.json(), { sent: true });
    assertEquals(telegramMessages.length, 1);
    const [payload] = telegramMessages;
    assertEquals(payload.chat_id, env.TELEGRAM_CHAT_ID);
    assertEquals(payload.parse_mode, "HTML");
    assertMatch(
      String(payload.text),
      /^<b>💬 Nuovo feedback<\/b>\nAndroid · 1\.15\.4 \(1154\)\n<blockquote>Più prove &lt;live&gt; &amp; date<\/blockquote>$/u,
    );

    telegramOk = false;
    assertEquals(
      (await submit({ message: "Altro feedback" }, "valid")).status,
      503,
    );
    assertEquals(telegramMessages.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    Deno.serve = originalServe;
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
