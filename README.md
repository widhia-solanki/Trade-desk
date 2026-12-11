# Trade Desk

**Export buyer discovery and outreach for small teams.** Find potential buyers, review the evidence and business contact details, then prepare a personalized introduction with a catalog PDF.

![Trade Desk buyer pipeline showing the fictional Houston workspace](docs/buyer-pipeline.png)

## Explore the workflow

| Workspace | What you can do |
| --- | --- |
| **Overview** | Track buyers found, leads needing review, outreach-ready contacts, and send outcomes. |
| **Discover** | Search across five buyer categories using a configurable product and location. |
| **Leads** | Review source evidence and contacts, import or export CSV, merge duplicates, and select recipients. |
| **Outreach** | Personalize a message, preview a PDF, confirm recipients, and inspect send history. |

Vercel builds run the fictional Houston workspace by default. Leads, catalogs, campaigns, and simulated history stay in that browser's IndexedDB storage. Live search, Gemini, and Gmail are available in the private, self-hosted workspace described below.

## Run locally

Use Node.js 24 or later and npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The app automatically creates the SQLite database and seeds the demo on the first request. Set `DATABASE_PATH` to use a different database file. The server needs write permission on the database directory. Use `npm run typecheck` to check types, or `npm run build` followed by `npm start` for a production build.

The live workspace is intended for local use or an owner-only preview. Set `PUBLIC_DEMO=1` when starting the server to preview the browser-only experience locally. Restrict access at the network or hosting layer before enabling live integrations. The SQLite file and its sidecars contain contacts, campaign files, and OAuth credentials. Restrict access to them and keep them out of version control and shared backups.

## Houston demo

1. Open **Discover** and run the singing bowls search for Houston, Texas. The demo lists five category queries and merges any already-seeded results. Other product and location settings can be entered directly.
2. Open **Leads** and review a source, its evidence, the contact check, and the suggested classification. The sample source URLs use reserved domains. Use **Add lead** to enter a sample manually, or **Import CSV** to practice matching duplicate domains and emails.
3. Select a ready buyer and choose **Compose outreach**. Use the sample PDF or upload a PDF of up to 5 MB. Preview the catalog and review the subject and message for each recipient.
4. Confirm the simulation. Open **Send history** to find the recipient, subject, campaign, time, and result. Reusing the same campaign and recipient skips a completed attempt.
5. Add a sample email to **Suppression list** to see the recipient become ineligible.

## CSV

Use a UTF-8, comma-separated file with a header row. Import supports 1–500 rows and a 1 MB file. Only `company` is required. Use additional rows to add more contacts or evidence for the same company.

```csv
company,website,contact_name,email,phone,city,region,country,product,buyer_type,classification,source,evidence,direct
Bayou Resonance,https://bayouresonance.example,Buyer Team,buying@bayouresonance.example,,Houston,Texas,United States,Singing bowls,Retailer,Business,https://bayouresonance.example/market,Sample market listing,false
```

Use `true` for evidence that directly mentions the product and include its source URL. Buyer types are Retailer, Wellness store, Wholesaler, Distributor, Potential importer, and Unclassified. Classifications are Business, Individual, and Unclear. Imported rows begin in review. The duplicate matcher uses normalized company domains, email addresses and repeated source URLs. It retains distinct contacts and source evidence. Export includes every filtered lead across pages, plus its contacts, evidence, validation, outreach status and workspace. Export escapes spreadsheet formulas with a leading apostrophe.

## Enable live integrations

- **Brave Search** — Create an API key and set `BRAVE_SEARCH_API_KEY`. Restart, select **Live mode**, and run discovery. Search results are leads to review. For public company-page collection, set `ALLOW_PAGE_FETCH=true` only where the target sites permit it. The collector accepts public HTTPS destinations, checks robots.txt conservatively, and skips redirects, directory pages, or pages that time out. It reads email and telephone links where available. A name or contact that is unavailable can be entered manually with its source.
- **Gemini** — Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL`. In a saved live lead, use **Suggest classification**. The model receives the public company name and evidence notes. Review the rationale and override the result before saving. Rules supply a suggestion if Gemini is unavailable and handle demo classification.
- **Gmail OAuth** — Enable the Gmail API in Google Cloud and configure the OAuth consent screen. For a testing application, add the sender account as a test user. Create a **Web application** OAuth client and register `http://localhost:3000/api/gmail/callback` as an authorized redirect URI. For an alternate origin, set `APP_URL` and register the matching URI. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, restart, and choose **Connect Gmail** in Live Outreach. The app requests email identity and `gmail.send` access, and stores the refresh token server-side.
- **Send behavior** — Supply the sender identity, mailing address and opt-out text. The confirmation shows the selected recipients and personalized content. Save a new campaign to change the message or attachment after a campaign is created. An explicit retry can reuse a campaign after a known rejection. Uncertain or interrupted attempts are held by the send reservation to prevent duplicates. Check the Gmail Sent folder before taking further action on an uncertain result. Gmail acceptance appears as **Sent**. Delivery and replies are outside the send-only integration. Process opt-out replies by manually adding their addresses to the suppression list.
- **Email checks** — The workflow checks address syntax and explicit domain MX records, including null MX handling. No MX record or a DNS lookup failure leaves the contact in review. These checks cannot verify individual mailboxes. Demo addresses use a separate eligibility label and never invoke Gmail.
