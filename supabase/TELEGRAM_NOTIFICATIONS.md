# Notifiche Telegram

Il bot invia un messaggio per ogni creazione o aggiornamento del profilo, creazione o eliminazione di un progetto, cancellazione volontaria dell’account e invio di feedback rapido. Quando disponibile, il nome visualizzato dell’account viene letto dal profilo prima della cancellazione. Il feedback contiene il testo inserito, la piattaforma e la versione, quando disponibili. L’app non aggiunge email, ID utente o ID progetto al messaggio.

## Attivazione

1. Crea un bot con [BotFather](https://t.me/BotFather) e abilitalo a scrivere nella chat privata del team.
2. Imposta i secret `TELEGRAM_BOT_TOKEN` e `TELEGRAM_CHAT_ID` in Supabase. Il token va conservato nei secret delle Edge Functions.
3. Pubblica `supabase/functions/_shared/telegram_notifications.ts` come `telegram_notifications.ts` alla radice di `Josam-Developer-Company/supabase-fcm-helper`. Le funzioni distribuite importano l’helper da esm.sh. Per ogni modifica all’helper condiviso, pubblica la versione aggiornata e verifica che esm.sh la serva prima di ridistribuire tutte e cinque le funzioni.
4. Distribuisci `save-user-profile`, `add-project`, `delete-project`, `delete-profile` e `send-quick-feedback`. Per `send-quick-feedback` la configurazione in `supabase/config.toml` disabilita il controllo JWT del gateway perché la funzione verifica il token dell’utente con `auth.getUser(jwt)`.
5. Distribuisci l’app aggiornata dopo la funzione `send-quick-feedback`. Le versioni precedenti dell’app continuano a inviare il feedback rapido a Sentry.

## Verifica

Da un ambiente di test, esegui le cinque operazioni e invia un feedback dall’app aggiornata. Controlla che ciascuna azione riuscita produca una singola notifica nella chat, con emoji e dati previsti. La cancellazione dell’account di test deve continuare a inviare la ricevuta email quando l’indirizzo è verificato. Dalla guida aperta senza sessione resta disponibile il supporto email.

Per le operazioni, la consegna avviene in background con `EdgeRuntime.waitUntil` e un timeout di cinque secondi. Un errore di Telegram non annulla un’operazione già riuscita. Gli invii non vengono ritentati automaticamente. Per il feedback, un esito negativo lascia il testo nella schermata e permette di riprovare. Le eccezioni e gli avvisi applicativi continuano a usare Sentry.

- [Telegram Bot API e formato dei messaggi](https://core.telegram.org/bots/api#sendmessage)
- [Task in background delle Edge Functions](https://supabase.com/docs/guides/functions/background-tasks)
