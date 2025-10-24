// worker/gemini/complete-implementation.ts
// Complete Gemini Integration with Cookbook Patterns
// This file contains the full implementation of all Gemini features

import { GoogleGenerativeAI } from '@google/generative-ai';

// ============================================
// CORE GEMINI CLIENT
// ============================================

export class GeminiImageEditor {
  private ai: GoogleGenerativeAI;
  private model: any;
  private chatSessions: Map<string, any> = new Map();
  
  // Aspect ratios from the cookbook with exact dimensions
  private readonly ASPECT_RATIOS = {
    '1:1': { width: 1024, height: 1024 },
    '3:2': { width: 1536, height: 1024 },
    '4:5': { width: 819, height: 1024 },
    '16:9': { width: 1820, height: 1024 },
    '9:16': { width: 576, height: 1024 },
  };

  constructor(private apiKey: string) {
    this.ai = new GoogleGenerativeAI(apiKey);
    this.model = this.ai.getGenerativeModel({ 
      model: 'gemini-2.0-flash-exp'
    });
  }

  // ============================================
  // PATTERN 1: Simple Generation (from cookbook)
  // ============================================
  
  async generateImage(
    prompt: string, 
    aspectRatio: keyof typeof this.ASPECT_RATIOS = '1:1'
  ): Promise<GenerationResult> {
    const model = this.ai.getGenerativeModel({
      model: 'gemini-2.0-flash-exp',
      generationConfig: {
        responseMimeType: 'image/png',
        imageConfig: { aspectRatio }
      }
    });

    const result = await model.generateContent(prompt);
    return this.extractImageAndText(result.response);
  }

  // ============================================
  // PATTERN 2: Chat Mode for Contextual Edits (RECOMMENDED per cookbook)
  // ============================================
  
  async getOrCreateChatSession(sessionId: string, basePrompt?: string) {
    if (this.chatSessions.has(sessionId)) {
      return this.chatSessions.get(sessionId);
    }

    const model = this.ai.getGenerativeModel({
      model: 'gemini-2.0-flash-exp',
      generationConfig: {
        responseMimeType: 'image/png'
      }
    });

    const chat = model.startChat({
      history: basePrompt ? [
        {
          role: 'user',
          parts: [{ text: basePrompt }]
        }
      ] : []
    });

    this.chatSessions.set(sessionId, chat);
    return chat;
  }

  async chatEdit(
    sessionId: string,
    prompt: string,
    images?: Array<{ data: string; mimeType: string }>,
    aspectRatio: keyof typeof this.ASPECT_RATIOS = '1:1'
  ): Promise<GenerationResult> {
    const chat = await this.getOrCreateChatSession(sessionId);
    
    // Build message parts
    const parts: any[] = [{ text: prompt }];
    
    if (images) {
      parts.push(...images.map(img => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data
        }
      })));
    }

    // Send message with images
    const result = await chat.sendMessage(parts);
    return this.extractImageAndText(result.response);
  }

  // ============================================
  // PATTERN 3: Multi-Image Composition (from cookbook)
  // ============================================
  
  async composeImages(
    prompt: string,
    images: Array<{ data: string; mimeType: string; role?: string }>,
    aspectRatio: keyof typeof this.ASPECT_RATIOS = '1:1'
  ): Promise<GenerationResult> {
    const model = this.ai.getGenerativeModel({
      model: 'gemini-2.0-flash-exp',
      generationConfig: {
        responseMimeType: 'image/png',
        imageConfig: { aspectRatio }
      }
    });

    // Build structured prompt with image roles
    let structuredPrompt = prompt;
    if (images.some(img => img.role)) {
      structuredPrompt = `${prompt}\n\nImage roles:\n`;
      images.forEach((img, idx) => {
        if (img.role) {
          structuredPrompt += `- Image ${idx + 1}: ${img.role}\n`;
        }
      });
    }

    const contents = [
      { text: structuredPrompt },
      ...images.map(img => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data
        }
      }))
    ];

    const result = await model.generateContent(contents);
    return this.extractImageAndText(result.response);
  }

  // ============================================
  // PATTERN 4: Style Transfer (from cookbook)
  // ============================================
  
  async styleTransfer(
    contentImage: { data: string; mimeType: string },
    styleImage: { data: string; mimeType: string },
    prompt?: string,
    aspectRatio: keyof typeof this.ASPECT_RATIOS = '1:1'
  ): Promise<GenerationResult> {
    const model = this.ai.getGenerativeModel({
      model: 'gemini-2.0-flash-exp',
      generationConfig: {
        responseMimeType: 'image/png',
        imageConfig: { aspectRatio }
      }
    });

    const transferPrompt = prompt || 
      "Apply the artistic style of the second image to the content of the first image. " +
      "Preserve the structure and composition of the first image while adopting the colors, " +
      "textures, and artistic techniques of the second image.";

    const contents = [
      { text: transferPrompt },
      {
        inlineData: {
          mimeType: contentImage.mimeType,
          data: contentImage.data
        }
      },
      {
        inlineData: {
          mimeType: styleImage.mimeType,
          data: styleImage.data
        }
      }
    ];

    const result = await model.generateContent(contents);
    return this.extractImageAndText(result.response);
  }

  // ============================================
  // PATTERN 5: Character/Subject Consistency (from cookbook)
  // ============================================
  
  async maintainConsistency(
    referenceImage: { data: string; mimeType: string },
    newPrompt: string,
    sessionId: string,
    aspectRatio: keyof typeof this.ASPECT_RATIOS = '1:1'
  ): Promise<GenerationResult> {
    // Use chat mode to maintain consistency
    const chat = await this.getOrCreateChatSession(sessionId);
    
    const consistencyPrompt = 
      `Using the subject/character from the provided image, ${newPrompt}. ` +
      `Maintain all distinguishing features, proportions, and characteristics ` +
      `of the original subject while fulfilling the new request.`;

    const parts = [
      { text: consistencyPrompt },
      {
        inlineData: {
          mimeType: referenceImage.mimeType,
          data: referenceImage.data
        }
      }
    ];

    const result = await chat.sendMessage(parts);
    return this.extractImageAndText(result.response);
  }

  // ============================================
  // PATTERN 6: Edit with Mask Intent (semantic, no actual mask needed)
  // ============================================
  
  async editWithRegion(
    image: { data: string; mimeType: string },
    regionDescription: string,
    editPrompt: string,
    aspectRatio: keyof typeof this.ASPECT_RATIOS = '1:1'
  ): Promise<GenerationResult> {
    const model = this.ai.getGenerativeModel({
      model: 'gemini-2.0-flash-exp',
      generationConfig: {
        responseMimeType: 'image/png',
        imageConfig: { aspectRatio }
      }
    });

    // Gemini understands semantic region descriptions
    const semanticPrompt = 
      `In this image, focus on the ${regionDescription}. ${editPrompt}. ` +
      `Keep everything else in the image unchanged.`;

    const contents = [
      { text: semanticPrompt },
      {
        inlineData: {
          mimeType: image.mimeType,
          data: image.data
        }
      }
    ];

    const result = await model.generateContent(contents);
    return this.extractImageAndText(result.response);
  }

  // ============================================
  // UTILITY: Extract Image and Text from Response
  // ============================================
  
  private extractImageAndText(response: any): GenerationResult {
    const result: GenerationResult = {
      image: null,
      text: '',
      metadata: {}
    };

    const parts = response.candidates?.[0]?.content?.parts || [];
    
    for (const part of parts) {
      if (part.text) {
        result.text += part.text;
      }
      if (part.inlineData?.mimeType?.startsWith('image/')) {
        result.image = {
          data: part.inlineData.data,
          mimeType: part.inlineData.mimeType
        };
      }
    }

    // Extract any structured data from text (if present)
    result.metadata = this.parseMetadataFromText(result.text);
    
    return result;
  }

  private parseMetadataFromText(text: string): Record<string, any> {
    const metadata: Record<string, any> = {};
    
    // Look for common patterns in Gemini responses
    const titleMatch = text.match(/Title:\s*(.+)/i);
    if (titleMatch) metadata.title = titleMatch[1].trim();
    
    const descMatch = text.match(/Description:\s*(.+)/i);
    if (descMatch) metadata.description = descMatch[1].trim();
    
    // Extract any JSON blocks if present
    const jsonMatch = text.match(/```json\n([\s\S]+?)\n```/);
    if (jsonMatch) {
      try {
        metadata.structured = JSON.parse(jsonMatch[1]);
      } catch (e) {
        // Invalid JSON, ignore
      }
    }
    
    return metadata;
  }
}

// ============================================
// TYPES
// ============================================

interface GenerationResult {
  image: {
    data: string;  // base64
    mimeType: string;
  } | null;
  text: string;
  metadata: Record<string, any>;
}

// ============================================
// CLOUDFLARE WORKER INTEGRATION
// ============================================

export class GeminiWorkerHandler {
  private editor: GeminiImageEditor;
  private db: D1Database;
  private imagesApi: CloudflareImagesAPI;

  constructor(env: WorkerEnv) {
    this.editor = new GeminiImageEditor(env.GEMINI_API_KEY);
    this.db = env.DB;
    this.imagesApi = new CloudflareImagesAPI(
      env.CLOUDFLARE_ACCOUNT_ID,
      env.CLOUDFLARE_IMAGES_TOKEN
    );
  }

  // ============================================
  // HANDLER: Generate New Image
  // ============================================
  
  async handleGenerate(request: Request): Promise<Response> {
    const { prompt, aspectRatio = '1:1', projectId } = await request.json();

    try {
      // Generate image
      const result = await this.editor.generateImage(prompt, aspectRatio);
      
      if (!result.image) {
        return new Response(JSON.stringify({ 
          error: 'No image generated' 
        }), { status: 400 });
      }

      // Convert base64 to buffer
      const imageBuffer = Buffer.from(result.image.data, 'base64');
      
      // Upload to Cloudflare Images
      const uploaded = await this.imagesApi.upload(imageBuffer, {
        projectId,
        prompt,
        aspectRatio,
        generatedText: result.text
      });

      // Store in database
      const versionId = crypto.randomUUID();
      await this.storeVersion({
        id: versionId,
        projectId,
        cloudflareImageId: uploaded.id,
        cloudflareImageUrl: uploaded.url,
        editPrompt: prompt,
        aspectRatio,
        metadata: result.metadata
      });

      return new Response(JSON.stringify({
        success: true,
        versionId,
        imageUrl: uploaded.url,
        explanation: result.text,
        metadata: result.metadata
      }), {
        headers: { 'Content-Type': 'application/json' }
      });

    } catch (error) {
      console.error('Generation error:', error);
      return new Response(JSON.stringify({ 
        error: error.message 
      }), { status: 500 });
    }
  }

  // ============================================
  // HANDLER: Chat-based Edit
  // ============================================
  
  async handleChatEdit(request: Request): Promise<Response> {
    const { 
      projectId, 
      sessionId, 
      prompt, 
      parentImageId,
      additionalImageIds = [],
      aspectRatio = '1:1'
    } = await request.json();

    try {
      // Fetch images from database
      const images = await this.fetchImagesForEdit(
        parentImageId, 
        additionalImageIds
      );

      // Perform chat edit
      const result = await this.editor.chatEdit(
        sessionId || projectId, // Use projectId as sessionId if not provided
        prompt,
        images,
        aspectRatio
      );

      if (!result.image) {
        return new Response(JSON.stringify({ 
          error: 'No image generated' 
        }), { status: 400 });
      }

      // Upload and store
      const imageBuffer = Buffer.from(result.image.data, 'base64');
      const uploaded = await this.imagesApi.upload(imageBuffer, {
        projectId,
        sessionId,
        prompt,
        aspectRatio,
        parentImageId
      });

      const versionId = crypto.randomUUID();
      await this.storeVersion({
        id: versionId,
        projectId,
        parentId: parentImageId,
        cloudflareImageId: uploaded.id,
        cloudflareImageUrl: uploaded.url,
        editPrompt: prompt,
        aspectRatio,
        metadata: result.metadata
      });

      return new Response(JSON.stringify({
        success: true,
        versionId,
        imageUrl: uploaded.url,
        explanation: result.text,
        metadata: result.metadata,
        suggestedNext: this.generateNextSuggestion(prompt, result.text)
      }), {
        headers: { 'Content-Type': 'application/json' }
      });

    } catch (error) {
      console.error('Chat edit error:', error);
      return new Response(JSON.stringify({ 
        error: error.message 
      }), { status: 500 });
    }
  }

  // ============================================
  // HANDLER: Style Transfer
  // ============================================
  
  async handleStyleTransfer(request: Request): Promise<Response> {
    const { 
      contentImageId, 
      styleImageId, 
      prompt,
      projectId,
      aspectRatio = '1:1'
    } = await request.json();

    try {
      // Fetch both images
      const [contentImage, styleImage] = await Promise.all([
        this.fetchImage(contentImageId),
        this.fetchImage(styleImageId)
      ]);

      // Perform style transfer
      const result = await this.editor.styleTransfer(
        contentImage,
        styleImage,
        prompt,
        aspectRatio
      );

      if (!result.image) {
        return new Response(JSON.stringify({ 
          error: 'Style transfer failed' 
        }), { status: 400 });
      }

      // Upload and store result
      const imageBuffer = Buffer.from(result.image.data, 'base64');
      const uploaded = await this.imagesApi.upload(imageBuffer, {
        projectId,
        operation: 'style_transfer',
        contentImageId,
        styleImageId,
        prompt: prompt || 'style_transfer'
      });

      const versionId = crypto.randomUUID();
      await this.storeVersion({
        id: versionId,
        projectId,
        parentId: contentImageId,
        cloudflareImageId: uploaded.id,
        cloudflareImageUrl: uploaded.url,
        editPrompt: `Style transfer from ${styleImageId}`,
        aspectRatio,
        metadata: {
          ...result.metadata,
          operation: 'style_transfer',
          styleSource: styleImageId
        }
      });

      return new Response(JSON.stringify({
        success: true,
        versionId,
        imageUrl: uploaded.url,
        explanation: result.text
      }), {
        headers: { 'Content-Type': 'application/json' }
      });

    } catch (error) {
      console.error('Style transfer error:', error);
      return new Response(JSON.stringify({ 
        error: error.message 
      }), { status: 500 });
    }
  }

  // ============================================
  // HANDLER: Multi-Image Composition
  // ============================================
  
  async handleComposition(request: Request): Promise<Response> {
    const { 
      prompt,
      imageSpecs, // Array of { id: string, role?: string }
      projectId,
      aspectRatio = '1:1'
    } = await request.json();

    try {
      // Fetch all images with their roles
      const images = await Promise.all(
        imageSpecs.map(async (spec: any) => {
          const image = await this.fetchImage(spec.id);
          return { ...image, role: spec.role };
        })
      );

      // Perform composition
      const result = await this.editor.composeImages(
        prompt,
        images,
        aspectRatio
      );

      if (!result.image) {
        return new Response(JSON.stringify({ 
          error: 'Composition failed' 
        }), { status: 400 });
      }

      // Upload and store
      const imageBuffer = Buffer.from(result.image.data, 'base64');
      const uploaded = await this.imagesApi.upload(imageBuffer, {
        projectId,
        operation: 'composition',
        sourceImages: imageSpecs.map((s: any) => s.id),
        prompt
      });

      const versionId = crypto.randomUUID();
      await this.storeVersion({
        id: versionId,
        projectId,
        cloudflareImageId: uploaded.id,
        cloudflareImageUrl: uploaded.url,
        editPrompt: prompt,
        aspectRatio,
        metadata: {
          ...result.metadata,
          operation: 'composition',
          sources: imageSpecs
        }
      });

      return new Response(JSON.stringify({
        success: true,
        versionId,
        imageUrl: uploaded.url,
        explanation: result.text
      }), {
        headers: { 'Content-Type': 'application/json' }
      });

    } catch (error) {
      console.error('Composition error:', error);
      return new Response(JSON.stringify({ 
        error: error.message 
      }), { status: 500 });
    }
  }

  // ============================================
  // HELPER: Database Operations
  // ============================================
  
  private async storeVersion(data: any) {
    await this.db.prepare(`
      INSERT INTO image_versions (
        id, project_id, parent_id, cloudflare_image_id,
        cloudflare_image_url, edit_prompt, aspect_ratio, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      data.id,
      data.projectId,
      data.parentId || null,
      data.cloudflareImageId,
      data.cloudflareImageUrl,
      data.editPrompt,
      data.aspectRatio,
      JSON.stringify(data.metadata || {})
    ).run();
  }

  private async fetchImage(imageId: string): Promise<any> {
    const record = await this.db
      .prepare('SELECT cloudflare_image_url FROM image_versions WHERE id = ?')
      .bind(imageId)
      .first();
    
    if (!record) {
      throw new Error(`Image ${imageId} not found`);
    }

    const response = await fetch(record.cloudflare_image_url);
    const arrayBuffer = await response.arrayBuffer();
    const base64 = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));
    
    return {
      data: base64,
      mimeType: 'image/png'
    };
  }

  private async fetchImagesForEdit(
    parentId?: string, 
    additionalIds: string[] = []
  ): Promise<any[]> {
    const images = [];
    
    if (parentId) {
      images.push(await this.fetchImage(parentId));
    }
    
    for (const id of additionalIds) {
      images.push(await this.fetchImage(id));
    }
    
    return images;
  }

  private generateNextSuggestion(prompt: string, response: string): string {
    // Smart suggestion based on what was just done
    const suggestions = {
      lighting: [
        "Adjust the lighting to golden hour",
        "Add dramatic shadows",
        "Make it brighter and more vibrant"
      ],
      style: [
        "Make it more photorealistic",
        "Apply a watercolor effect",
        "Give it a cinematic look"
      ],
      details: [
        "Add more details to the background",
        "Enhance the textures",
        "Add some atmospheric elements"
      ]
    };

    // Simple keyword matching for suggestions
    if (prompt.toLowerCase().includes('room') || prompt.toLowerCase().includes('interior')) {
      return suggestions.lighting[Math.floor(Math.random() * suggestions.lighting.length)];
    } else if (prompt.toLowerCase().includes('style') || prompt.toLowerCase().includes('artistic')) {
      return suggestions.style[Math.floor(Math.random() * suggestions.style.length)];
    } else {
      return suggestions.details[Math.floor(Math.random() * suggestions.details.length)];
    }
  }
}

// ============================================
// CLOUDFLARE IMAGES API CLIENT
// ============================================

class CloudflareImagesAPI {
  constructor(
    private accountId: string,
    private apiToken: string
  ) {}

  async upload(imageBuffer: Buffer, metadata: Record<string, any>) {
    const formData = new FormData();
    formData.append('file', new Blob([imageBuffer], { type: 'image/png' }));
    
    Object.entries(metadata).forEach(([key, value]) => {
      if (typeof value === 'object') {
        formData.append(`metadata[${key}]`, JSON.stringify(value));
      } else {
        formData.append(`metadata[${key}]`, String(value));
      }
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
      throw new Error(`Upload failed: ${JSON.stringify(result.errors)}`);
    }

    return {
      id: result.result.id,
      url: result.result.variants[0]
    };
  }
}

// ============================================
// TYPES
// ============================================

interface WorkerEnv {
  DB: D1Database;
  GEMINI_API_KEY: string;
  CLOUDFLARE_ACCOUNT_ID: string;
  CLOUDFLARE_IMAGES_TOKEN: string;
}

// ============================================
// EXPORT FOR WORKER
// ============================================

export function createGeminiHandler(env: WorkerEnv) {
  return new GeminiWorkerHandler(env);
}
