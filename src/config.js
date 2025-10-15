import dotenv from 'dotenv';

dotenv.config();

export const config = {
  // AI Provider Configuration
  ai: {
    // OpenAI Configuration
    openai: {
      apiKey: process.env.OPENAI_API_KEY,
    },
    
    // Google Gemini Configuration
    gemini: {
      apiKey: process.env.GOOGLE_API_KEY,
    },
    
    // Ollama Configuration
    ollama: {
      baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
      model: process.env.OLLAMA_MODEL || 'qwen3:4b',
      enabled: process.env.OLLAMA_ENABLED === 'true',
    },
    
    // Provider preferences
    primaryProvider: process.env.AI_PRIMARY_PROVIDER || 'ollama',
    fallbackEnabled: process.env.AI_FALLBACK_ENABLED !== 'false',
    maxRetries: parseInt(process.env.AI_MAX_RETRIES) || 3,
    retryDelay: parseInt(process.env.AI_RETRY_DELAY) || 2000,
  },

  // X Account Configuration
  x: {
    username: process.env.X_USERNAME,
    password: process.env.X_PASSWORD,
  },

  // Agent Configuration
  agent: {
    checkIntervalMinutes: parseInt(process.env.CHECK_INTERVAL_MINUTES) || 5,
    maxInteractionsPerHour: parseInt(process.env.MAX_INTERACTIONS_PER_HOUR) || 30,
    interactionDelay: parseInt(process.env.INTERACTION_DELAY) || 2000,
    headless: process.env.HEADLESS === 'true',
    screenshotOnError: process.env.SCREENSHOT_ON_ERROR === 'true',
  },

  // Safety Settings
  safety: {
    enableAutoCommenting: process.env.ENABLE_AUTO_COMMENTING === 'true',
    minPostEngagement: parseInt(process.env.MIN_POST_ENGAGEMENT) || 10,
    discloseAI: process.env.DISCLOSE_AI === 'true',
  },

  // Rate Limiting
  rateLimits: {
    commentsPerHour: parseInt(process.env.MAX_COMMENTS_PER_HOUR) || 10,
    likesPerHour: parseInt(process.env.MAX_LIKES_PER_HOUR) || 50,
    retweetsPerHour: parseInt(process.env.MAX_RETWEETS_PER_HOUR) || 20,
  },

  // Notification Settings
  notifications: {
    telegramToken: process.env.TELEGRAM_TOKEN,
    telegramChatId: process.env.TELEGRAM_CHAT_ID,
    enableAlerts: process.env.ENABLE_ALERTS === 'true',
  },

  // Post Classification Keywords
  classification: {
    questionKeywords: [
      '?', 'what', 'how', 'why', 'when', 'where', 'who', 'which', 'should', 'would', 'could',
      'do you', 'have you', 'are you', 'is there', 'can anyone', 'anyone know', 'help me',
      'advice', 'recommend', 'suggest', 'opinion', 'thoughts', 'think', 'believe'
    ],
    opinionKeywords: [
      'opinion', 'thoughts', 'think', 'believe', 'feel', 'agree', 'disagree', 'like', 'dislike',
      'prefer', 'favorite', 'best', 'worst', 'love', 'hate', 'support', 'against', 'pro', 'con'
    ],
    helpKeywords: [
      'help', 'advice', 'recommend', 'suggest', 'guidance', 'tips', 'how to', 'tutorial',
      'explain', 'clarify', 'understand', 'confused', 'stuck', 'problem', 'issue'
    ]
  }
};

// Validation
export function validateConfig() {
  const required = [
    'OPENAI_API_KEY',
    'X_USERNAME',
    'X_PASSWORD'
  ];

  const missing = required.filter(key => !process.env[key]);
  
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
