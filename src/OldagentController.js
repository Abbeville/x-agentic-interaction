import WebAgent from './webAgent.js';
import { config } from './config.js';
import logger from './logger.js';

class AgentController {
  constructor() {
    this.webAgent = new WebAgent();
    this.isRunning = false;
    this.interactionHistory = new Set();
    this.rateLimiter = {
      comments: { count: 0, resetTime: Date.now() },
      comment: { count: 0, resetTime: Date.now() }, // AI returns "comment" not "comments"
      likes: { count: 0, resetTime: Date.now() },
      like: { count: 0, resetTime: Date.now() }, // AI might return "like"
      retweets: { count: 0, resetTime: Date.now() },
      retweet: { count: 0, resetTime: Date.now() }, // AI might return "retweet"
      quote_retweet: { count: 0, resetTime: Date.now() } // Quote retweets
    };
  }

  /**
   * Start the agent
   */
  async start(username, password) {
    try {
      logger.info('Starting Agent Controller...');
      
      // Initialize web agent
      const initialized = await this.webAgent.initialize();
      if (!initialized) {
        throw new Error('Failed to initialize web agent');
      }

      // Login to X (will check for existing session first)
      const loggedIn = await this.webAgent.loginToX(username, password);
      if (!loggedIn) {
        throw new Error('Failed to login to X');
      }

      // Handle Cloudflare verification if needed
      await this.handleCloudflareVerification();

      // Wait for stable login state
      await this.waitForStableLogin();

      this.isRunning = true;
      logger.info('Agent Controller started successfully');

      // Start main loop
      await this.mainLoop();

    } catch (error) {
      logger.error('Failed to start Agent Controller:', error);
      throw error;
    }
  }

  /**
   * Main execution loop
   */
  async mainLoop() {
    while (this.isRunning) {
      try {
        logger.info('Starting interaction cycle...');
        
        // Navigate to home feed (more reliable than trending)
        try {
          await this.webAgent.navigateToHome();
          await this.delay(10000);
        } catch (navError) {
          logger.error('Navigation failed, retrying in next cycle:', navError);
          await this.delay(30000); // Wait longer before retry
          continue; // Skip this cycle
        }
        
        // Analyze page content
        const pageContent = await this.webAgent.analyzePage();
        if (!pageContent || pageContent.posts.length === 0) {
          if (pageContent && pageContent.error) {
            logger.warn(`Page analysis error: ${pageContent.error}`);
            if (pageContent.error.includes('Not logged in')) {
              logger.warn('Appears to be logged out - attempting to re-login');
              // Try to re-login
              const loginSuccess = await this.webAgent.loginToX(
                process.env.X_USERNAME, 
                process.env.X_PASSWORD
              );
              if (!loginSuccess) {
                logger.error('Failed to re-login - stopping agent');
                break;
              }
            }
          } else {
            logger.warn('No posts found on page');
          }
          await this.delay(10000);
          continue;
        }

        // Decide which posts to interact with
        const interactions = await this.webAgent.decideInteractions(pageContent);
        
        // Execute interactions
        logger.info(`📝 Found ${interactions.length} interactions to execute`);
        for (let i = 0; i < interactions.length; i++) {
          const interaction = interactions[i];
          if (!this.isRunning) break;
          
          logger.info(`🔄 Executing interaction ${i + 1}/${interactions.length}: ${interaction.action} on post ${interaction.id}`);
          await this.executeInteraction(interaction, pageContent.posts);
          
          if (i < interactions.length - 1) {
            logger.info('⏳ Waiting 10 seconds before next interaction...');
            await this.delay(60000); // Rate limiting - 10 seconds between interactions
          }
        }

        // Scroll to load more content
        await this.webAgent.scrollToLoadMore();
        
        // Wait before next cycle
        await this.delay(config.agent.checkIntervalMinutes * 60 * 1000);
        
      } catch (error) {
        logger.error('Error in main loop:', error);
        await this.delay(10000);
      }
    }
  }

  /**
   * Execute a specific interaction
   */
  async executeInteraction(interaction, posts) {
    try {
      logger.info(`Executing interaction: ${interaction.action}`);
      const post = posts[interaction.id];
      if (!post) {
        logger.warn(`Post ${interaction.id} not found`);
        return;
      }

      // Check rate limits
      if (!this.checkRateLimit(interaction.action)) {
        logger.warn(`Rate limit exceeded for ${interaction.action}`);
        return;
      }

      // Check if already interacted
      const interactionKey = `${post.id}_${interaction.action}`;
      if (this.interactionHistory.has(interactionKey)) {
        logger.info(`Already interacted with post ${post.id} using ${interaction.action}`);
        return;
      }

      // Generate content if needed
      let content = null;
      if (interaction.action === 'comment') {
        content = await this.webAgent.generateComment(post);
        if (!content) {
          logger.warn(`Failed to generate comment for post ${post.id}`);
          return;
        }
      } else if (interaction.action === 'quote_retweet') {
        content = await this.webAgent.generateQuoteRetweet(post);
        if (!content) {
          logger.warn(`Failed to generate quote retweet for post ${post.id}`);
          return;
        }
      }

      // Execute the interaction
      logger.info(`🎯 Executing ${interaction.action} on post ${post.id} (ID: ${interaction.id})`);
      logger.info(`📄 Post text: "${post.text.substring(0, 100)}..."`);
      
      let result;
      if (interaction.action === 'quote_retweet') {
        result = await this.webAgent.quoteRetweetPost(interaction.id, content);
      } else {
        result = await this.webAgent.interactWithPost(interaction.id, interaction.action, content);
      }
      
      // Record the interaction
      this.recordInteraction(interactionKey, interaction.action);
      
      if (result && result.success) {
        logger.info(`✅ Successfully executed ${interaction.action} on post ${post.id}: ${interaction.reason}`);
      } else {
        logger.warn(`❌ Failed to execute ${interaction.action} on post ${post.id}: ${result?.error || 'Unknown error'}`);
      }

    } catch (error) {
      logger.error(`Error executing interaction:`, error);
    }
  }

  /**
   * Check rate limits
   */
  checkRateLimit(action) {
    const now = Date.now();
    
    // Ensure the action exists in rate limiter
    if (!this.rateLimiter[action]) {
      logger.warn(`Unknown action for rate limiting: ${action}`);
      return true; // Allow unknown actions
    }
    
    const limit = this.rateLimiter[action];
    
    // Reset counter if hour has passed
    if (now - limit.resetTime > 3600000) { // 1 hour
      limit.count = 0;
      limit.resetTime = now;
    }
    
    // Check if limit exceeded
    const maxPerHour = {
      comments: 10,
      comment: 10, // Same limit for singular form
      likes: 50,
      like: 50, // Same limit for singular form
      retweets: 20,
      retweet: 20, // Same limit for singular form
      quote_retweet: 15 // Quote retweets limit
    };
    
    if (limit.count >= maxPerHour[action]) {
      return false;
    }
    
    return true;
  }

  /**
   * Record an interaction
   */
  recordInteraction(key, action) {
    this.interactionHistory.add(key);
    
    // Ensure the action exists in rate limiter
    if (this.rateLimiter[action]) {
      this.rateLimiter[action].count++;
      logger.info(`Recorded ${action}. Count: ${this.rateLimiter[action].count}`);
    } else {
      logger.warn(`Unknown action for recording: ${action}`);
    }
  }

  /**
   * Navigate to different sections
   */
  async navigateToSection(section) {
    try {
      switch (section) {
        case 'home':
          await this.webAgent.navigateToHome();
          break;
        case 'trending':
          await this.webAgent.navigateToTrending();
          break;
        default:
          logger.warn(`Unknown section: ${section}`);
      }
    } catch (error) {
      logger.error(`Error navigating to ${section}:`, error);
    }
  }

  /**
   * Take screenshot for debugging
   */
  async takeScreenshot(name) {
    try {
      await this.webAgent.takeScreenshot(name);
    } catch (error) {
      logger.error('Screenshot error:', error);
    }
  }

  /**
   * Stop the agent
   */
  async stop() {
    this.isRunning = false;
    logger.info('Agent Controller stopped');
  }

  /**
   * Get current status
   */
  /**
   * Clear browser session (useful for fresh start)
   */
  clearSession() {
    this.webAgent.clearSession();
    logger.info('Browser session cleared');
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      isLoggedIn: this.webAgent.isLoggedIn,
      interactions: this.interactionHistory.size,
      rateLimits: this.rateLimiter,
      sessionDir: this.webAgent.userDataDir
    };
  }

  /**
   * Clean up old interaction history
   */
  cleanupHistory() {
    // Keep only recent interactions (last 24 hours)
    if (this.interactionHistory.size > 1000) {
      const interactionsArray = Array.from(this.interactionHistory);
      this.interactionHistory.clear();
      
      // Keep only the most recent 500
      interactionsArray.slice(-500).forEach(interaction => {
        this.interactionHistory.add(interaction);
      });
      
      logger.info(`Cleaned up interaction history. Current size: ${this.interactionHistory.size}`);
    }
  }

  /**
   * Handle Cloudflare verification if present
   */
  async handleCloudflareVerification() {
    try {
      logger.info('Checking for Cloudflare verification...');
      
      // Check if we're on a Cloudflare challenge page
      const isCloudflareChallenge = await this.webAgent.page.evaluate(() => {
        const title = document.title.toLowerCase();
        const bodyText = document.body.innerText.toLowerCase();
        
        return title.includes('cloudflare') || 
               title.includes('checking your browser') ||
               bodyText.includes('cloudflare') ||
               bodyText.includes('checking your browser') ||
               bodyText.includes('please wait') ||
               document.querySelector('[data-ray]') !== null;
      });

      if (isCloudflareChallenge) {
        logger.warn('Cloudflare verification detected - waiting for manual completion');
        logger.info('Please complete the Cloudflare verification in the browser window');
        logger.info('The agent will continue once verification is complete...');
        
        // Wait for Cloudflare verification to complete
        await this.waitForCloudflareCompletion();
      } else {
        logger.info('No Cloudflare verification detected');
      }
      
    } catch (error) {
      logger.error('Error checking Cloudflare verification:', error);
    }
  }

  /**
   * Wait for Cloudflare verification to complete
   */
  async waitForCloudflareCompletion() {
    const maxWaitTime = 5 * 60 * 1000; // 5 minutes
    const checkInterval = 5000; // Check every 5 seconds
    const startTime = Date.now();
    
    while (Date.now() - startTime < maxWaitTime) {
      try {
        // Check if we're still on Cloudflare page
        const isStillCloudflare = await this.webAgent.page.evaluate(() => {
          const title = document.title.toLowerCase();
          const bodyText = document.body.innerText.toLowerCase();
          
          return title.includes('cloudflare') || 
                 title.includes('checking your browser') ||
                 bodyText.includes('cloudflare') ||
                 bodyText.includes('checking your browser') ||
                 bodyText.includes('please wait');
        });

        if (!isStillCloudflare) {
          logger.info('Cloudflare verification completed!');
          return true;
        }
        
        // Log progress every 30 seconds
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        if (elapsed % 30 === 0) {
          logger.info(`Still waiting for Cloudflare verification... (${elapsed}s elapsed)`);
        }
        
        await this.delay(checkInterval);
        
      } catch (error) {
        logger.warn('Error checking Cloudflare status:', error);
        await this.delay(checkInterval);
      }
    }
    
    logger.warn('Cloudflare verification timeout - continuing anyway');
    return false;
  }

  /**
   * Wait for stable login state
   */
  async waitForStableLogin() {
    try {
      logger.info('Waiting for stable login state...');
      
      // Wait a bit for any redirects to complete
      await this.delay(3000);
      
      // Navigate to home page to ensure we're logged in
      await this.webAgent.navigateToHome();
      
      // Wait for page to load
      await this.delay(2000);
      
      // Verify we're actually logged in
      const isLoggedIn = await this.webAgent.isOnHomePage();
      if (!isLoggedIn) {
        logger.warn('Login verification failed - may need manual intervention');
        logger.info('Please ensure you are logged into X in the browser window');
        logger.info('The agent will continue in 10 seconds...');
        await this.delay(10000);
      } else {
        logger.info('Login state verified - ready to start main loop');
      }
      
    } catch (error) {
      logger.error('Error waiting for stable login:', error);
    }
  }

  /**
   * Rate limiting delay
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export default AgentController;
