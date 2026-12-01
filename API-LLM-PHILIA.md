# Philia Tracker Public Leaderboard API — reference for LLMs and coding agents

> Paste this file into an LLM or coding agent that writes code against the Philia Tracker API.
> There is exactly one endpoint, described below. Do not assume other endpoints or auth schemes.

## Summary

- Service: Philia Tracker, an immersion tracker (anime, manga, novels, Anki, games).
- Endpoint: `POST https://zxdkyvxxtpnmitlcrhql.supabase.co/rest/v1/rpc/get_public_leaderboard`
- It is a Supabase RPC (PostgREST). No user login required. Send the project anon key as `apikey`.
- Read-only. Public profiles only. Users who set their profile private are excluded.
- CORS: Supabase allows browser origins (`Access-Control-Allow-Origin: *`).
- Cache: there is no server-side 60 s cache; the query is cheap but cache answers for at least 60 s in your app.

## Request

```
POST /rest/v1/rpc/get_public_leaderboard
apikey: <project anon key>
Content-Type: application/json

{ "p_board": "overall", "p_limit": 50 }
```

| Body field | Type | Allowed | Default |
|---|---|---|---|
| `p_board` | string | `overall` \| `reading` \| `week` | `overall` |
| `p_limit` | integer | 1–100 | `50` |

Boards:

| `p_board` | Meaning | Window |
|---|---|---|
| `overall` | total immersion time | all time |
| `reading` | reading-only time (novel, light novel, manga, visual novel, book) | all time |
| `week` | total immersion time | since Monday 00:00 WIB (UTC+7) |

Ranking is by total minutes (descending), then characters read (descending). Ranks use competition ranking.

## Response `200`

```json
{
  "board": "overall",
  "generated_at": 1796104278000,
  "total": 22,
  "url": "https://philiatracker.my.id/dashboard?tab=leaderboard",
  "rows": [
    {
      "rank": 1,
      "name": "MAUL",
      "username": "ibracihuy",
      "avatar": "https://cdn.discordapp.com/avatars/…png",
      "level": "N4",
      "score": {
        "minutes": 2322,
        "hours": 38.7,
        "sessions": 57,
        "days": 10,
        "characters": 0
      },
      "display": {
        "value": "38.7 jam",
        "detail": "57 sesi · 10 hari"
      },
      "url": "https://philiatracker.my.id/u/ibracihuy"
    }
  ]
}
```

Notes:

- `generated_at` is Unix time in milliseconds.
- `total` is the number of ranked people (can exceed `rows.length`).
- `avatar` may be `null` or a data URI; treat it as nullable and fall back to an initial.
- `username` may be `null`; use `name` for display.
- `level` is the user's JLPT level setting (`N5`…`N1`, `auto`, or a CEFR code).
- `characters` is only filled for reading sessions imported from Yatsu or logged with character counts.

## Browser / Node example

```ts
const SUPABASE_URL = "https://zxdkyvxxtpnmitlcrhql.supabase.co";
const ANON_KEY = "<project anon key>";

export async function getPhiliaLeaderboard(board = "overall", limit = 50) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_public_leaderboard`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_board: board, p_limit: limit }),
  });
  if (!res.ok) throw new Error(`Philia API ${res.status}`);
  return res.json();
}
```

## curl

```sh
curl -sS -X POST \
  'https://zxdkyvxxtpnmitlcrhql.supabase.co/rest/v1/rpc/get_public_leaderboard' \
  -H 'apikey: <anon key>' \
  -H 'Authorization: Bearer <anon key>' \
  -H 'Content-Type: application/json' \
  -d '{"p_board":"reading","p_limit":5}'
```

## Errors

| Status | Body | When |
|---|---|---|
| `200` with `{"error": "..."}` | `board harus overall, reading, atau week` | invalid `p_board` |
| `404` | PostgREST error | wrong path or function not granted |
| `401` | PostgREST error | missing/invalid apikey |

## Rules for code that uses this API

1. Call only `get_public_leaderboard`; do not query tables directly.
2. Cache each `(board, limit)` answer for at least 60 s.
3. Treat `rows` as possibly empty and `avatar`/`username` as nullable.
4. Do not use `name` as a unique identifier; use `username` or `url`.
5. Credit the source ("data from Philia Tracker") and link to `url`.
6. WIB (UTC+7) is used for the weekly window.
