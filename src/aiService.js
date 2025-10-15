/***********************************************************************
 * AIService – A thin wrapper around OpenAI, Gemini / Gemini‑Pro,
 * and an Ollama instance.
 *
 *   •  One‑time async initialisation (AIService.init()).
 *   •  Automatic provider selection – primary + optional fallback.
 *   •  Unified JSON‑only responses (no markdown code blocks).
 *   •  Safe error handling with retry.
 ***********************************************************************/
import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';
import axios from 'axios';
import { config } from './config.js';
import logger from './logger.js';

class AIService {
  /* ------------------------------------------------------------------*/
  /*   Construction – no async work                                 */
  /* ------------------------------------------------------------------*/
  constructor() {
    /** Provider instances – created during init() */
    this.openai = null;
    this.gemini = null;
    this.ollama = null;

    /** Current provider name: 'ollama' | 'openai' | 'gemini'  */
    this.currentProvider = config.ai?.primaryProvider ?? 'ollama';

    /** Optional fallback enabled in config.ai.fallbackEnabled */
    this.fallbackEnabled = config.ai?.fallbackEnabled ?? false;
  }

  /* ------------------------------------------------------------------*/
  /*   One‑time async initialisation                                 */
  /* ------------------------------------------------------------------*/
  async init() {
    await this.initializeProviders();
    this.choosePrimaryProvider();
  }

  /* ------------------------------------------------------------------*/
  /*   Initialise all potential providers                            */
  /* ------------------------------------------------------------------*/
  async initializeProviders() {
    /** =============================================================== */
    /*   Ollama                                                       */
    /* =============================================================== */
    if (config.ai?.ollama?.enabled) {
      const { baseUrl = 'http://localhost:11434', model = 'llama3.1' } =
        config.ai.ollama;
      this.ollama = { baseUrl, model };
      logger.info(`Ollama provider initialized – model: ${model}`);
    } else {
      logger.info('Ollama provider disabled in config');
    }

    /** =============================================================== */
    /*   OpenAI                                                       */
    /* =============================================================== */
    const { apiKey = '' } = config.ai?.openai ?? {};
    if (apiKey && apiKey !== 'your_openai_api_key') {
      try {
        this.openai = new OpenAI({ apiKey });
        logger.info('OpenAI provider initialized');
      } catch (e) {
        logger.warn(`OpenAI initialisation failed – ${e.message}`);
        this.openai = null;
      }
    } else {
      logger.warn('OpenAI API key not provided or placeholder');
    }

    /** =============================================================== */
    /*   Gemini                                                      */
    /* =============================================================== */
    const { apiKey: geminiKey = '' } = config.ai?.gemini ?? {};
    if (geminiKey && geminiKey !== 'your_google_api_key') {
      try {
        this.gemini = new GoogleGenerativeAI(geminiKey);
        logger.info('Gemini provider initialized');
      } catch (e) {
        logger.warn(`Gemini initialisation failed – ${e.message}`);
        this.gemini = null;
      }
    } else {
      logger.warn('Gemini API key not provided or placeholder');
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Pick the best provider – primary first, then fallback.         */
  /* ------------------------------------------------------------------*/
  choosePrimaryProvider() {
    const providers = {
      ollama: !!this.ollama,
      openai: !!this.openai,
      gemini: !!this.gemini,
    };

    if (providers[this.currentProvider]) {
      logger.info(`Using configured primary provider: ${this.currentProvider}`);
      return;
    }

    logger.warn(
      `Primary provider (${this.currentProvider}) is not available – choosing fallback`
    );

    if (providers.ollama) {
      this.currentProvider = 'ollama';
    } else if (providers.gemini) {
      this.currentProvider = 'gemini';
    } else if (providers.openai) {
      this.currentProvider = 'openai';
    } else {
      const err = new Error(
        'No AI provider is available; check your config and API keys'
      );
      logger.error(err.message);
      throw err;
    }

    logger.info(`Fallback provider selected: ${this.currentProvider}`);
  }

  /* ------------------------------------------------------------------*/
  /*   Public wrapper – returns a normalised JSON string            */
  /* ------------------------------------------------------------------*/
  async generateText(prompt, options = {}) {
    const maxRetries = config.ai?.maxRetries ?? 2;
    let currentProvider = this.currentProvider;
    let lastError = null;
    const tried = new Set();

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      if (tried.has(currentProvider)) {
        // All providers exhausted – stop early.
        break;
      }
      tried.add(currentProvider);
      try {
        if (currentProvider === 'ollama') {
          return await this.generateWithOllama(prompt, options);
        }
        if (currentProvider === 'openai') {
          return await this.generateWithOpenAI(prompt, options);
        }
        if (currentProvider === 'gemini') {
          return await this.generateWithGemini(prompt, options);
        }
      } catch (e) {
        lastError = e;
        logger.warn(
          `Attempt ${attempt + 1} failed on provider ${currentProvider}: ${e.message}`
        );
        if (!this.fallbackEnabled) break;
        // Switch to a different provider for the next attempt
        currentProvider = this.pickNextProvider(currentProvider);
      }
    }

    const errMsg = `All providers failed. Last error: ${lastError?.message ?? 'unknown'}`;
    logger.error(errMsg);
    throw new Error(errMsg);
  }

  /* ------------------------------------------------------------------*/
  /*   Helper – next provider in the order 'ollama' → 'openai' → 'gemini'   */
  /* ------------------------------------------------------------------*/
  pickNextProvider(current) {
    const order = ['ollama', 'openai', 'gemini'];
    const idx = order.indexOf(current);
    for (let i = 1; i < order.length; i++) {
      const candidate = order[(idx + i) % order.length];
      if (candidate === 'ollama' && this.ollama) return 'ollama';
      if (candidate === 'openai' && this.openai) return 'openai';
      if (candidate === 'gemini' && this.gemini) return 'gemini';
    }
    // If nothing else is available, stay with current
    return current;
  }

  /* ------------------------------------------------------------------*/
  /*   Provider specific wrappers                                     */
  /* ------------------------------------------------------------------*/
  async generateWithOpenAI(prompt, options = {}) {
    const {
      model = 'gpt-3.5-turbo',
      temperature = 0.7,
      maxTokens = 1000,
      systemPrompt = 'You are an AI assistant that analyzes social media posts to determine which ones would benefit from helpful engagement. Always respond with valid JSON only.',
    } = options;

    const response = await this.openai.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt },
      ],
      temperature,
      max_tokens: maxTokens,
    });

    return response.choices[0].message.content.trim();
  }

  async generateWithGemini(prompt, options = {}) {
    const {
      model = 'gemini-1.5-flash',
      temperature = 0.7,
      maxTokens = 1000,
      systemPrompt = 'You are an AI assistant that analyzes social media posts to determine which ones would benefit from helpful engagement. Always respond with valid JSON only.',
    } = options;

    const geminiModel = this.gemini.getGenerativeModel({
      model,
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
      },
    });

    const fullPrompt = `${systemPrompt}\n\n${prompt}`;
    const result = await geminiModel.generateContent(fullPrompt);
    const response = result.response;
    const text = await response.text();

    return this.cleanMarkdownCodeBlocks(text);
  }

  async generateWithOllama(prompt, options = {}) {
    const {
      model = this.ollama.model,
      temperature = 0.7,
      maxTokens = 1000,
      systemPrompt = 'You are an AI assistant that analyzes social media posts to determine which ones would benefit from helpful engagement. Always respond with valid JSON only.',
    } = options;

    const fullPrompt = `${systemPrompt}\n\n${prompt}`;

    // Ollama requires a POST to /api/generate
    const resp = await axios.post(`${this.ollama.baseUrl}/api/generate`, {
      model,
      prompt: fullPrompt,
      stream: false,
      options: {
        temperature,
        num_predict: maxTokens,
      },
    }, {
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' },
    });

    if (!resp.data || !resp.data.response) {
      throw new Error('Invalid response from Ollama');
    }

    return this.cleanMarkdownCodeBlocks(resp.data.response.trim());
  }

  /* ------------------------------------------------------------------*/
  /*   Helper – strip any markdown code‑block wrappers                */
  /* ------------------------------------------------------------------*/
  cleanMarkdownCodeBlocks(text) {
    if (!text) return text;
    return text
      .replace(/^```(json)?\s*/gm, '')
      .replace(/```\s*$/gm, '')
      .replace(/^```.+\n?/gm, '')
      .replace(/```.+$/gm, '')
      .trim();
  }

  /* ------------------------------------------------------------------*/
  /*   High‑level AI helpers used by the agent                        */
  /* ------------------------------------------------------------------*/
   /**
   * Analyze posts and decide interactions
   */
  async analyzePosts(posts) {
    const prompt = `
        Analyze these X posts and determine which ones would benefit from engagement. Consider:

        1. Is it asking a question?
        2. Is it seeking opinions or advice?
        3. Is it requesting help?
        4. Would a helpful comment add value?
        5. Is it appropriate for an AI assistant to respond to?
        6. Is it tech-related content worth sharing?

        Tech-related keywords to prioritize:
        - Programming languages: JavaScript, Python, React, Node.js, TypeScript, Java, C++, Go, Rust, etc.
        - Technologies: AI, machine learning, blockchain, cloud computing, APIs, databases, etc.
        - Development tools: Git, Docker, VS Code, GitHub, AWS, Azure, etc.
        - Tech companies: Google, Microsoft, Apple, Meta, Amazon, etc.
        - Tech concepts: algorithms, cybersecurity, DevOps, microservices, etc.

        Posts:
        ${posts.map((post, index) => 
          `${index}: "${post.text}" by ${post.author}`
        ).join('\n')}

        Respond with a JSON array of post IDs that should be interacted with, along with the reason and action.
        Available actions: "comment", "quote_retweet", "like"
        Format: [{"id": 0, "reason": "This post discusses JavaScript best practices", "action": "quote_retweet", "tech_relevance": 0.9}]
        `;

    try {
      const response = await this.generateText(prompt, {
        temperature: 0.3,
        maxTokens: 1000,
        systemPrompt: 'You are an AI assistant that analyzes social media posts to determine which ones would benefit from helpful engagement. Always respond with valid JSON only, no markdown formatting.'
      });

      logger.info('Raw AI response:', response);

      // Clean the response before parsing
      let cleanResponse = this.cleanMarkdownCodeBlocks(response);
      
      logger.info('Cleaned response:', cleanResponse);
      
      // Try to find JSON array in the response
      const jsonMatch = cleanResponse.match(/\[.*\]/s);
      if (jsonMatch) {
        cleanResponse = jsonMatch[0];
        logger.info('Extracted JSON:', cleanResponse);
      }

      // Final validation - ensure it starts with [ and ends with ]
      if (!cleanResponse.startsWith('[') || !cleanResponse.endsWith(']')) {
        logger.warn('Response does not appear to be a JSON array, returning empty array');
        return [];
      }

      return JSON.parse(cleanResponse);
    } catch (error) {
      logger.error('AI analysis error:', error);
      return [];
    }
  }

  async generateComment(post) {
    const prompt = `
Create a short, engaging comment (≤ 200 chars) for the following X post.
Be respectful, helpful, and add value.

Post: "${post.text}"
Author: ${post.author}
`;
    return await this.generateText(prompt, {
      temperature: 0.7,
      maxTokens: 150,
      systemPrompt: 'You are a friendly AI comment generator.',
    });
  }

  async generateQuoteRetweet(post) {
    const prompt = `
Generate a quote‑retweet for this tech post (≤ 200 chars).
Add a concise comment that highlights an insight or asks a thoughtful question.

Original: "${post.text}"
Author: ${post.author}
`;
    return await this.generateText(prompt, {
      temperature: 0.7,
      maxTokens: 200,
      systemPrompt: 'You are an AI that crafts compelling quote‑retweets.',
    });
  }

  /* ------------------------------------------------------------------*/
  /*   Status helpers – useful for debugging                          */
  /* ------------------------------------------------------------------*/
  getStatus() {
    return {
      currentProvider: this.currentProvider,
      providers: {
        ollama: !!this.ollama,
        openai: !!this.openai,
        gemini: !!this.gemini,
      },
    };
  }
}

export default AIService;
