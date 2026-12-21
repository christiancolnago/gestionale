# Zimurgo · Cashflow

Web app (HTML/JS statico + Supabase) per cashflow, scadenzario, fatture, pagamenti ricorrenti, prelievi soci e budget acquisti. Più utenti, dati condivisi in tempo reale.

## Come funziona l'accesso
- Ogni utente si registra con email e password dalla schermata di login.
- Può entrare solo chi ha l'email nella tabella `members` (Impostazioni → Utenti autorizzati, oppure SQL: `insert into members(email) values ('nome@esempio.it');`).
- Tutti i membri vedono e modificano gli stessi dati.

## Pubblicazione
1. **GitHub Pages**: crea un repo, carica tutti i file, Settings → Pages → branch `main`, cartella root. Il piano gratuito richiede repo pubblico: il codice è visibile, i dati no (protetti da login e RLS).
2. **Vercel** (consigliato se vuoi il codice privato): importa il repo privato, framework "Other", nessuna build.

Dopo la pubblicazione, in Supabase → Authentication → URL Configuration imposta *Site URL* sull'indirizzo dell'app (serve al "password dimenticata").
Se non vuoi la mail di conferma alla registrazione: Authentication → Providers → Email → disattiva "Confirm email".

## Import fatture da Sistemi
Fatture → Importa: scegli l'Excel scaricato da Sistemi. Legge Fornitore, Data, Numero, Tipo documento, Totale; salta i doppioni (anche dopo che una fattura è stata modificata); le note di credito diventano negative. Le nuove entrano "Da pagare" senza scadenza (cella gialla): finché non la inserisci non entrano nel cashflow.

## Backup
Impostazioni → Esporta backup JSON.

## Struttura
`index.html`, `app.css`, `config.js` (URL e chiave pubblica Supabase), `js/engine.js` (calcoli), `js/importer.js`, `js/app.js`, `sql/` (schema e dati iniziali).
