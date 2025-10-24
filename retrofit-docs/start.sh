#!/bin/bash
# Quick Start Commands - NanoBananaEditor on Cloudflare Workers
# Copy and run these commands in sequence

# ============================================
# STEP 1: Initial Setup
# ============================================

# Clone and setup (replace YOUR_USERNAME)
git clone https://github.com/YOUR_USERNAME/NanoBananaEditor.git
cd NanoBananaEditor
git checkout -b workers-deployment

# Install dependencies
npm install --save-dev wrangler @cloudflare/workers-types
npm install @google/generative-ai hono @hono/zod-validator zod
npm install --save-dev @types/node

# ============================================
# STEP 2: Create Configuration Files
# ============================================

# Create wrangler.jsonc
cat > wrangler.jsonc << 'EOF'
{
  "name": "nano-banana-editor",
  "compatibility_date": "2024-01-01",
  "main": "worker/index.ts",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  },
  "bindings": [
    {
      "name": "DB",
      "type": "d1_database",
      "database_id": "REPLACE_WITH_YOUR_D1_ID"
    }
  ],
  "vars": {
    "CLOUDFLARE_ACCOUNT_ID": "REPLACE_WITH_YOUR_ACCOUNT_ID",
    "ENVIRONMENT": "production"
  }
}
EOF

# Create .dev.vars for local development
cat > .dev.vars << 'EOF'
GEMINI_API_KEY=your_gemini_api_key_here
CLOUDFLARE_IMAGES_TOKEN=your_cf_images_token_here
CLOUDFLARE_API_TOKEN=your_cf_api_token_here
EOF

# Add to .gitignore
echo ".dev.vars" >> .gitignore
echo ".wrangler/" >> .gitignore

# ============================================
# STEP 3: Create Worker Directory Structure
# ============================================

# Create directories
mkdir -p worker/{gemini,storage,routes}
mkdir -p migrations

# ============================================
# STEP 4: Create Database
# ============================================

# Create D1 database
wrangler d1 create nano-banana-db

# Create migration file
cat > migrations/0001_initial.sql << 'EOF'
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  chat_id TEXT UNIQUE,
  base_prompt TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS image_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  parent_id TEXT,
  cloudflare_image_id TEXT NOT NULL,
  cloudflare_image_url TEXT NOT NULL,
  edit_prompt TEXT,
  base_prompt_hash TEXT,
  aspect_ratio TEXT DEFAULT '1:1',
  model TEXT DEFAULT 'gemini-2.0-flash-exp',
  chat_turn INTEGER,
  metadata JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (parent_id) REFERENCES image_versions(id)
);

CREATE INDEX idx_project_versions ON image_versions(project_id, created_at DESC);
CREATE INDEX idx_parent_versions ON image_versions(parent_id);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  gemini_chat_id TEXT,
  context JSON,
  turn_count INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);
EOF

# Apply migration (after updating database_id in wrangler.jsonc)
# wrangler d1 migrations apply nano-banana-db

# ============================================
# STEP 5: Quick Worker Scaffold
# ============================================

# Create main worker file
cat > worker/index.ts << 'EOF'
import { Hono } from 'hono';
import { cors } from 'hono/cors';

type Bindings = {
  DB: D1Database;
  GEMINI_API_KEY: string;
  CLOUDFLARE_IMAGES_TOKEN: string;
  CLOUDFLARE_API_TOKEN: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  ASSETS: Fetcher;
};

const app = new Hono<{ Bindings: Bindings }>();

// Enable CORS for API routes
app.use('/api/*', cors());

// Health check endpoint
app.get('/api/health', (c) => {
  return c.json({ status: 'ok', timestamp: Date.now() });
});

// Gemini proxy endpoint
app.post('/api/generate', async (c) => {
  const { prompt, aspectRatio = '1:1' } = await c.req.json();
  
  // TODO: Implement Gemini API call with c.env.GEMINI_API_KEY
  // For now, return mock response
  return c.json({
    success: true,
    message: 'Generator endpoint - implement Gemini integration',
    prompt,
    aspectRatio
  });
});

// Serve static assets for all other routes
app.get('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
EOF

# ============================================
# STEP 6: Update Frontend Service
# ============================================

# Backup original service
cp src/services/geminiService.ts src/services/geminiService.ts.backup

# Create new service that uses Worker API
cat > src/services/geminiService.ts << 'EOF'
// Updated to use Worker API instead of direct Gemini calls
export class GeminiService {
  private baseUrl = '/api';

  async generateImage(prompt: string, options?: any) {
    const response = await fetch(`${this.baseUrl}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        aspectRatio: options?.aspectRatio || '1:1',
      }),
    });
    
    if (!response.ok) {
      throw new Error('Failed to generate image');
    }
    
    return response.json();
  }

  async editImage(imageId: string, prompt: string, options?: any) {
    const response = await fetch(`${this.baseUrl}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parentImageId: imageId,
        prompt,
        aspectRatio: options?.aspectRatio || '1:1',
      }),
    });
    
    if (!response.ok) {
      throw new Error('Failed to edit image');
    }
    
    return response.json();
  }
}

export default new GeminiService();
EOF

# ============================================
# STEP 7: Update Package.json
# ============================================

# Add scripts to package.json (manually merge these)
cat > package.scripts.json << 'EOF'
{
  "scripts": {
    "dev": "wrangler dev --local",
    "build": "vite build",
    "deploy": "npm run build && wrangler deploy",
    "preview": "npm run build && wrangler dev",
    "db:migrate": "wrangler d1 migrations apply nano-banana-db",
    "cf:login": "wrangler login"
  }
}
EOF

echo "📝 Manually add these scripts to your package.json"

# ============================================
# STEP 8: Set Secrets (Interactive)
# ============================================

echo ""
echo "🔐 Setting up secrets..."
echo "Run these commands and enter your actual values:"
echo ""
echo "wrangler secret put GEMINI_API_KEY"
echo "wrangler secret put CLOUDFLARE_IMAGES_TOKEN"
echo "wrangler secret put CLOUDFLARE_API_TOKEN"

# ============================================
# STEP 9: Build and Deploy
# ============================================

echo ""
echo "🚀 Ready to deploy!"
echo "1. Update wrangler.jsonc with your D1 database ID"
echo "2. Run: npm run build"
echo "3. Run: npm run deploy"
echo ""
echo "Your app will be available at:"
echo "https://nano-banana-editor.YOUR-SUBDOMAIN.workers.dev"
