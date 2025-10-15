import logger from './logger.js';
import AIService from './aiService.js';

class PageAnalyzer {
  constructor() {
    this.aiService = new AIService();
    this.learnedPatterns = new Map(); // Store learned patterns
    this.selectorHistory = new Map(); // Track selector success rates
  }

  /**
   * Analyze page structure and extract actionable information
   */
  async analyzePageStructure(page) {
    try {
      logger.info('🔍 Analyzing page structure...');
      
      const pageData = await page.evaluate(() => {
        // Extract comprehensive page information
        const data = {
          url: window.location.href,
          title: document.title,
          timestamp: Date.now(),
          
          // DOM structure analysis
          elements: {
            articles: document.querySelectorAll('article').length,
            divs: document.querySelectorAll('div').length,
            buttons: document.querySelectorAll('button').length,
            inputs: document.querySelectorAll('input').length,
            links: document.querySelectorAll('a').length,
            spans: document.querySelectorAll('span').length
          },
          
          // X-specific elements
          xElements: {
            tweets: document.querySelectorAll('[data-testid="tweet"]').length,
            tweetTexts: document.querySelectorAll('[data-testid="tweetText"]').length,
            userNames: document.querySelectorAll('[data-testid="User-Name"]').length,
            replyButtons: document.querySelectorAll('[data-testid="reply"]').length,
            likeButtons: document.querySelectorAll('[data-testid="like"]').length,
            retweetButtons: document.querySelectorAll('[data-testid="retweet"]').length,
            composeButtons: document.querySelectorAll('[data-testid="SideNav_NewTweet_Button"]').length
          },
          
          // Common selectors and their counts
          commonSelectors: {
            'article[role="article"]': document.querySelectorAll('article[role="article"]').length,
            'div[data-testid="cellInnerDiv"]': document.querySelectorAll('div[data-testid="cellInnerDiv"]').length,
            'div[data-testid="tweetText"]': document.querySelectorAll('div[data-testid="tweetText"]').length,
            'a[role="link"]': document.querySelectorAll('a[role="link"]').length,
            'time': document.querySelectorAll('time').length,
            '[aria-label*="Reply"]': document.querySelectorAll('[aria-label*="Reply"]').length,
            '[aria-label*="Like"]': document.querySelectorAll('[aria-label*="Like"]').length
          },
          
          // Text content analysis
          textContent: {
            totalTextLength: document.body.innerText.length,
            hasLoginForm: document.querySelector('input[name="text"]') !== null,
            hasPasswordField: document.querySelector('input[name="password"]') !== null,
            hasLoginButton: document.querySelector('div[role="button"]') !== null,
            errorMessages: Array.from(document.querySelectorAll('*')).filter(el => 
              el.innerText && el.innerText.includes('Something went wrong')
            ).length
          },
          
          // Page state indicators
          pageState: {
            isLoggedIn: document.querySelector('[data-testid="primaryColumn"]') !== null,
            hasSidebar: document.querySelector('[data-testid="sidebarColumn"]') !== null,
            hasHomeTimeline: document.querySelector('[aria-label="Home timeline"]') !== null,
            hasComposeButton: document.querySelector('[data-testid="SideNav_NewTweet_Button"]') !== null
          }
        };
        
        return data;
      });

      logger.info('📊 Page analysis complete:', {
        url: pageData.url,
        elements: pageData.elements,
        xElements: pageData.xElements,
        pageState: pageData.pageState
      });

      return pageData;
    } catch (error) {
      logger.error('Error analyzing page structure:', error);
      return null;
    }
  }

  /**
   * Analyze failed interactions and suggest improvements
   */
  async analyzeFailedInteraction(page, interactionType, error) {
    try {
      logger.info(`🔍 Analyzing failed ${interactionType} interaction...`);
      
      const pageData = await this.analyzePageStructure(page);
      if (!pageData) return null;

      const analysisPrompt = `
Analyze this failed interaction and suggest improvements:

INTERACTION TYPE: ${interactionType}
ERROR: ${error.message || error}

PAGE DATA:
- URL: ${pageData.url}
- Elements: ${JSON.stringify(pageData.elements)}
- X Elements: ${JSON.stringify(pageData.xElements)}
- Common Selectors: ${JSON.stringify(pageData.commonSelectors)}
- Page State: ${JSON.stringify(pageData.pageState)}
- Text Content: ${JSON.stringify(pageData.textContent)}

Please provide:
1. Root cause analysis of why the interaction failed
2. Suggested selector improvements
3. Alternative interaction strategies
4. Page state recommendations

Respond in JSON format:
{
  "rootCause": "explanation",
  "suggestedSelectors": ["selector1", "selector2"],
  "alternativeStrategies": ["strategy1", "strategy2"],
  "pageStateRecommendations": ["recommendation1", "recommendation2"],
  "confidence": 0.8
}
`;

      const response = await this.aiService.generateText(analysisPrompt, {
        temperature: 0.3,
        maxTokens: 1000,
        systemPrompt: 'You are an expert web automation analyst. Analyze failed interactions and provide actionable improvements.'
      });

      // Parse AI response with error handling
      let analysis;
      try {
        // Clean the response before parsing
        let cleanResponse = this.cleanMarkdownCodeBlocks(response);
        
        // Try to find JSON object in the response
        const jsonMatch = cleanResponse.match(/\{.*\}/s);
        if (jsonMatch) {
          cleanResponse = jsonMatch[0];
        }
        
        analysis = JSON.parse(cleanResponse);
      } catch (parseError) {
        logger.error('Error parsing AI response:', parseError);
        logger.error('Raw response:', response);
        
        // Return a fallback analysis
        analysis = {
          rootCause: "Failed to parse AI analysis response",
          suggestedSelectors: [],
          alternativeStrategies: ["Manual inspection required"],
          pageStateRecommendations: ["Check page structure manually"],
          confidence: 0.1
        };
      }
      
      // Store the analysis for learning
      this.learnedPatterns.set(`${interactionType}_${pageData.url}`, {
        timestamp: Date.now(),
        analysis,
        pageData
      });

      logger.info('✅ Interaction analysis complete:', analysis);
      return analysis;

    } catch (error) {
      logger.error('Error analyzing failed interaction:', error);
      return null;
    }
  }

  /**
   * Generate improved selectors based on page analysis
   */
  async generateImprovedSelectors(page, targetElement) {
    try {
      logger.info(`🎯 Generating improved selectors for: ${targetElement}`);
      
      const pageData = await this.analyzePageStructure(page);
      if (!pageData) return [];

      const selectorPrompt = `
Generate robust CSS selectors for finding "${targetElement}" elements on this X page:

PAGE DATA:
- URL: ${pageData.url}
- Elements: ${JSON.stringify(pageData.elements)}
- X Elements: ${JSON.stringify(pageData.xElements)}
- Common Selectors: ${JSON.stringify(pageData.commonSelectors)}
- Page State: ${JSON.stringify(pageData.pageState)}

TARGET ELEMENT: ${targetElement}

Requirements:
1. Provide multiple selector strategies (primary, fallback, alternative)
2. Prioritize data-testid attributes when available
3. Include role-based selectors
4. Consider aria-label attributes
5. Provide text-based selectors as last resort

Respond in JSON format:
{
  "primarySelectors": ["selector1", "selector2"],
  "fallbackSelectors": ["selector3", "selector4"],
  "alternativeSelectors": ["selector5", "selector6"],
  "textBasedSelectors": ["selector7", "selector8"],
  "recommendations": ["recommendation1", "recommendation2"]
}
`;

      const response = await this.aiService.generateText(selectorPrompt, {
        temperature: 0.2,
        maxTokens: 800,
        systemPrompt: 'You are an expert CSS selector generator. Create robust, maintainable selectors for web automation.'
      });

      const selectors = JSON.parse(response);
      
      logger.info('✅ Improved selectors generated:', selectors);
      return selectors;

    } catch (error) {
      logger.error('Error generating improved selectors:', error);
      return [];
    }
  }

  /**
   * Learn from successful interactions
   */
  recordSuccessfulInteraction(interactionType, selector, pageData) {
    const key = `${interactionType}_${selector}`;
    const success = this.selectorHistory.get(key) || { successes: 0, failures: 0 };
    success.successes++;
    this.selectorHistory.set(key, success);
    
    logger.info(`✅ Recorded successful ${interactionType} with selector: ${selector}`);
  }

  /**
   * Learn from failed interactions
   */
  recordFailedInteraction(interactionType, selector, pageData) {
    const key = `${interactionType}_${selector}`;
    const failure = this.selectorHistory.get(key) || { successes: 0, failures: 0 };
    failure.failures++;
    this.selectorHistory.set(key, failure);
    
    logger.info(`❌ Recorded failed ${interactionType} with selector: ${selector}`);
  }

  /**
   * Get selector success rate
   */
  getSelectorSuccessRate(interactionType, selector) {
    const key = `${interactionType}_${selector}`;
    const stats = this.selectorHistory.get(key);
    if (!stats) return 0;
    
    const total = stats.successes + stats.failures;
    return total > 0 ? stats.successes / total : 0;
  }

  /**
   * Get best performing selectors
   */
  getBestSelectors(interactionType, minSuccessRate = 0.7) {
    const bestSelectors = [];
    
    for (const [key, stats] of this.selectorHistory.entries()) {
      if (key.startsWith(`${interactionType}_`)) {
        const selector = key.replace(`${interactionType}_`, '');
        const successRate = this.getSelectorSuccessRate(interactionType, selector);
        
        if (successRate >= minSuccessRate && stats.successes > 0) {
          bestSelectors.push({ selector, successRate, stats });
        }
      }
    }
    
    return bestSelectors.sort((a, b) => b.successRate - a.successRate);
  }

  /**
   * Export learned patterns for persistence
   */
  exportLearnedPatterns() {
    return {
      patterns: Object.fromEntries(this.learnedPatterns),
      selectorHistory: Object.fromEntries(this.selectorHistory),
      timestamp: Date.now()
    };
  }

  /**
   * Import learned patterns from previous sessions
   */
  importLearnedPatterns(data) {
    if (data.patterns) {
      this.learnedPatterns = new Map(Object.entries(data.patterns));
    }
    if (data.selectorHistory) {
      this.selectorHistory = new Map(Object.entries(data.selectorHistory));
    }
    logger.info('📚 Imported learned patterns from previous session');
  }
}

export default PageAnalyzer;
