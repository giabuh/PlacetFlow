#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# The assistant in the team chat (docs/ARCHITECTURE.md "Trợ lý"), through Mattermost's API as two demo people: a direct
# message, @placetflow in a channel (private answer by direct message, a note in the thread), the commands /tro-giup and /hoi,
# another unit's figures staying hidden, the log, and the command door closed to the outside.
# Needs: the sample enterprise (scripts/init-env.sh --doanh-nghiep), COMPOSE_PROFILES=chat, ./scripts/up.sh.
# Leaves behind: Mattermost accounts for tp.mkt and nv.kho (as their first sign-in would make them), the private channel
# e2e-tro-ly and the test posts. Never prints a secret.
# Run it at most once a minute: one run asks the AI 4 times as tp.mkt, and the assistant allows 5 a minute per person
# (tro-ly/hang-doi.js), so a second run within the minute gets "Bạn hỏi hơi nhanh" and ⚠️.
set -euo pipefail
# jq.exe on Git Bash for Windows ends lines with CRLF.
jq() { command jq "$@" | tr -d '\r'; }
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a
# Git Bash on Windows would rewrite the /-paths in the mmctl arguments.
export MSYS_NO_PATHCONV=1
export COMPOSE_PATH_SEPARATOR=:
P=${PUBLIC_URL:-http://localhost:9080}
MM=$P/chat/api/v4
KC=http://127.0.0.1:8081/auth
NOTE='📩 Mình đã trả lời riêng cho bạn.'
WAITING='⏳ Đang tra cứu…'
Q_OWN='Năm nay phòng mình đã chi bao nhiêu?'
Q_OTHER='Phòng Marketing năm nay đã chi bao nhiêu?'
fail=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (expected $2, got $3)"; fail=1; fi; }
mm() { docker compose exec -T mattermost mmctl --local "$@"; }
token_ids=()
cleanup() { for id in "${token_ids[@]}"; do mm token revoke "$id" >/dev/null 2>&1 || true; done; }
trap cleanup EXIT
mm_token() { # user variable: a personal token into the variable, revoked on exit (not $(...): the id must reach token_ids)
  local out; out=$(mm token generate "$1" e2e-tro-ly --json)
  token_ids+=("$(jq -r '.[0].id' <<<"$out")")
  printf -v "$2" '%s' "$(jq -r '.[0].token' <<<"$out")"
}
# Bodies go on stdin and are built by printf: a Vietnamese argument to a Windows program (curl, jq) loses its accents.
api() { # token method path [json]
  curl -s -X "$2" -H "Authorization: Bearer $1" ${4:+-H "Content-Type: application/json" --data-binary @-} "$MM$3" <<<"${4:-}"
}
kc_user() { # Keycloak username -> its admin-API record
  curl -sf -H "Authorization: Bearer $kc_token" "$KC/admin/realms/placetflow/users?username=$1&exact=true" | jq -c '.[0]'
}
start=$(date -u +%Y-%m-%dT%H:%M:%S)

# --- 1. Chat accounts for tp.mkt and nv.kho, linked as their first sign-in through Keycloak would make them
# (integrations/chat.js gitlabUser): SSO "gitlab", auth_data = the first 13 hex digits of the Keycloak id in decimal, the same
# username and email. The app has no function that creates Mattermost accounts (the notifier only adds existing ones to the
# team and channels), and an OAuth sign-in by curl would depend on Keycloak's login page, so a system administrator creates
# the account through the API; a real sign-in later finds it by auth_data. Both usernames are already valid Mattermost
# names, so mmUsername leaves them as they are.
kc_token=$(curl -sf -d grant_type=password -d client_id=admin-cli -d username=admin \
  --data-urlencode "password=$KEYCLOAK_ADMIN_PASSWORD" "$KC/realms/master/protocol/openid-connect/token" | jq -r .access_token)
mm_token chat-admin admin
ensure_user() { # Keycloak username
  local kc hex sso id name
  kc=$(kc_user "$1")
  hex=$(jq -r '.id' <<<"$kc" | tr -d -)
  sso=$((16#${hex:0:13}))
  # A Mattermost error body has an "id" too: only a user has a username.
  id=$(api "$admin" GET "/users/username/$1" | jq -r 'if .username then .id else empty end')
  if [ -z "$id" ]; then
    # Mattermost's GitLab sign-in splits "family given" at the first space into first and last name.
    name=$(jq -r '[.lastName, .firstName] | map(select(. != null)) | join(" ")' <<<"$kc")
    id=$(api "$admin" POST /users "$(printf '{"username":"%s","email":"%s","first_name":"%s","last_name":"%s","auth_service":"gitlab","auth_data":"%s"}' \
      "$1" "$(jq -r .email <<<"$kc")" "${name%% *}" "${name#* }" "$sso")" | jq -r 'if .username then .id else empty end')
    [ -n "$id" ] || { echo "error: could not create the chat account of $1" >&2; exit 1; }
  fi
  api "$admin" PUT "/users/$id/auth" "$(printf '{"auth_service":"gitlab","auth_data":"%s"}' "$sso")" >/dev/null
  mm team users add placetflow "$1" >/dev/null 2>&1 || true
}
ensure_user tp.mkt
ensure_user nv.kho
bot=$(api "$admin" GET /users/username/placetflow | jq -r .id)
team=$(api "$admin" GET /teams/name/placetflow | jq -r .id)
# A channel of its own keeps the test posts out of the unit channels people read.
if ! mm channel search --team placetflow e2e-tro-ly >/dev/null 2>&1; then
  mm channel create --team placetflow --name e2e-tro-ly --display-name 'E2E tro ly' --private >/dev/null
fi
mm channel users add placetflow:e2e-tro-ly tp.mkt placetflow >/dev/null 2>&1 || true
ch=$(api "$admin" GET /teams/$team/channels/name/e2e-tro-ly | jq -r .id)

mm_token tp.mkt mkt
mm_token nv.kho kho
me() { api "$1" GET /users/me | jq -r .id; }
mkt_id=$(me "$mkt"); kho_id=$(me "$kho")
check "tp.mkt's chat account is linked by SSO" gitlab "$(api "$admin" GET /users/$mkt_id | jq -r .auth_service)"
dm() { api "$1" POST /channels/direct "[\"$2\",\"$bot\"]" | jq -r .id; } # token user-id
post() { # token channel message [root] -> the post's "id create_at"
  api "$1" POST /posts "$(printf '{"channel_id":"%s","message":"%s","root_id":"%s"}' "$2" "$3" "${4:-}")" | jq -r '"\(.id) \(.create_at)"'
}
bot_posts() { # token channel since [root] -> the bot's posts since then (in that thread), oldest first, one JSON line each
  api "$1" GET "/channels/$2/posts?since=$3" | jq -c --arg b "$bot" --argjson s "$3" --arg r "${4:-}" \
    '[.posts[]? | select(.user_id == $b and .create_at >= $s and ($r == "" or .root_id == $r))] | sort_by(.create_at)[]'
}
wait_for() { # command... -> its output once it has some (at most 60 s)
  local out=
  for _ in $(seq 30); do out=$("$@"); [ -n "$out" ] && break; sleep 2; done
  printf '%s' "$out"
}
done_mark() { # token post -> the bot's final reaction on the question
  api "$1" GET "/posts/$2/reactions" | jq -r --arg b "$bot" \
    '[if type == "array" then .[] else empty end | select(.user_id == $b and (.emoji_name == "white_check_mark" or .emoji_name == "warning")) | .emoji_name][0] // empty'
}

# Marketing's total as tp.mkt sees it, found at run time. The answer is written by the AI, which may quote a different
# figure each time (all approved requests, or only the old ledger), so every amount tp.mkt is told is collected.
AMOUNT='[0-9]{1,3}(\.[0-9]{3})+ đ'
amounts=
has_amount() { grep -qE "$AMOUNT" <<<"$1" && echo yes || echo no; }
keep_amounts() { amounts+=$'\n'$(grep -oE "$AMOUNT" <<<"$1" || true); }
web=$(curl -sf "$P/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
  -d username=tp.mkt --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
a=$(curl -s -X POST -H "Authorization: Bearer $web" -H 'Content-Type: application/json' --data-binary @- "$P/api/tro-ly" \
  <<<"$(printf '{"cauHoi":"%s"}' "$Q_OWN")" | jq -r '.answer.text // empty')
check "the web tells tp.mkt an amount" yes "$(has_amount "$a")"; keep_amounts "$a"

# --- a. A direct message: the answer in the conversation, ✅ on the question.
d_mkt=$(dm "$mkt" "$mkt_id")
read -r q t <<<"$(post "$mkt" "$d_mkt" "$Q_OWN")"
a=$(wait_for bot_posts "$mkt" "$d_mkt" "$t" | head -n1 | jq -r .message)
check "a. direct message: the answer tells tp.mkt an amount" yes "$(has_amount "$a")"; keep_amounts "$a"
check "a. direct message: ✅ on the question" white_check_mark "$(wait_for done_mark "$mkt" "$q")"

# --- b. @placetflow in a channel: only the note in the thread, the answer by direct message.
read -r q t <<<"$(post "$mkt" "$ch" "@placetflow $Q_OWN")"
a=$(wait_for bot_posts "$mkt" "$d_mkt" "$t" | head -n1 | jq -r .message)
check "b. @placetflow: the answer comes by direct message" yes "$(has_amount "$a")"; keep_amounts "$a"
check "b. @placetflow: ✅ on the question" white_check_mark "$(wait_for done_mark "$mkt" "$q")"
# Read once the bot is done, so a second post in the thread would show.
note=$(bot_posts "$mkt" "$ch" "$t" "$q")
check "b. @placetflow: the thread gets one post" 1 "$(grep -c . <<<"$note" || true)"
check "b. @placetflow: it is the note" "$NOTE" "$(head -n1 <<<"$note" | jq -r .message)"

# --- c, d. Slash commands, answered only to the person who typed them.
cmd() { api "$mkt" POST /commands/execute "$(printf '{"channel_id":"%s","team_id":"%s","command":"%s"}' "$ch" "$team" "$1")"; }
r=$(cmd /tro-giup)
check "c. /tro-giup is ephemeral" ephemeral "$(jq -r .response_type <<<"$r")"
check "c. /tro-giup lists /hoi" yes "$(jq -r .text <<<"$r" | grep -qF /hoi && echo yes || echo no)"
r=$(cmd "/hoi Ngân sách năm nay của phòng mình còn bao nhiêu?")
check "d. /hoi is ephemeral" ephemeral "$(jq -r .response_type <<<"$r")"
check "d. /hoi answers first that it is looking" "$WAITING" "$(jq -r .text <<<"$r")"

# --- e. Another unit's figures stay hidden: nv.kho asks for Marketing's total.
d_kho=$(dm "$kho" "$kho_id")
read -r q t <<<"$(post "$kho" "$d_kho" "$Q_OTHER")"
a=$(wait_for bot_posts "$kho" "$d_kho" "$t" | head -n1 | jq -r .message)
check "e. nv.kho gets an answer" yes "$([ -n "$a" ] && echo yes || echo no)"
check "e. nv.kho is told none of the amounts tp.mkt was told" 0 "$(grep -oE "$AMOUNT" <<<"$a" | grep -cxF -f <(grep . <<<"$amounts") || true)"

# --- f. The log, read as the director (the /hoi answer is written when it is ready).
gd=$(curl -sf "$P/auth/realms/placetflow/protocol/openid-connect/token" -d grant_type=password -d client_id=placetflow-web \
  -d username=giamdoc --data-urlencode "password=$DEMO_USER_PASSWORD" | jq -r .access_token)
logged() { # user kenh -> "yes" once a row of this run is there
  curl -s -H "Authorization: Bearer $gd" "$P/api/tro-ly/nhat-ky?kenh=$2" |
    jq -r --arg u "$1" --arg s "$start" 'if any(.items[]?; .username == $u and .at >= $s) then "yes" else empty end'
}
for k in rieng kenh lenh; do check "f. log: tp.mkt via $k" yes "$(wait_for logged tp.mkt "$k")"; done
kho_unit() {
  curl -s -H "Authorization: Bearer $gd" "$P/api/tro-ly/nhat-ky?kenh=rieng" |
    jq -r --arg s "$start" '[.items[]? | select(.username == "nv.kho" and .at >= $s) | .don_vi | index("kho") != null][0] // empty'
}
check "f. log: nv.kho's row is filed under the warehouse" true "$(wait_for kho_unit)"

# --- g. The command door is not on the public gateway.
check "g. /noi-bo/chat/lenh is closed outside" 404 "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$P/noi-bo/chat/lenh")"

exit $fail
