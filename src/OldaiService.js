import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';
import axios from 'axios';
import { config } from './config.js';
import logger from './logger.js';

class AIService {
  constructor() {
    this.openai = null;
    this.gemini = null;
    this.ollama = null;
    this.currentProvider = config.ai.primaryProvider || 'ollama';
    this.initializeProviders();
  }

  /**
   * Initialize AI providers
   */
  async initializeProviders() {
    try {
      // Initialize Ollama
      if (config.ai.ollama.enabled) {
        this.ollama = {
          baseUrl: config.ai.ollama.baseUrl,
          model: config.ai.ollama.model
        };
        logger.info(`Ollama provider initialized with model: ${this.ollama.model}`);
      }

      // Initialize OpenAI
      if (config.ai.openai.apiKey && config.ai.openai.apiKey !== 'your_openai_api_key') {
        this.openai = new OpenAI({
          apiKey: config.ai.openai.apiKey
        });
        logger.info('OpenAI provider initialized');
      } else {
        logger.warn('OpenAI API key not provided or invalid');
      }

      // Initialize Google Gemini
      if (config.ai.gemini.apiKey && config.ai.gemini.apiKey !== 'your_google_api_key') {
        this.gemini = new GoogleGenerativeAI(config.ai.gemini.apiKey);
        logger.info('Google Gemini provider initialized');
      } else {
        logger.warn('Google API key not provided or invalid');
      }

      // Determine primary provider based on config
      if (config.ai.primaryProvider === 'ollama' && this.ollama) {
        this.currentProvider = 'ollama';
        logger.info('Using Ollama as primary provider');
      } else if (config.ai.primaryProvider === 'gemini' && this.gemini) {
        this.currentProvider = 'gemini';
        logger.info('Using Google Gemini as primary provider');
      } else if (config.ai.primaryProvider === 'openai' && this.openai) {
        this.currentProvider = 'openai';
        logger.info('Using OpenAI as primary provider');
      } else {
        // Fallback logic
        if (this.ollama) {
          this.currentProvider = 'ollama';
          logger.info('Using Ollama as fallback provider');
        } else if (this.gemini) {
          this.currentProvider = 'gemini';
          logger.info('Using Google Gemini as fallback provider');
        } else if (this.openai) {
          this.currentProvider = 'openai';
          logger.info('Using OpenAI as fallback provider');
        } else {
          throw new Error('No AI providers available. Please configure at least one provider.');
        }
      }

    } catch (error) {
      logger.error('Error initializing AI providers:', error);
    }
  }

  /**
   * Generate text using available AI provider
   */
  async generateText(prompt, options = {}) {
    const maxRetries = config.ai.maxRetries || 2;
    let lastError = null;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        if (this.currentProvider === 'ollama' && this.ollama) {
          return await this.generateWithOllama(prompt, options);
        } else if (this.currentProvider === 'openai' && this.openai) {
          return await this.generateWithOpenAI(prompt, options);
        } else if (this.currentProvider === 'gemini' && this.gemini) {
          return await this.generateWithGemini(prompt, options);
        }
      } catch (error) {
        lastError = error;
        logger.warn(`Attempt ${attempt + 1} failed with ${this.currentProvider}:`, error.message);
        
        // Switch to fallback provider if enabled
        if (config.ai.fallbackEnabled) {
          if (this.currentProvider === 'ollama' && this.openai) {
            logger.info('Switching to OpenAI fallback');
            this.currentProvider = 'openai';
          } else if (this.currentProvider === 'ollama' && this.gemini) {
            logger.info('Switching to Google Gemini fallback');
            this.currentProvider = 'gemini';
          } else if (this.currentProvider === 'openai' && this.gemini) {
            logger.info('Switching to Google Gemini fallback');
            this.currentProvider = 'gemini';
          } else if (this.currentProvider === 'openai' && this.ollama) {
            logger.info('Switching to Ollama fallback');
            this.currentProvider = 'ollama';
          } else if (this.currentProvider === 'gemini' && this.openai) {
            logger.info('Switching to OpenAI fallback');
            this.currentProvider = 'openai';
          } else if (this.currentProvider === 'gemini' && this.ollama) {
            logger.info('Switching to Ollama fallback');
            this.currentProvider = 'ollama';
          } else {
            break; // No fallback available
          }
        } else {
          break; // Fallback disabled
        }
      }
    }

    throw new Error(`All AI providers failed. Last error: ${lastError?.message}`);
  }

  /**
   * Generate text using OpenAI
   */
  async generateWithOpenAI(prompt, options = {}) {
    const {
      model = 'gpt-3.5-turbo',
      temperature = 0.7,
      maxTokens = 1000,
      systemPrompt = 'You are an AI assistant that analyzes social media posts to determine which ones would benefit from helpful engagement. Always respond with valid JSON.'
    } = options;

    const response = await this.openai.chat.completions.create({
      model: model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      ],
      temperature: temperature,
      max_tokens: maxTokens
    });

    return response.choices[0].message.content.trim();
  }

  /**
   * Generate text using Google Gemini
   */
  async generateWithGemini(prompt, options = {}) {
    const {
      model = 'gemini-1.5-flash',
      temperature = 0.7,
      maxTokens = 1000,
      systemPrompt = 'You are an AI assistant that analyzes social media posts to determine which ones would benefit from helpful engagement. Always respond with valid JSON.'
    } = options;

    const modelInstance = this.gemini.getGenerativeModel({ 
      model: model,
      generationConfig: {
        temperature: temperature,
        maxOutputTokens: maxTokens
      }
    });

    const fullPrompt = `${systemPrompt}\n\n${prompt}`;
    const result = await modelInstance.generateContent(fullPrompt);
    const response = await result.response;
    
    let text = response.text().trim();
    
    // Clean up markdown code blocks if present
    text = this.cleanMarkdownCodeBlocks(text);
    
    return text;
  }

  /**
   * Generate text using Ollama
   */
  async generateWithOllama(prompt, options = {}) {
    const {
      model = this.ollama.model,
      temperature = 0.7,
      maxTokens = 1000,
      systemPrompt = 'You are an AI assistant that analyzes social media posts to determine which ones would benefit from helpful engagement. Always respond with valid JSON.'
    } = options;

    const fullPrompt = `${systemPrompt}\n\n${prompt}`;

    try {
      const response = await axios.post(`${this.ollama.baseUrl}/api/generate`, {
        model: model,
        prompt: fullPrompt,
        stream: false,
        options: {
          temperature: temperature,
          num_predict: maxTokens
        }
      }, {
        timeout: 30000, // 30 second timeout
        headers: {
          'Content-Type': 'application/json'
        }
      });

      if (response.data && response.data.response) {
        let text = response.data.response.trim();
        
        // Clean up markdown code blocks if present
        text = this.cleanMarkdownCodeBlocks(text);
        
        return text;
      } else {
        throw new Error('Invalid response from Ollama');
      }
    } catch (error) {
      if (error.code === 'ECONNREFUSED') {
        throw new Error('Cannot connect to Ollama server. Make sure Ollama is running.');
      } else if (error.response) {
        throw new Error(`Ollama API error: ${error.response.status} - ${error.response.data?.error || 'Unknown error'}`);
      } else {
        throw new Error(`Ollama request failed: ${error.message}`);
      }
    }
  }

  /**
   * Clean markdown code blocks from AI responses
   */
  cleanMarkdownCodeBlocks(text) {
    if (!text) return text;
    
    // Remove markdown code block markers at the start and end
    text = text.replace(/^```json\s*/gm, '');
    text = text.replace(/^```\s*/gm, '');
    text = text.replace(/```\s*$/gm, '');
    text = text.replace(/```\w*\s*/g, '');
    
    // Remove any remaining markdown formatting
    text = text.replace(/^\s*```.*$/gm, '');
    text = text.replace(/```.*$/gm, '');
    
    // Remove any leading/trailing whitespace and newlines
    text = text.trim();
    
    return text;
  }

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

  /**
   * Generate a comment for a specific post
   */
  async generateComment(post) {
    logger.info(`Generating comment for post ${post.id}: ${post.text}`);
    
    const prompt = `
Generate a helpful, engaging comment for this X post. The comment should:
- Be under 200 characters
- Add value to the conversation
- Be polite and respectful
- Feel natural and conversational

Post: "${post.text}"
Author: ${post.author}

Generate a comment that would be helpful and engaging.
`;

    try {
      const response = await this.generateText(prompt, {
        temperature: 0.7,
        maxTokens: 150,
        systemPrompt: 'You are a helpful AI assistant that generates thoughtful, engaging comments on social media. Always be polite, respectful, and add value to conversations.'
      });

      return response;
    } catch (error) {
      logger.error('Comment generation error:', error);
      return null;
    }
  }

  /**
   * Generate quote retweet content for tech posts
   */
  async generateQuoteRetweet(post) {
    const prompt = `
Generate a thoughtful quote retweet for this tech-related post:

Original Post: "${post.text}"
Author: ${post.author}

Create a quote retweet that:
1. Adds value to the discussion
2. Shows engagement with the tech topic
3. Is respectful and professional
4. Adds insights or asks thoughtful questions
5. Keeps it concise (under 200 characters)

Examples of good quote retweets:
- "Great point! I've found that [insight] works well in practice. What's your experience with [related topic]?"
- "This is exactly what I needed! Thanks for sharing. Anyone else tried [related approach]?"
- "Interesting perspective! I wonder how this compares to [alternative solution]?"

Generate the quote retweet text:
`;

    try {
      const response = await this.generateText(prompt, {
        temperature: 0.7,
        maxTokens: 200,
        systemPrompt: 'You are a helpful AI assistant that creates engaging quote retweets for tech content. Be thoughtful, add value, and encourage discussion.'
      });

      return response.trim();
    } catch (error) {
      logger.error('Error generating quote retweet:', error);
      return "Great insight! Thanks for sharing this tech perspective. 🚀";
    }
  }

  /**
   * Generate a reply to a comment
   */
  async generateReply(originalPost, comment) {
    const prompt = `
Generate a helpful reply to this comment on a post. The reply should:
- Be under 200 characters
- Be polite and respectful
- Add value to the conversation
- Feel natural and conversational

Original Post: "${originalPost.text}"
Comment: "${comment.text}"

Generate a helpful reply.
`;

    try {
      const response = await this.generateText(prompt, {
        temperature: 0.7,
        maxTokens: 150,
        systemPrompt: 'You are a helpful AI assistant that generates thoughtful replies to social media comments. Always be polite, respectful, and add value to conversations.'
      });

      return response;
    } catch (error) {
      logger.error('Reply generation error:', error);
      return null;
    }
  }

  /**
   * List available Gemini models (for debugging)
   */
  async listGeminiModels() {
    if (!this.gemini) {
      return [];
    }
    
    try {
      const models = await this.gemini.listModels();
      return models;
    } catch (error) {
      logger.error('Error listing Gemini models:', error);
      return [];
    }
  }

  /**
   * Get current provider status
   */
  getStatus() {
    return {
      currentProvider: this.currentProvider,
      ollamaAvailable: !!this.ollama,
      openaiAvailable: !!this.openai,
      geminiAvailable: !!this.gemini
    };
  }
}

export default AIService;
