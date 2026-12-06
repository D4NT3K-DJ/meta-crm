#!/bin/bash
# deploy-railway.sh - Deploy Meta CRM to Railway (Linux/macOS/Git Bash)

set -e

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_ROOT"

echo "🚀 Meta CRM - Railway Deploy"
echo "============================="

# 1. Check railway.toml
if [ ! -f "railway.toml" ]; then
    echo "📝 Creating railway.toml..."
    cat > railway.toml << 'EOF'
[build]
builder = "dockerfile"
dockerfilePath = "Dockerfile"

[[services]]
name = "backend"
source = "."
dockerfilePath = "Dockerfile"
[services.variables]
PORT = "5001"

[[services]]
name = "frontend"
source = "."
dockerfilePath = "Dockerfile.frontend"
[services.variables]
PORT = "5173"
EOF
    echo "✅ railway.toml created"
fi

# 2. Generate JWT_SECRET
JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")
echo ""
echo "🔐 JWT_SECRET: $JWT_SECRET"
echo "⚠️  COPY THIS FOR RAILWAY: $JWT_SECRET"
echo ""

# 3. Git commit & push
git add -A
git commit -m "Deploy to Railway $(date '+%Y-%m-%d %H:%M')" 2>/dev/null || echo "Nothing new to commit"
git push

echo ""
echo "✅ Push done!"
echo ""
echo "🎯 RAILWAY STEPS:"
echo "1. https://railway.app → New Project → Deploy from GitHub → D4NT3K-DJ/meta-crm"
echo "2. Variables (Shared Variables → Add each):"
echo "   NODE_ENV=production"
echo "   PORT=5001"
echo "   CLIENT_URL=https://TU-URL.up.railway.app"
echo "   JWT_SECRET=$JWT_SECRET"
echo "   JWT_EXPIRES_IN=7d"
echo "   BCRYPT_ROUNDS=12"
echo "   META_ACCESS_TOKEN="
echo "   META_APP_ID="
echo "   META_APP_SECRET="
echo "   META_BUSINESS_ID="
echo "   WHATSAPP_ACCESS_TOKEN="
echo "   WHATSAPP_PHONE_NUMBER_ID="
echo "   WHATSAPP_WEBHOOK_VERIFY_TOKEN=un-token-secreto-para-webhook"
echo "   WHATSAPP_WEBHOOK_SECRET="
echo "   INSTAGRAM_BUSINESS_ACCOUNT_ID="
echo "   INSTAGRAM_WEBHOOK_VERIFY_TOKEN="
echo "   WHATSAPP_MOCK=false"
echo "   INSTAGRAM_MOCK=false"
echo ""
echo "3. Deploy → wait Active → update CLIENT_URL with real URL"
echo ""
echo "✅ JWT_SECRET: $JWT_SECRET"