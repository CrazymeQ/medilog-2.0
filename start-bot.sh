#!/bin/bash
set -e

BOT_TOKEN="9036988808:AAG19Per0w2-tow9qAxmatYeyChS28XZCS8"
PORT=3000

echo "Starting ngrok on port $PORT..."
ngrok http $PORT --log=stdout > /tmp/ngrok.log 2>&1 &
NGROK_PID=$!

# Clean up both ngrok and Next.js when you press Ctrl+C
trap "echo ''; echo 'Stopping ngrok and Next.js...'; kill $NGROK_PID 2>/dev/null || true; exit" INT TERM

sleep 3

# Grab the active HTTPS URL from ngrok's local API
NGROK_URL=$(curl -s http://127.0.0.1:4040/api/tunnels | node -e "
const data = JSON.parse(require('fs').readFileSync(0,'utf8'));
const t = (data.tunnels || []).find(x => x.public_url && x.public_url.startsWith('https://'));
console.log(t ? t.public_url : '');
")

if [ -z "$NGROK_URL" ]; then
  echo "Could not read ngrok URL. Check /tmp/ngrok.log"
  kill $NGROK_PID 2>/dev/null || true
  exit 1
fi

echo "Tunnel URL: $NGROK_URL"

# Update NEXT_PUBLIC_APP_URL in .env.local
node -e "
const fs = require('fs');
const file = '.env.local';
let c = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
if (/^NEXT_PUBLIC_APP_URL=.*/m.test(c)) {
  c = c.replace(/^NEXT_PUBLIC_APP_URL=.*/m, 'NEXT_PUBLIC_APP_URL=${NGROK_URL}');
} else {
  c = c.trimEnd() + '\nNEXT_PUBLIC_APP_URL=${NGROK_URL}\n';
}
fs.writeFileSync(file, c, 'utf8');
"

# Register Telegram webhook
echo "Setting Telegram webhook..."
curl -s -X POST "https://api.telegram.org/bot${BOT_TOKEN}/setWebhook" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"${NGROK_URL}/api/telegram/webhook\"}"
echo ""

# Start Next.js in foreground (press Ctrl+C to stop everything)
echo "Starting Next.js dev server..."
rm -rf .next
npm run dev
