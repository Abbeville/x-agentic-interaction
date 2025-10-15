import logger from './logger.js';
import PageAnalyzer from './pageAnalyzer.js';

class AdaptiveSelector {
  constructor() {
    this.pageAnalyzer = new PageAnalyzer();
    this.selectorStrategies = new Map();
    this.initializeDefaultStrategies();
  }

  /**
   * Initialize default selector strategies
   */
  initializeDefaultStrategies() {
    // Tweet selectors
    this.selectorStrategies.set('tweets', {
      primary: [
        'article[role="article"]',
        '[data-testid="tweet"]',
        'div[data-testid="cellInnerDiv"]'
      ],
      fallback: [
        'article',
        'div[role="article"]',
        'div[data-testid="tweetText"]'
      ],
      alternative: [
        'div[data-testid="primaryColumn"] > div > div > div',
        'div[data-testid="primaryColumn"] article'
      ]
    });

    // Tweet text selectors
    this.selectorStrategies.set('tweetText', {
      primary: [
        '[data-testid="tweetText"]',
        'div[data-testid="tweetText"]'
      ],
      fallback: [
        'article div[lang]',
        'article span[lang]',
        'div[dir="auto"]'
      ],
      alternative: [
        'article div:not([data-testid]):not([role])',
        'div[data-testid="cellInnerDiv"] div:not([data-testid])'
      ]
    });

    // User name selectors
    this.selectorStrategies.set('userName', {
      primary: [
        '[data-testid="User-Name"]',
        'a[role="link"] span'
      ],
      fallback: [
        'article a[href*="/"] span',
        'div[data-testid="User-Name"]'
      ],
      alternative: [
        'article a[role="link"]',
        'div[data-testid="cellInnerDiv"] a'
      ]
    });

    // Reply button selectors
    this.selectorStrategies.set('replyButton', {
      primary: [
        '[data-testid="reply"]',
        '[aria-label*="Reply"]'
      ],
      fallback: [
        'div[role="button"][aria-label*="Reply"]',
        'button[aria-label*="Reply"]'
      ],
      alternative: [
        'div[data-testid="reply"]',
        'article div[role="button"]'
      ]
    });

    // Like button selectors
    this.selectorStrategies.set('likeButton', {
      primary: [
        '[data-testid="like"]',
        '[aria-label*="Like"]'
      ],
      fallback: [
        'div[role="button"][aria-label*="Like"]',
        'button[aria-label*="Like"]'
      ],
      alternative: [
        'div[data-testid="like"]',
        'article div[role="button"]'
      ]
    });

    // Login button selectors
    this.selectorStrategies.set('loginButton', {
      primary: [
        'div[role="button"]',
        'button[type="submit"]'
      ],
      fallback: [
        'input[type="submit"]',
        'div[data-testid="LoginForm_Login_Button"]'
      ],
      alternative: [
        'button',
        'div[role="button"]:has-text("Log in")'
      ]
    });

    // Compose text area selectors
    this.selectorStrategies.set('composeText', {
      primary: [
        '[data-testid="tweetTextarea_0"]',
        '[data-testid="tweetTextarea_1"]',
        'div[data-testid="tweetTextarea_0"]'
      ],
      fallback: [
        'div[contenteditable="true"]',
        'div[role="textbox"]',
        'textarea[placeholder*="What\'s happening"]'
      ],
      alternative: [
        'div[data-testid="toolBar"] + div',
        'div[aria-label*="Tweet text"]'
      ]
    });

    // Post button selectors
    this.selectorStrategies.set('postButton', {
      primary: [
        '[data-testid="tweetButton"]',
        'div[data-testid="tweetButton"]'
      ],
      fallback: [
        'div[role="button"][aria-label*="Post"]',
        'button[aria-label*="Post"]'
      ],
      alternative: [
        'div[data-testid="toolBar"] div[role="button"]:last-child',
        'div[role="button"]:has-text("Post")'
      ]
    });

    // Retweet button selectors
    this.selectorStrategies.set('retweetButton', {
      primary: [
        '[data-testid="retweet"]',
        '[aria-label*="Retweet"]'
      ],
      fallback: [
        'div[role="button"][aria-label*="Retweet"]',
        'button[aria-label*="Retweet"]'
      ],
      alternative: [
        'div[data-testid="retweet"]',
        'article div[role="button"]'
      ]
    });

    // Quote tweet button selectors
    this.selectorStrategies.set('quoteTweetButton', {
      primary: [
        '[data-testid="QuoteTweet"]',
        '[aria-label*="Quote Tweet"]'
      ],
      fallback: [
        'div[role="button"][aria-label*="Quote Tweet"]',
        'button[aria-label*="Quote Tweet"]'
      ],
      alternative: [
        'div[data-testid="QuoteTweet"]',
        'div[role="button"]:has-text("Quote Tweet")'
      ]
    });
  }

  /**
   * Find elements using adaptive strategies
   */
  async findElements(page, elementType, options = {}) {
    try {
      const { maxRetries = 3, waitTime = 2000 } = options;
      
      logger.info(`🔍 Finding ${elementType} elements with adaptive strategies...`);
      
      // Get current selector strategies
      let strategies = this.selectorStrategies.get(elementType);
      
      // If no strategies exist, generate them
      if (!strategies) {
        logger.info(`No strategies for ${elementType}, generating new ones...`);
        strategies = await this.pageAnalyzer.generateImprovedSelectors(page, elementType);
        if (strategies) {
          this.selectorStrategies.set(elementType, strategies);
        }
      }

      // Try each strategy
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        const strategySet = this.getStrategySet(strategies, attempt);
        
        for (const selector of strategySet) {
          try {
            logger.info(`Trying selector: ${selector}`);
            
            const elements = await page.$$(selector);
            
            if (elements.length > 0) {
              logger.info(`✅ Found ${elements.length} ${elementType} elements with: ${selector}`);
              
              // Record successful interaction
              this.pageAnalyzer.recordSuccessfulInteraction(elementType, selector, null);
              
              return { elements, selector, success: true };
            }
          } catch (error) {
            logger.warn(`Selector failed: ${selector} - ${error.message}`);
            this.pageAnalyzer.recordFailedInteraction(elementType, selector, null);
          }
        }
        
        // Wait before next attempt
        if (attempt < maxRetries - 1) {
          await page.waitForTimeout(waitTime);
        }
      }

      // If all strategies failed, analyze the page and generate new ones
      logger.warn(`❌ All strategies failed for ${elementType}, analyzing page...`);
      const pageData = await this.pageAnalyzer.analyzePageStructure(page);
      const newStrategies = await this.pageAnalyzer.generateImprovedSelectors(page, elementType);
      
      if (newStrategies) {
        this.selectorStrategies.set(elementType, newStrategies);
        logger.info(`🔄 Updated strategies for ${elementType}`);
      }

      return { elements: [], selector: null, success: false };

    } catch (error) {
      logger.error(`Error finding ${elementType} elements:`, error);
      return { elements: [], selector: null, success: false };
    }
  }

  /**
   * Get strategy set based on attempt number
   */
  getStrategySet(strategies, attempt) {
    if (attempt === 0) {
      return strategies.primarySelectors || strategies.primary || [];
    } else if (attempt === 1) {
      return strategies.fallbackSelectors || strategies.fallback || [];
    } else {
      return strategies.alternativeSelectors || strategies.alternative || [];
    }
  }

  /**
   * Find and click element with adaptive strategies
   */
  async findAndClick(page, elementType, options = {}) {
    try {
      const { textContent, index = 0 } = options;
      
      const result = await this.findElements(page, elementType, options);
      
      if (!result.success || result.elements.length === 0) {
        return { success: false, error: 'No elements found' };
      }

      let targetElement = result.elements[index];
      
      // If textContent is specified, find element with matching text
      if (textContent) {
        for (const element of result.elements) {
          const text = await page.evaluate(el => el.innerText, element);
          if (text && text.includes(textContent)) {
            targetElement = element;
            break;
          }
        }
      }

      if (!targetElement) {
        return { success: false, error: 'Target element not found' };
      }

      // Click the element
      await targetElement.click();
      
      logger.info(`✅ Successfully clicked ${elementType} element`);
      return { success: true, element: targetElement };

    } catch (error) {
      logger.error(`Error clicking ${elementType} element:`, error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Find and type in element with adaptive strategies
   */
  async findAndType(page, elementType, text, options = {}) {
    try {
      const result = await this.findElements(page, elementType, options);
      
      if (!result.success || result.elements.length === 0) {
        return { success: false, error: 'No elements found' };
      }

      const targetElement = result.elements[options.index || 0];
      
      // Clear and type
      await targetElement.click({ clickCount: 3 }); // Select all
      await targetElement.type(text);
      
      logger.info(`✅ Successfully typed in ${elementType} element`);
      return { success: true, element: targetElement };

    } catch (error) {
      logger.error(`Error typing in ${elementType} element:`, error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Analyze failed interaction and improve strategies
   */
  async analyzeAndImprove(page, elementType, error) {
    try {
      logger.info(`🔍 Analyzing failed ${elementType} interaction...`);
      
      const analysis = await this.pageAnalyzer.analyzeFailedInteraction(page, elementType, error);
      
      if (analysis && analysis.suggestedSelectors) {
        // Update strategies with new suggestions
        const currentStrategies = this.selectorStrategies.get(elementType) || {};
        currentStrategies.primary = analysis.suggestedSelectors;
        this.selectorStrategies.set(elementType, currentStrategies);
        
        logger.info(`🔄 Updated ${elementType} strategies based on analysis`);
      }

      return analysis;

    } catch (error) {
      logger.error('Error analyzing and improving:', error);
      return null;
    }
  }

  /**
   * Get performance statistics
   */
  getPerformanceStats() {
    const stats = {};
    
    for (const [elementType, _] of this.selectorStrategies.entries()) {
      const bestSelectors = this.pageAnalyzer.getBestSelectors(elementType);
      stats[elementType] = {
        totalStrategies: this.selectorStrategies.get(elementType)?.primary?.length || 0,
        bestSelectors: bestSelectors.slice(0, 3), // Top 3
        totalInteractions: bestSelectors.reduce((sum, s) => sum + s.stats.successes + s.stats.failures, 0)
      };
    }
    
    return stats;
  }

  /**
   * Export learned strategies
   */
  exportStrategies() {
    return {
      strategies: Object.fromEntries(this.selectorStrategies),
      performance: this.getPerformanceStats(),
      timestamp: Date.now()
    };
  }

  /**
   * Import learned strategies
   */
  importStrategies(data) {
    if (data.strategies) {
      this.selectorStrategies = new Map(Object.entries(data.strategies));
    }
    logger.info('📚 Imported learned strategies from previous session');
  }
}

export default AdaptiveSelector;
