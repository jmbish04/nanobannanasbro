# Comprehensive Implementation Plan: NanoBananaEditor on Cloudflare Workers
## Enhanced with Gemini Cookbook Patterns & Architectural Editing

---

## 🎯 Project Overview

Transform the NanoBananaEditor into a secure, production-ready Cloudflare Workers application with:
- **Secure API proxy** (no client-side API keys)
- **Gemini chat sessions** for contextual editing
- **Cloudflare Images** for version storage
- **D1 database** for version history
- **Multi-image composition** support
- **Aspect ratio controls** from Gemini cookbook

---

## 📁 Project Structure

```
nano-banana-editor-workers/
├── src/                      # React frontend (existing)
│   ├── components/
│   ├── services/
│   │   └── geminiService.ts  # MODIFY: Point to Worker API
│   └── App.tsx
├── worker/                   # NEW: Worker backend
│   ├── index.ts             # Main Worker entry
│   ├── gemini/
│   │   ├── client.ts        # Gemini API client
│   │   ├── chat.ts          # Chat session manager
│   │   └── imageProcessor.ts
│   ├── storage/
│   │   ├── cloudflareImages.ts
│   │   └── d1Schema.ts
│   └── routes/
│       ├── upload.ts
│       ├── edit.ts
│       ├── history.ts
│       └── render.ts
├── migrations/               # NEW: D1 migrations
│   └── 0001_initial.sql
├── wrangler.jsonc           # NEW: Workers config
├── package.json             # MODIFY: Add Worker deps
└── .dev.vars               # NEW: Local secrets
```

---

## 📋 Phase 1: Environment Setup

### 1.1 Fork and Clone Repository
```bash
# Fork https://github.com/markfulton/NanoBananaEditor
git clone https://github.com/YOUR_USERNAME/NanoBananaEditor.git
cd NanoBananaEditor
git checkout -b workers-deployment
```

### 1.2 Install Worker Dependencies
```bash
# Add Cloudflare Workers dependencies
npm install --save-dev wrangler @cloudflare/workers-types
npm install @google/generative-ai hono @hono/zod-validator zod
npm install --save-dev @types/node
```

### 1.3 Create Wrangler Configuration
```jsonc
// wrangler.jsonc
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
      "database_id": "YOUR_D1_DATABASE_ID"
    },
    {
      "name": "IMAGES",
      "type": "r2_bucket",
      "bucket_name": "nano-banana-images"
    }
  ],
  "vars": {
    "CLOUDFLARE_ACCOUNT_ID": "YOUR_ACCOUNT_ID",
    "ENVIRONMENT": "production"
  }
}
```

### 1.4 Create Local Secrets File
```bash
# .dev.vars
GEMINI_API_KEY=your_gemini_api_key_here
CLOUDFLARE_IMAGES_TOKEN=your_cf_images_token_here
CLOUDFLARE_API_TOKEN=your_cf_api_token_here
```

### 1.5 Setup D1 Database
```bash
# Create D1 database
wrangler d1 create nano-banana-db

# Note the database_id and add to wrangler.jsonc
```

---

## 📋 Phase 2: Database Schema

### 2.1 Create D1 Migration
```sql
-- migrations/0001_initial.sql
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
  model TEXT DEFAULT 'gemini-2.5-flash-image-preview',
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
```

### 2.2 Apply Migration
```bash
wrangler d1 migrations apply nano-banana-db
```

---

## 📋 Phase 3: Worker Backend Implementation

### 3.1 Main Worker Entry (worker/index.ts)
```typescript
// worker/index.ts
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { bearerAuth } from 'hono/bearer-auth';
import { uploadRoute } from './routes/upload';
import { editRoute } from './routes/edit';
import { historyRoute } from './routes/history';
import { renderRoute } from './routes/render';

type Bindings = {
  DB: D1Database;
  IMAGES: R2Bucket;
  GEMINI_API_KEY: string;
  CLOUDFLARE_IMAGES_TOKEN: string;
  CLOUDFLARE_API_TOKEN: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  ASSETS: Fetcher;
};

const app = new Hono<{ Bindings: Bindings }>();

// CORS configuration
app.use('/api/*', cors({
  origin: '*', // Configure for your domain in production
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  exposeHeaders: ['Content-Length'],
  maxAge: 600,
}));

// API Routes
app.route('/api/upload', uploadRoute);
app.route('/api/edit', editRoute);
app.route('/api/history', historyRoute);
app.route('/api/render', renderRoute);

// Serve static assets for everything else
app.get('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
```

### 3.2 Gemini Client with Chat Support (worker/gemini/client.ts)
```typescript
// worker/gemini/client.ts
import { GoogleGenerativeAI } from '@google/generative-ai';

export class GeminiClient {
  private ai: GoogleGenerativeAI;
  private model: string = 'gemini-2.0-flash-exp';
  
  constructor(apiKey: string) {
    this.ai = new GoogleGenerativeAI(apiKey);
  }

  async generateImage(prompt: string, aspectRatio: string = '1:1') {
    const model = this.ai.getGenerativeModel({ 
      model: this.model,
      generationConfig: {
        responseMimeType: 'image/png',
        imageConfig: { aspectRatio }
      }
    });

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const parts = response.candidates?.[0]?.content?.parts || [];
    
    for (const part of parts) {
      if (part.inlineData?.mimeType?.startsWith('image/')) {
        return Buffer.from(part.inlineData.data, 'base64');
      }
    }
    
    throw new Error('No image generated');
  }

  async editWithImages(
    prompt: string,
    images: Array<{ data: string; mimeType: string }>,
    aspectRatio: string = '1:1'
  ) {
    const model = this.ai.getGenerativeModel({ 
      model: this.model,
      generationConfig: {
        responseMimeType: 'image/png',
        imageConfig: { aspectRatio }
      }
    });

    const contents = [
      { text: prompt },
      ...images.map(img => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data
        }
      }))
    ];

    const result = await model.generateContent(contents);
    const response = await result.response;
    const parts = response.candidates?.[0]?.content?.parts || [];
    
    const resultData = {
      image: null as Buffer | null,
      text: '',
    };

    for (const part of parts) {
      if (part.text) {
        resultData.text += part.text;
      }
      if (part.inlineData?.mimeType?.startsWith('image/')) {
        resultData.image = Buffer.from(part.inlineData.data, 'base64');
      }
    }
    
    return resultData;
  }
}
```

### 3.3 Chat Session Manager (worker/gemini/chat.ts)
```typescript
// worker/gemini/chat.ts
import { GoogleGenerativeAI } from '@google/generative-ai';

export class ChatSessionManager {
  private ai: GoogleGenerativeAI;
  private sessions: Map<string, any> = new Map();
  
  constructor(private apiKey: string, private db: D1Database) {
    this.ai = new GoogleGenerativeAI(apiKey);
  }

  async getOrCreateSession(projectId: string): Promise<any> {
    // Check if session exists in memory
    if (this.sessions.has(projectId)) {
      return this.sessions.get(projectId);
    }

    // Check database for existing chat
    const existing = await this.db
      .prepare('SELECT * FROM chat_sessions WHERE project_id = ?')
      .bind(projectId)
      .first();

    const model = this.ai.getGenerativeModel({ 
      model: 'gemini-2.0-flash-exp',
      generationConfig: {
        responseMimeType: 'image/png'
      }
    });

    if (existing) {
      // Restore chat with history
      const chat = model.startChat({
        history: JSON.parse(existing.context || '[]')
      });
      this.sessions.set(projectId, chat);
      return chat;
    }

    // Create new chat
    const chat = model.startChat();
    this.sessions.set(projectId, chat);
    
    await this.db
      .prepare('INSERT INTO chat_sessions (id, project_id, turn_count) VALUES (?, ?, 0)')
      .bind(crypto.randomUUID(), projectId)
      .run();

    return chat;
  }

  async sendMessage(
    projectId: string, 
    message: string,
    images?: Array<{ data: string; mimeType: string }>
  ) {
    const chat = await this.getOrCreateSession(projectId);
    
    const parts = [message];
    if (images) {
      parts.push(...images.map(img => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data
        }
      })));
    }

    const result = await chat.sendMessage(parts);
    
    // Update turn count in database
    await this.db
      .prepare(`
        UPDATE chat_sessions 
        SET turn_count = turn_count + 1, 
            last_used_at = CURRENT_TIMESTAMP
        WHERE project_id = ?
      `)
      .bind(projectId)
      .run();

    return result.response;
  }
}
```

### 3.4 Cloudflare Images Integration (worker/storage/cloudflareImages.ts)
```typescript
// worker/storage/cloudflareImages.ts
export class CloudflareImagesClient {
  constructor(
    private accountId: string,
    private apiToken: string
  ) {}

  async upload(
    imageBuffer: Buffer,
    metadata: Record<string, any>
  ): Promise<{ id: string; url: string }> {
    const formData = new FormData();
    formData.append('file', new Blob([imageBuffer], { type: 'image/png' }));
    
    // Add metadata
    Object.entries(metadata).forEach(([key, value]) => {
      formData.append(`metadata[${key}]`, String(value));
    });

    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/images/v1`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiToken}`,
        },
        body: formData,
      }
    );

    const result = await response.json();
    
    if (!result.success) {
      throw new Error(`Failed to upload image: ${JSON.stringify(result.errors)}`);
    }

    return {
      id: result.result.id,
      url: result.result.variants[0], // Use the first variant URL
    };
  }

  async getImageUrl(imageId: string): Promise<string> {
    return `https://imagedelivery.net/${this.accountId}/${imageId}/public`;
  }
}
```

### 3.5 Edit Route Handler (worker/routes/edit.ts)
```typescript
// worker/routes/edit.ts
import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { ChatSessionManager } from '../gemini/chat';
import { CloudflareImagesClient } from '../storage/cloudflareImages';

const editSchema = z.object({
  projectId: z.string(),
  prompt: z.string(),
  parentImageId: z.string().optional(),
  additionalImageIds: z.array(z.string()).optional(),
  aspectRatio: z.enum(['1:1', '3:2', '4:5', '16:9', '9:16']).default('1:1'),
});

export const editRoute = new Hono();

editRoute.post('/', zValidator('json', editSchema), async (c) => {
  const { projectId, prompt, parentImageId, additionalImageIds, aspectRatio } = c.req.valid('json');
  const env = c.env;

  // Initialize services
  const chatManager = new ChatSessionManager(env.GEMINI_API_KEY, env.DB);
  const imagesClient = new CloudflareImagesClient(
    env.CLOUDFLARE_ACCOUNT_ID,
    env.CLOUDFLARE_IMAGES_TOKEN
  );

  try {
    // Fetch parent image if provided
    let images = [];
    if (parentImageId) {
      const parentImage = await env.DB
        .prepare('SELECT cloudflare_image_url FROM image_versions WHERE id = ?')
        .bind(parentImageId)
        .first();
      
      if (parentImage) {
        // Fetch image data from Cloudflare Images
        const imageResponse = await fetch(parentImage.cloudflare_image_url);
        const imageBuffer = await imageResponse.arrayBuffer();
        const base64 = btoa(String.fromCharCode(...new Uint8Array(imageBuffer)));
        
        images.push({
          data: base64,
          mimeType: 'image/png'
        });
      }
    }

    // Fetch additional images if provided
    if (additionalImageIds && additionalImageIds.length > 0) {
      for (const imageId of additionalImageIds) {
        const image = await env.DB
          .prepare('SELECT cloudflare_image_url FROM image_versions WHERE id = ?')
          .bind(imageId)
          .first();
        
        if (image) {
          const imageResponse = await fetch(image.cloudflare_image_url);
          const imageBuffer = await imageResponse.arrayBuffer();
          const base64 = btoa(String.fromCharCode(...new Uint8Array(imageBuffer)));
          
          images.push({
            data: base64,
            mimeType: 'image/png'
          });
        }
      }
    }

    // Send message to Gemini chat
    const response = await chatManager.sendMessage(
      projectId,
      prompt,
      images.length > 0 ? images : undefined
    );

    // Extract image from response
    let generatedImage = null;
    let diffSummary = '';
    
    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.text) {
        diffSummary += part.text;
      }
      if (part.inlineData?.mimeType?.startsWith('image/')) {
        generatedImage = Buffer.from(part.inlineData.data, 'base64');
      }
    }

    if (!generatedImage) {
      return c.json({ error: 'No image generated' }, 400);
    }

    // Upload to Cloudflare Images
    const uploadResult = await imagesClient.upload(generatedImage, {
      projectId,
      parentId: parentImageId || 'none',
      prompt,
      aspectRatio,
      model: 'gemini-2.0-flash-exp',
      timestamp: new Date().toISOString(),
    });

    // Store in database
    const versionId = crypto.randomUUID();
    await env.DB
      .prepare(`
        INSERT INTO image_versions (
          id, project_id, parent_id, cloudflare_image_id, 
          cloudflare_image_url, edit_prompt, aspect_ratio, metadata
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(
        versionId,
        projectId,
        parentImageId || null,
        uploadResult.id,
        uploadResult.url,
        prompt,
        aspectRatio,
        JSON.stringify({ diffSummary })
      )
      .run();

    return c.json({
      success: true,
      versionId,
      imageUrl: uploadResult.url,
      diffSummary,
      followupSuggestion: generateFollowupSuggestion(prompt),
    });

  } catch (error) {
    console.error('Edit error:', error);
    return c.json({ error: error.message }, 500);
  }
});

function generateFollowupSuggestion(prompt: string): string {
  // Simple suggestion generator - enhance this based on your needs
  const suggestions = [
    "Would you like to adjust the lighting?",
    "Should we try a different camera angle?",
    "Want to add more details to the background?",
    "How about modifying the color scheme?",
  ];
  return suggestions[Math.floor(Math.random() * suggestions.length)];
}
```

---

## 📋 Phase 4: Frontend Modifications

### 4.1 Update Gemini Service (src/services/geminiService.ts)
```typescript
// src/services/geminiService.ts
// REPLACE direct Gemini API calls with Worker API calls

export class GeminiService {
  private baseUrl = '/api'; // Uses same domain, proxied through Worker

  async generateImage(prompt: string, options?: any) {
    const response = await fetch(`${this.baseUrl}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: this.getProjectId(),
        prompt,
        aspectRatio: options?.aspectRatio || '1:1',
      }),
    });
    return response.json();
  }

  async editImage(imageId: string, prompt: string, options?: any) {
    const response = await fetch(`${this.baseUrl}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: this.getProjectId(),
        parentImageId: imageId,
        prompt,
        aspectRatio: options?.aspectRatio || '1:1',
        additionalImageIds: options?.referenceImages || [],
      }),
    });
    return response.json();
  }

  async getHistory(projectId: string) {
    const response = await fetch(`${this.baseUrl}/history/${projectId}`);
    return response.json();
  }

  private getProjectId(): string {
    // Get or create project ID from localStorage
    let projectId = localStorage.getItem('currentProjectId');
    if (!projectId) {
      projectId = crypto.randomUUID();
      localStorage.setItem('currentProjectId', projectId);
    }
    return projectId;
  }
}
```

### 4.2 Add Aspect Ratio Controls (src/components/AspectRatioSelector.tsx)
```tsx
// src/components/AspectRatioSelector.tsx
import React from 'react';

const ASPECT_RATIOS = [
  { value: '1:1', label: 'Square', size: '1024×1024' },
  { value: '3:2', label: 'Landscape', size: '1536×1024' },
  { value: '4:5', label: 'Portrait', size: '819×1024' },
  { value: '16:9', label: 'Widescreen', size: '1820×1024' },
  { value: '9:16', label: 'Mobile', size: '576×1024' },
] as const;

interface AspectRatioSelectorProps {
  value: string;
  onChange: (value: string) => void;
}

export function AspectRatioSelector({ value, onChange }: AspectRatioSelectorProps) {
  return (
    <div className="aspect-ratio-selector">
      <label className="block text-sm font-medium mb-2">Aspect Ratio</label>
      <div className="grid grid-cols-5 gap-2">
        {ASPECT_RATIOS.map((ratio) => (
          <button
            key={ratio.value}
            className={`px-3 py-2 rounded ${
              value === ratio.value
                ? 'bg-blue-500 text-white'
                : 'bg-gray-200 hover:bg-gray-300'
            }`}
            onClick={() => onChange(ratio.value)}
          >
            <div className="font-medium">{ratio.label}</div>
            <div className="text-xs opacity-75">{ratio.size}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
```

---

## 📋 Phase 5: UI/UX Enhancement (Inspired by Gemini Quickstart)

### 5.1 Adopt shadcn/ui
- **Task**: Integrate the `shadcn/ui` library into the Vite-based React project.
- **Rationale**: To provide a professional, consistent, and modern design system, replacing the basic default components. This accelerates UI development and ensures a high-quality user experience.
- **Action**:
  - Follow `shadcn/ui` installation instructions for Vite.
  - Replace existing components in `src/components/ui` (`Button`, `Input`, `Textarea`) with their `shadcn/ui` equivalents.
  - Utilize `shadcn/ui` for new components like dialogs, sliders, and tooltips.

### 5.2 Redesign Core Components
- **Task**: Refactor key components to improve usability and align with modern AI application patterns.
- **Rationale**: The user's interaction with the canvas, prompt input, and history is critical. A redesign will make the conversational editing flow more intuitive.
- **Actions**:
  - **`HistoryPanel.tsx`**: Transform the existing history list into a chat-like interface, similar to the `chat-messages.tsx` component in the quickstart. This should clearly distinguish between user prompts and AI-generated image responses.
  - **`PromptComposer.tsx`**: Enhance the prompt input area. Consider adding clear primary/secondary buttons for actions (e.g., "Generate", "Edit"), loading indicators, and potentially a mechanism for prompt suggestions.
  - **`ImageCanvas.tsx`**: Improve the layout to better handle loading states, errors, and potentially a side-by-side or overlay comparison between the previous and current image version.

### 5.3 Improve Overall Application Layout
- **Task**: Re-evaluate and update the main application layout in `App.tsx`.
- **Rationale**: A well-organized layout is crucial for managing the different parts of the application (canvas, controls, history) without overwhelming the user.
- **Action**:
  - Analyze the layout of the `gemini-image-editing-nextjs-quickstart` for inspiration.
  - Arrange the `ImageCanvas`, `PromptComposer`, and `HistoryPanel` in a logical, responsive, and intuitive manner. Consider using resizable panels for user customization.

---

## 📋 Phase 6: Build and Deployment

### 6.1 Update package.json scripts
```json
{
  "scripts": {
    "dev": "wrangler dev --local",
    "build": "vite build",
    "deploy": "npm run build && wrangler deploy",
    "preview": "wrangler dev",
    "db:migrate": "wrangler d1 migrations apply nano-banana-db"
  }
}
```

### 6.2 Build the React App
```bash
npm run build
```

### 6.3 Setup Cloudflare Resources
```bash
# Create D1 Database
wrangler d1 create nano-banana-db

# Create R2 Bucket (optional, for raw storage)
wrangler r2 bucket create nano-banana-images

# Set secrets
wrangler secret put GEMINI_API_KEY
wrangler secret put CLOUDFLARE_IMAGES_TOKEN
wrangler secret put CLOUDFLARE_API_TOKEN
```

### 6.4 Deploy to Workers
```bash
# Deploy to production
npm run deploy

# Your app will be available at:
# https://nano-banana-editor.YOUR-SUBDOMAIN.workers.dev
```

---

## 📋 Phase 7: Testing and Validation

### 7.1 Test Checklist
- [ ] Frontend loads correctly at Workers URL
- [ ] Generate image works without exposing API key
- [ ] Edit image maintains context through chat sessions
- [ ] Version history is stored in D1
- [ ] Images are uploaded to Cloudflare Images
- [ ] Aspect ratio controls work correctly
- [ ] Multi-image composition works
- [ ] No CORS errors

### 7.2 Security Validation
- [ ] Check browser DevTools Network tab - no Gemini API key visible
- [ ] All API calls go through /api/* routes
- [ ] Secrets are properly stored in Workers secrets
- [ ] No sensitive data in client-side code

---

## 🎨 Enhanced Features from Cookbook

### Multi-Turn Conversation Flow
```typescript
// Maintain context across edits
1. User: "Create a modern living room"
2. System: [generates base image]
3. User: "Add a fireplace on the left wall"
4. System: [edits with context of room layout]
5. User: "Make it cozier with warm lighting"
6. System: [adjusts lighting while preserving fireplace]
```

### Style Transfer Implementation
```typescript
// Allow users to upload style reference
const styleTransfer = await geminiClient.editWithImages(
  "Apply the style of the second image to the first",
  [
    { data: targetImageBase64, mimeType: 'image/png' },
    { data: styleImageBase64, mimeType: 'image/png' }
  ]
);
```

### Consistent Subject Across Versions
```typescript
// Keep the same "character" across edits
const consistentEdit = await chatSession.sendMessage(
  "Keep the same room layout but change to evening lighting",
  [previousVersionImage]
);
```

---

## 🚀 Optional Enhancements

### 1. Add WebSocket for Real-time Updates
```typescript
// worker/websocket.ts
export class WebSocketHandler {
  async handleWebSocket(request: Request, env: Env) {
    const { 0: client, 1: server } = new WebSocketPair();
    // Handle real-time generation progress
    return new Response(null, { status: 101, webSocket: client });
  }
}
```

### 2. Add Caching Layer
```typescript
// Use Workers KV for prompt caching
await env.PROMPT_CACHE.put(
  promptHash,
  imageId,
  { expirationTtl: 86400 } // 24 hours
);
```

### 3. Add Analytics
```typescript
// Track usage with Workers Analytics Engine
env.ANALYTICS.writeDataPoint({
  blobs: [projectId, 'image_generation'],
  doubles: [Date.now(), 1],
});
```

---

## 📚 Resources

- [Cloudflare Workers Docs](https://developers.cloudflare.com/workers/)
- [Gemini API Docs](https://ai.google.dev/gemini-api/docs)
- [Cloudflare Images API](https://developers.cloudflare.com/images/)
- [D1 Database Docs](https://developers.cloudflare.com/d1/)
- [Original NanoBananaEditor](https://github.com/markfulton/NanoBananaEditor)

---

## 🎯 Success Criteria

✅ No API keys exposed to client
✅ All images stored in Cloudflare Images with metadata
✅ Version history tracked in D1
✅ Chat sessions maintain context
✅ Multiple aspect ratios supported
✅ Multi-image composition working
✅ Deployed and accessible via Workers URL

---

## 📝 Next Steps After Implementation

1. **Custom Domain**: Add custom domain via Cloudflare dashboard
2. **Rate Limiting**: Implement rate limiting rules
3. **User Authentication**: Add Cloudflare Access or custom auth
4. **Premium Features**: Add subscription tiers with Workers Durable Objects
5. **Performance**: Add caching strategies and optimize bundle size

---

This plan provides a complete path from the current NanoBananaEditor to a production-ready Cloudflare Workers deployment with all the Gemini cookbook patterns integrated.
