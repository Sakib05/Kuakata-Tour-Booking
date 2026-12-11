#!/usr/bin/env bash
# Smoke test of the booking-code API. Needs a running server and an admin account:
#   BASE=http://localhost:3000 ADMIN_USER=organiser ADMIN_PASS='…' bash tests/api.sh
set -u
B=${BASE:-http://localhost:3000}; JAR=$(mktemp)
J='content-type: application/json'
curl -s -c "$JAR" -X POST -H "$J" -d "{\"username\":\"$ADMIN_USER\",\"password\":\"$ADMIN_PASS\"}" $B/api/admin/login >/dev/null
CODE=$(curl -s -b "$JAR" -X POST -H "$J" -d '{"count":1}' $B/api/admin/codes | python3 -c "import json,sys;print(json.load(sys.stdin)['codes'][0])")
post() { curl -s -X POST -H "$J" -d "$1" -w " [%{http_code}]\n" $B/api/bookings; }
echo "no code:";        post '{"seatLabel":"K5","passengerName":"Test Person","gender":"male"}'
echo "invalid code:";   post '{"seatLabel":"K5","passengerName":"Test Person","gender":"male","bookingCode":"KUAKATA-ZZZZZZ"}'
echo "valid code:";     post "{\"seatLabel\":\"K5\",\"passengerName\":\"Test Person\",\"gender\":\"male\",\"bookingCode\":\"$CODE\"}"
echo "same code again:"; post "{\"seatLabel\":\"K4\",\"passengerName\":\"Test Person\",\"gender\":\"male\",\"bookingCode\":\"$CODE\"}"
echo "anonymous admin call (expect 401):"; curl -s -X POST -H "$J" -d '{"count":1}' -w " [%{http_code}]\n" $B/api/admin/codes
