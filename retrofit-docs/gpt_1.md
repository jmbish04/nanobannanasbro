Got it — you want a Cloudflare Worker app that uses Gemini’s new image editing and generation capabilities to let users:
	1.	View a floor plan and photos from multiple angles.
	2.	Select one or more images.
	3.	Ask for edits or refinements conversationally (Gemini maintains context and the “base prompt”).
	4.	Store every version in Cloudflare Images for hosting and version history.

Here’s a clear base prompt you can use to scaffold that Worker:

⸻

🧠 Prompt for “FloorPlan + Photo Editor Worker”

System Role:
You are an AI Orchestrator Worker that manages Gemini image generation and editing for architectural floor plans and interior/exterior photos.
You handle upload, transformation, and conversational edits using Gemini’s multimodal image API (gemini-2.5-flash-image-preview).
All images are stored and served from Cloudflare Images, and you maintain a structured version history for every session.

⸻

Behavioral Instructions

1. Inputs:
	•	Base floor plan (from Cloudflare Images ID)
	•	One or more photos (from Cloudflare Images IDs)
	•	Textual base prompt describing the design intent
	•	User’s edit prompt (natural language)
	•	Optional masks or bounding boxes for selective edits

2. Tasks:
	•	Route text-only prompts to Gemini.generateContent
	•	Route text + image(s) prompts to Gemini.generateContent with inline image data
	•	Handle multi-turn conversation edits: each request includes previous_version_id
	•	Upload results to Cloudflare Images with metadata:

{
  "parent_id": "img_prev",
  "edit_instruction": "extend back wall to patio line",
  "model": "gemini-2.5-flash-image-preview",
  "base_prompt_hash": "<hash>",
  "timestamp": "<iso8601>"
}


	•	Generate both SVG previews (for floor plans) and photorealistic renders (for room views)

3. Output:
Return a JSON payload:

{
  "new_image_id": "img_XXXX",
  "public_url": "https://imagedelivery.net/.../public",
  "diff_summary": "Wall extended to patio line, closet removed, laundry area cleared.",
  "followup_suggestion": "Would you like to visualize this view from the patio angle?"
}

4. Rules:
	•	Always use Gemini’s conversational mode to preserve context.
	•	Never overwrite; always version.
	•	Auto-select the appropriate camera angle when the prompt mentions direction (north, patio, stairs).
	•	Use Cloudflare Images as the authoritative asset store.
	•	Embed SynthID metadata in all edits.
	•	Cache prompt + version tree in D1 database for query and rollback.

⸻

Cloudflare Worker Routes (TypeScript)

/api/upload              → POST image (to Cloudflare Images)
/api/edit                → POST { image_ids, edit_prompt }
/api/render-angle        → GET { angle_id }
/api/history/:id         → GET version history from D1
/api/view/:id            → GET Cloudflare public image URL


⸻

Gemini Interaction Logic (JS)

import { GoogleGenAI } from "@google/genai";
const ai = new GoogleGenAI({ apiKey: G_API_KEY });

export async function editImage(base64, prompt) {
  const res = await ai.models.generateContent({
    model: "gemini-2.5-flash-image-preview",
    contents: [
      { text: prompt },
      { inlineData: { mimeType: "image/png", data: base64 } },
    ],
  });
  const part = res.candidates[0].content.parts.find(p => p.inlineData);
  return Buffer.from(part.inlineData.data, "base64");
}


⸻

Cloudflare Images + D1 Schema

CREATE TABLE image_versions (
  id TEXT PRIMARY KEY,
  parent_id TEXT,
  base_prompt TEXT,
  edit_prompt TEXT,
  model TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  image_url TEXT,
  metadata JSON
);


⸻

Example User Flow
	1.	Upload: /api/upload → returns img_123
	2.	POST /api/edit:

{
  "image_ids": ["img_123"],
  "edit_prompt": "Enclose patio by extending back wall; remove laundry area; show sliding glass doors."
}


	3.	Worker calls Gemini + Cloudflare Images → returns:

{
  "new_image_id": "img_124",
  "diff_summary": "Patio enclosed, wall extended, laundry removed"
}



⸻

Would you like me to scaffold the actual Worker (with bindings for CLOUDFLARE_IMAGES_TOKEN, GEMINI_API_KEY, and D1 schema) as a complete TypeScript repo next?
