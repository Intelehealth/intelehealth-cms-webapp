# DPR Request Form

Web-responsive form for Data Principal Rights requests (DPDP Act, 2023).
Built from *DPR Request Form - Functional Requirements v0.2*, the *CMP DPR API Reference*
and the *CMP DPR OTP API Developer Guide*.

## How it fits together

```
Browser (React)  ──/api/*──▶  DPR server (server/index.js)  ──X-API-Key──▶  cmp.intelehealth.org
                 same origin   holds API keys + OTP session_token           /otp/*  and  /cmp/*
```

Both APIs require that the API key and `session_token` never reach the browser, and they
allow no cross-origin calls. So the React app only calls `/api/*` on its own domain, and
the DPR server makes the real calls. The browser gets an HttpOnly cookie with a random
session ID. The OTP request ID and session token stay on the server.

## Run locally

```bash
npm install
cp server/.env.example server/.env   # then put in the two API keys
```

Then start the DPR server and the page together:

```bash
npm run dev:all            # DPR server on :8080 + Vite on :5173 (proxies /api to :8080)
```

Or run `npm run dev:server` and `npm run dev` in two terminals.

- Website flow (email OTP): `http://localhost:5173/`
- Mobile app flow (no login): `http://localhost:5173/?source=app`

## Deploy

```bash
npm run build
node --env-file=server/.env server/index.js   # serves dist/ and /api on PORT
```

Put it behind nginx with HTTPS, keep `COOKIE_SECURE=true`, and set `TRUST_PROXY` to the
number of proxies in front so the client IP is read correctly. Sessions are kept in
memory, so run one instance (or move sessions to Redis).

## DPR server endpoints (`/api`)

| Endpoint | Calls | Notes |
|---|---|---|
| `GET /lookups` | `GET /cmp/lookups` | Cached 5 minutes |
| `GET /apps` | CMS `POST /api/v1/admin/operator` (`login` with `CMS_OPERATOR_EMAIL` / `CMS_OPERATOR_PASSWORD`), then `POST /api/v1/admin/app` (`list_apps` for the login's `fiduciary_id`, `status` `ACTIVE`) | Returns `[{code: app_id, display_value: name}]`. Cached 5 minutes |
| `POST /otp/send` | `POST /otp/send` | Starts a new cookie session |
| `POST /otp/resend` | `POST /otp/resend` | Uses the session's `otp_request_id` |
| `POST /otp/verify` | `POST /otp/verify` | Keeps `session_token` on the server |
| `GET /otp/session` | `GET /otp/{id}` | Restores the login step after a refresh |
| `DELETE /otp/session` | none | "Change email" |
| `POST /session/portal` | CMS `POST /api/v1/client/principal` (`get_principal_identity`, with the token as `Authorization: Bearer`) | Body `{"token"}`: the login token of a principal logged in on the privacy dashboard. Answers `{"verified": true}` and starts a verified session, or `{"verified": false}`. See "Opening the form from the privacy dashboard". 20 calls per 10 min per IP |
| `POST /consents` | CMS `POST /api/v1/client/consent/get_active_consent` (`X-API-Key` + `X-API-Secret` from `CMS_API_KEY` / `CMS_API_SECRET`) | Only when the link is confirmed (website, Self, own verified email); otherwise `{"linked": false}`. Each purpose in `data_point_consents` becomes one consent. 10 calls per 10 min per IP and session |
| `POST /requests` | `POST /otp/session/validate`, then `POST /cmp/requests` | For `WEB`, `verified_email` comes from the validated token, never from the browser |

Errors keep the OTP API's `error_code` (e.g. `OTP_INVALID` with `attempts_left`), so the UI
shows the messages from the OTP guide's error table.

## Opening the form from the privacy dashboard

A principal who is logged in on the CMS privacy dashboard (`/rights/dashboard.html`) can open
this form without a second OTP. The dashboard posts its login token to `POST /api/session/portal`
and then opens the form. The DPR server asks the CMS whose token it is, and starts a verified
session only when all of these hold:

- the CMS accepts the token (signed, not expired, a principal's token);
- the principal's id is an email address;
- the dashboard login was made in `EMAIL_OTP` mode, that is, proven by an emailed code.

In every other case it answers `{"verified": false}` and the page shows its usual login. The
verified email is the principal's id, lower-cased; the name is left for the person to type. The
token is passed to the CMS only: it is not logged and not kept in the session.

`PORTAL_HANDOFF_ALLOW_DUMMY=true` also accepts a login made with the CMS's dummy OTP. Use it on
test servers only: anyone who knows the dummy code can then open the form as any email address.
The server prints a warning at start while it is on, and marks such handoffs `via_dummy=true` in
the audit line.

## request_details format

- Access, grievance, erasure: plain text from D1.
- Nominate / update: JSON with the keys from section 4.4.2.
- When Requester is not Self, `requester_details` and `requester_contact` are added as JSON
  keys (the CMP API has no fields for them). For text rights the text then goes under
  `"details"`, e.g. `{"details": "...", "requester_details": "...", "requester_contact": "..."}`.
- When Type of Requester is Patient, `app_id` and `app_name` (the application the request
  is made from) are added as JSON keys the same way.

- Consent withdrawal (`right_code` `WITHDRAWAL_REQUEST`): compact JSON with `requester_type`,
  `identifier_type`, `dp_identifier`, `consents` (`consent_id`, `purpose_code`, `from`, `to`;
  only changed ones), requester info when not Self, and `confirmed_at`. When consents can't be
  shown, `withdrawal_details` (the user's text) replaces `consents`.

## Structure

- `server/index.js` – DPR server (Express)
- `src/config.ts` – API settings, launch source
- `src/lovs.ts` – lookup types, fallback LOVs, which fields each right shows
- `src/i18n/en.ts` – all labels and messages (for translation)
- `src/utils/validation.ts` – field rules and `request_details` building
- `src/utils/withdrawal.ts` – consent withdrawal rules and `request_details`
- `src/utils/errors.ts` – API error code → message
- `src/api/` – API client
- `src/pages/` – login/OTP, tabs, consent withdrawal, other rights form, success
