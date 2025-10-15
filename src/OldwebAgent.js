import puppeteer from 'puppeteer';
import { config } from './config.js';
import logger from './logger.js';
import SelectorUtils from './selectorUtils.js';
import AIService from './aiService.js';
import AdaptiveSelector from './adaptiveSelector.js';
import fs from 'fs';
import path from 'path';

class WebAgent {
  constructor() {
    this.browser = null;
    this.page = null;
    this.aiService = new AIService();
    this.adaptiveSelector = new AdaptiveSelector();
    this.isLoggedIn = false;
    this.currentSession = null;
    this.selectors = null; // Will be initialized after page is created
    this.userDataDir = './browser-session'; // Directory to persist browser data
  }

  /**
   * Check if page is ready for operations
   */
  async isPageReady() {
    try {
      if (!this.page || this.page.isClosed()) {
        return false;
      }
      
      // Check if page is still loading
      const isLoading = await this.page.evaluate(() => document.readyState !== 'complete');
      if (isLoading) {
        return false;
      }
      
      return true;
    } catch (error) {
      logger.warn('Error checking page readiness:', error);
      return false;
    }
  }

  /**
   * Ensure browser session directory exists
   */
  ensureSessionDirectory() {
    try {
      if (!fs.existsSync(this.userDataDir)) {
        fs.mkdirSync(this.userDataDir, { recursive: true });
        logger.info(`Created browser session directory: ${this.userDataDir}`);
      } else {
        logger.info(`Using existing browser session directory: ${this.userDataDir}`);
      }
    } catch (error) {
      logger.error('Error creating session directory:', error);
    }
  }

  /**
   * Clear browser session (useful for fresh start)
   */
  clearSession() {
    try {
      if (fs.existsSync(this.userDataDir)) {
        fs.rmSync(this.userDataDir, { recursive: true, force: true });
        logger.info(`Cleared browser session directory: ${this.userDataDir}`);
      }
    } catch (error) {
      logger.error('Error clearing session directory:', error);
    }
  }

  /**
   * Initialize the web agent
   */
  async initialize() {
    try {
      logger.info('Initializing Web Agent...');
      
      // Ensure session directory exists
      this.ensureSessionDirectory();
      
      this.browser = await puppeteer.launch({
        headless: config.agent.headless,
        defaultViewport: null,
        userDataDir: this.userDataDir, // Persist browser session
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu',
          '--disable-web-security',
          '--disable-features=VizDisplayCompositor',
          '--disable-blink-features=AutomationControlled',
          '--disable-extensions',
          '--no-default-browser-check',
          '--disable-default-apps'
        ]
      });

      this.page = await this.browser.newPage();
      
      // Initialize selector utilities
      this.selectors = new SelectorUtils(this.page);
      
      // Set user agent to avoid detection
      await this.page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
      
      // Set viewport
      await this.page.setViewport({ width: 1920, height: 1080 });
      
      // Add stealth measures
      await this.page.evaluateOnNewDocument(() => {
        Object.defineProperty(navigator, 'webdriver', {
          get: () => undefined,
        });
        
        Object.defineProperty(navigator, 'plugins', {
          get: () => [1, 2, 3, 4, 5],
        });
        
        Object.defineProperty(navigator, 'languages', {
          get: () => ['en-US', 'en'],
        });
        
        window.chrome = {
          runtime: {},
        };
      });
      
      logger.info('Web Agent initialized successfully');
      return true;
    } catch (error) {
      logger.error('Failed to initialize Web Agent:', error);
      return false;
    }
  }

  /**
   * Debug: Log all available buttons on the page
   */
  async debugAvailableButtons() {
    try {
      const buttons = await this.page.evaluate(() => {
        const allButtons = Array.from(document.querySelectorAll('button, div[role="button"], input[type="submit"]'));
        return allButtons.map(btn => ({
          tagName: btn.tagName,
          text: btn.textContent.trim(),
          type: btn.type || 'div',
          role: btn.getAttribute('role'),
          dataTestId: btn.getAttribute('data-testid'),
          className: btn.className
        }));
      });
      
      logger.info('Available buttons on page:', buttons);
      return buttons;
    } catch (error) {
      logger.error('Error debugging buttons:', error);
      return [];
    }
  }

  /**
   * Find and click Next button with multiple strategies
   */
  async findAndClickNextButton() {
    try {
      // Strategy 1: Look for button with "Next" text
      const nextClicked = await this.selectors.clickButtonByText('Next');
      if (nextClicked) {
        logger.info('Found Next button by text');
        return true;
      }

      // Strategy 2: Look for button with "Continue" text
      const continueClicked = await this.selectors.clickButtonByText('Continue');
      if (continueClicked) {
        logger.info('Found Continue button by text');
        return true;
      }

      // Strategy 3: Look for submit button
      const submitClicked = await this.selectors.safeClick('button[type="submit"]');
      if (submitClicked) {
        logger.info('Found submit button');
        return true;
      }

      // Strategy 4: Look for button with specific data-testid
      const testIdClicked = await this.selectors.safeClick('[data-testid="next"]');
      if (testIdClicked) {
        logger.info('Found Next button by data-testid');
        return true;
      }

      // Strategy 5: JavaScript click on any button that looks like Next
      const jsClicked = await this.page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const nextButton = buttons.find(btn => {
          const text = btn.textContent.toLowerCase().trim();
          return text.includes('next') || text.includes('continue') || text.includes('submit');
        });
        
        if (nextButton) {
          nextButton.click();
          return true;
        }
        return false;
      });

      if (jsClicked) {
        logger.info('Found Next button via JavaScript');
        return true;
      }

      // Strategy 6: Press Enter key
      await this.page.keyboard.press('Enter');
      logger.info('Tried pressing Enter key');
      
      // Wait a bit to see if Enter worked
      await this.page.waitForTimeout(2000);
      
      // Check if we moved to password field
      const passwordField = await this.page.$('input[name="password"]');
      if (passwordField) {
        logger.info('Enter key worked - moved to password field');
        return true;
      }

      logger.warn('All Next button strategies failed');
      return false;

    } catch (error) {
      logger.error('Error finding Next button:', error);
      return false;
    }
  }

  /**
   * Wait for password field with multiple possible selectors
   */
  async waitForPasswordField() {
    try {
      // Strategy 1: Standard password field
      try {
        await this.page.waitForSelector('input[name="password"]', { timeout: 3000 });
        logger.info('Found password field by name="password"');
        return true;
      } catch (error) {
        // Continue to next strategy
      }

      // Strategy 2: Password field by type
      try {
        await this.page.waitForSelector('input[type="password"]', { timeout: 3000 });
        logger.info('Found password field by type="password"');
        return true;
      } catch (error) {
        // Continue to next strategy
      }

      // Strategy 3: Password field by data-testid
      try {
        await this.page.waitForSelector('[data-testid="password"]', { timeout: 3000 });
        logger.info('Found password field by data-testid="password"');
        return true;
      } catch (error) {
        // Continue to next strategy
      }

      // Strategy 4: Look for any password input
      const passwordInput = await this.page.evaluate(() => {
        const inputs = Array.from(document.querySelectorAll('input'));
        return inputs.find(input => 
          input.type === 'password' || 
          input.name === 'password' ||
          input.placeholder?.toLowerCase().includes('password')
        );
      });

      if (passwordInput) {
        logger.info('Found password field via JavaScript search');
        return true;
      }

      // Strategy 5: Check if we're already logged in or redirected
      const currentUrl = this.page.url();
      if (currentUrl.includes('home') || currentUrl.includes('twitter.com')) {
        logger.info('Already logged in - redirected to home page');
        return true;
      }

      logger.warn('No password field found');
      return false;

    } catch (error) {
      logger.error('Error waiting for password field:', error);
      return false;
    }
  }

  /**
   * Type password with multiple possible selectors
   */
  async typePassword(password) {
    try {
      // Strategy 1: Standard password field
      const typed1 = await this.selectors.safeType('input[name="password"]', password);
      if (typed1) {
        logger.info('Typed password using name="password"');
        return true;
      }

      // Strategy 2: Password field by type
      const typed2 = await this.selectors.safeType('input[type="password"]', password);
      if (typed2) {
        logger.info('Typed password using type="password"');
        return true;
      }

      // Strategy 3: Password field by data-testid
      const typed3 = await this.selectors.safeType('[data-testid="password"]', password);
      if (typed3) {
        logger.info('Typed password using data-testid="password"');
        return true;
      }

      // Strategy 4: JavaScript typing
      const typed4 = await this.page.evaluate((pwd) => {
        const inputs = Array.from(document.querySelectorAll('input'));
        const passwordInput = inputs.find(input => 
          input.type === 'password' || 
          input.name === 'password' ||
          input.placeholder?.toLowerCase().includes('password')
        );
        
        if (passwordInput) {
          passwordInput.value = pwd;
          passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        }
        return false;
      }, password);

      if (typed4) {
        logger.info('Typed password via JavaScript');
        return true;
      }

      logger.warn('Failed to type password with all strategies');
      return false;

    } catch (error) {
      logger.error('Error typing password:', error);
      return false;
    }
  }

  /**
   * Find and click Login button with multiple strategies
   */
  async findAndClickLoginButton() {
    try {
      // Strategy 1: Look for button with "Log in" text
      const loginClicked = await this.selectors.clickButtonByText('Log in');
      if (loginClicked) {
        logger.info('Found Log in button by text');
        return true;
      }

      // Strategy 2: Look for button with "Sign in" text
      const signinClicked = await this.selectors.clickButtonByText('Sign in');
      if (signinClicked) {
        logger.info('Found Sign in button by text');
        return true;
      }

      // Strategy 3: Look for submit button
      const submitClicked = await this.selectors.safeClick('button[type="submit"]');
      if (submitClicked) {
        logger.info('Found submit button');
        return true;
      }

      // Strategy 4: Look for button with specific data-testid
      const testIdClicked = await this.selectors.safeClick('[data-testid="login"]');
      if (testIdClicked) {
        logger.info('Found Login button by data-testid');
        return true;
      }

      // Strategy 5: JavaScript click on any button that looks like Login
      const jsClicked = await this.page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const loginButton = buttons.find(btn => {
          const text = btn.textContent.toLowerCase().trim();
          return text.includes('log in') || text.includes('sign in') || text.includes('login');
        });
        
        if (loginButton) {
          loginButton.click();
          return true;
        }
        return false;
      });

      if (jsClicked) {
        logger.info('Found Login button via JavaScript');
        return true;
      }

      // Strategy 6: Press Enter key
      await this.page.keyboard.press('Enter');
      logger.info('Tried pressing Enter key');
      
      // Wait a bit to see if Enter worked
      await this.page.waitForTimeout(2000);
      
      // Check if we moved to home page or got an error
      const currentUrl = this.page.url();
      if (currentUrl.includes('home') || currentUrl.includes('twitter.com')) {
        logger.info('Enter key worked - moved to home page');
        return true;
      }

      logger.warn('All Login button strategies failed');
      return false;

    } catch (error) {
      logger.error('Error finding Login button:', error);
      return false;
    }
  }

  /**
   * Check if already logged in by examining the current page
   */
  async checkExistingLogin() {
    try {
      logger.info('Checking for existing login session...');
      
      // Navigate to X home page
      await this.page.goto('https://x.com/home', { 
        waitUntil: 'networkidle2',
        timeout: 30000 
      });
      
      // Wait a bit for page to load
      await this.page.waitForTimeout(3000);
      
      // Check current URL first
      const currentUrl = this.page.url();
      logger.info(`After navigation, current URL: ${currentUrl}`);
      
      // If we're redirected to login flow, we're not logged in
      if (currentUrl.includes('flow/login') || currentUrl.includes('redirect_after_login')) {
        logger.info('❌ Redirected to login flow - not logged in');
        return false;
      }
      
      // Check if we're on actual home page (logged in)
      const isLoggedIn = await this.isOnHomePage();
      
      if (isLoggedIn) {
        logger.info('✅ Found existing login session!');
        this.isLoggedIn = true;
        return true;
      } else {
        logger.info('❌ No existing login session found');
        return false;
      }
    } catch (error) {
      logger.error('Error checking existing login:', error);
      return false;
    }
  }

  /**
   * Navigate to X (Twitter) and handle login
   */
  async loginToX(username, password) {
    try {
      logger.info('Starting X login process...');
      
      // First, check if we're already logged in
      const existingLogin = await this.checkExistingLogin();
      if (existingLogin) {
        logger.info('✅ Using existing login session');
        return true;
      }
      
      logger.info('No existing session found, proceeding with login...');
      
      // Try multiple login URLs with retry logic
      const loginUrls = [
        'https://twitter.com/login',
        'https://x.com/login',
        'https://twitter.com/i/flow/login',
        'https://x.com/i/flow/login'
      ];
      
      let loginSuccessful = false;
      for (const url of loginUrls) {
        try {
          logger.info(`Trying login URL: ${url}`);
          await this.page.goto(url, { 
            waitUntil: 'networkidle2',
            timeout: 30000
          });
          loginSuccessful = true;
          break;
        } catch (error) {
          logger.warn(`Failed to load ${url}: ${error.message}`);
          await this.page.waitForTimeout(2000);
        }
      }
      
      if (!loginSuccessful) {
        throw new Error('Failed to load any login URL');
      }
      
      // Wait for login form
      await this.page.waitForSelector('input[name="text"]', { timeout: 10000 });
      
      // Enter username
      await this.selectors.safeType('input[name="text"]', username);
      
      // Take screenshot for debugging
      await this.takeScreenshot('login-step1.png');
      
      // Debug: Log all available buttons
      await this.debugAvailableButtons();
      
      // Try multiple ways to find and click Next button
      const nextClicked = await this.findAndClickNextButton();
      if (!nextClicked) {
        // Take another screenshot for debugging
        await this.takeScreenshot('login-step1-failed.png');
        throw new Error('Next button not found');
      }
      
      // Wait for password field with multiple possible selectors
      const passwordField = await this.waitForPasswordField();
      if (!passwordField) {
        // Take screenshot to see what happened
        await this.takeScreenshot('login-no-password-field.png');
        
        // Check if we're on a different login flow (OAuth, etc.)
        const currentUrl = this.page.url();
        logger.info(`Current URL after Next click: ${currentUrl}`);
        
        // Check if we're already logged in
        if (currentUrl.includes('home') || currentUrl.includes('twitter.com')) {
          logger.info('Already logged in - no password needed');
          this.isLoggedIn = true;
          return true;
        }
        
        // Check if we need to handle OAuth or other flows
        if (currentUrl.includes('oauth') || currentUrl.includes('google') || currentUrl.includes('apple')) {
          logger.warn('X is using OAuth flow - manual intervention required');
          await this.takeScreenshot('oauth-login-required.png');
          throw new Error('OAuth login required - please login manually');
        }
        
        // If no password field found, pause for manual login
        logger.warn('Password field not found - pausing for manual login completion');
        logger.info('Please complete the login process manually in the browser window');
        logger.info('The agent will continue once you are logged in...');
        
        // Wait for user to complete login manually
        await this.waitForManualLogin();
        
        // If manual login was successful, we're done
        if (this.isLoggedIn) {
          logger.info('Login completed via manual process');
          return true;
        }
      }
      
      // Only continue with automated password entry if we haven't logged in manually
      if (!this.isLoggedIn) {
        // Enter password with multiple possible selectors
        const passwordTyped = await this.typePassword(password);
        if (!passwordTyped) {
          throw new Error('Failed to type password');
        }
        
        // Take screenshot for debugging
        await this.takeScreenshot('login-step2.png');
        
        // Try multiple ways to find and click Login button
        const loginClicked = await this.findAndClickLoginButton();
        if (!loginClicked) {
          // Take another screenshot for debugging
          await this.takeScreenshot('login-step2-failed.png');
          throw new Error('Log in button not found');
        }
      }
      
      // Wait for potential verification
      await this.handleVerification();
      
      // Wait for page to load after login
      await this.page.waitForNavigation({ waitUntil: 'networkidle2' });
      
      // Additional wait for dynamic content
      await this.page.waitForTimeout(3000);
      
      // Take screenshot to see final state
      await this.takeScreenshot('login-final-state.png');
      
      // Check if login successful
      if (await this.isOnHomePage()) {
        this.isLoggedIn = true;
        logger.info('Successfully logged into X');
        return true;
      } else {
        logger.error('Login failed - not on home page');
        return false;
      }
      
    } catch (error) {
      logger.error('Login error:', error);
      return false;
    }
  }

  /**
   * Handle verification challenges (SMS, email, captcha)
   */
  async handleVerification() {
    try {
      // Check for Cloudflare challenge first
      const isCloudflareChallenge = await this.page.evaluate(() => {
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
        logger.warn('Cloudflare challenge detected - waiting for manual completion');
        await this.takeScreenshot('cloudflare-challenge.png');
        
        // Wait for Cloudflare to complete (up to 2 minutes)
        const maxWait = 2 * 60 * 1000;
        const startTime = Date.now();
        
        while (Date.now() - startTime < maxWait) {
          await this.page.waitForTimeout(5000);
          
          const stillCloudflare = await this.page.evaluate(() => {
            const title = document.title.toLowerCase();
            const bodyText = document.body.innerText.toLowerCase();
            
            return title.includes('cloudflare') || 
                   title.includes('checking your browser') ||
                   bodyText.includes('cloudflare') ||
                   bodyText.includes('checking your browser');
          });
          
          if (!stillCloudflare) {
            logger.info('Cloudflare challenge completed');
            break;
          }
        }
      }

      // Check for SMS verification
      if (await this.page.$('input[data-testid="ocfEnterTextTextInput"]')) {
        logger.info('SMS verification required - waiting for user input');
        await this.waitForUserInput('sms');
      }
      
      // Check for email verification
      if (await this.page.$('input[data-testid="ocfEnterTextTextInput"]')) {
        logger.info('Email verification required - waiting for user input');
        await this.waitForUserInput('email');
      }
      
      // Check for captcha
      if (await this.page.$('iframe[src*="recaptcha"]')) {
        logger.info('CAPTCHA detected - waiting for user to solve');
        await this.waitForUserInput('captcha');
      }
      
    } catch (error) {
      logger.error('Verification handling error:', error);
    }
  }

  /**
   * Wait for user to provide verification code
   */
  async waitForUserInput(type) {
    return new Promise((resolve) => {
      logger.info(`Waiting for ${type} verification. Please check your browser and complete the verification.`);
      
      // In a real implementation, you might want to use a notification system
      // For now, we'll wait and let the user handle it manually
      const checkInterval = setInterval(async () => {
        try {
          if (await this.isOnHomePage()) {
            clearInterval(checkInterval);
            resolve(true);
          }
        } catch (error) {
          // Continue waiting
        }
      }, 2000);
      
      // Timeout after 5 minutes
      setTimeout(() => {
        clearInterval(checkInterval);
        resolve(false);
      }, 300000);
    });
  }

  /**
   * Wait for user to complete login manually
   */
  async waitForManualLogin() {
    logger.info('Waiting for manual login completion...');
    
    // Wait up to 5 minutes for user to complete login
    const maxWaitTime = 5 * 60 * 1000; // 5 minutes
    const checkInterval = 5000; // Check every 5 seconds
    const startTime = Date.now();
    
    while (Date.now() - startTime < maxWaitTime) {
      try {
        // Check if we're now on the home page
        if (await this.isOnHomePage()) {
          logger.info('Manual login completed successfully!');
          this.isLoggedIn = true;
          return true;
        }
        
        // Wait before next check
        await this.page.waitForTimeout(checkInterval);
        
        // Log progress every 30 seconds
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        if (elapsed % 30 === 0) {
          logger.info(`Still waiting for login... (${elapsed}s elapsed)`);
        }
        
      } catch (error) {
        logger.warn('Error checking login status:', error);
        await this.page.waitForTimeout(checkInterval);
      }
    }
    
    throw new Error('Manual login timeout - please try again');
  }

  /**
   * Check if we're on the X home page
   */
  async isOnHomePage() {
    try {
      const currentUrl = this.page.url();
      logger.info(`Checking home page. Current URL: ${currentUrl}`);
      
      // Check URL patterns - be more specific about what constitutes a home page
      if (currentUrl.includes('/home') && !currentUrl.includes('login') && !currentUrl.includes('flow')) {
        logger.info('URL suggests we are on actual home page');
        return true;
      }
      
      // Check for login redirect URLs (these are NOT home pages)
      if (currentUrl.includes('flow/login') || currentUrl.includes('redirect_after_login')) {
        logger.info('URL indicates login redirect page, not home page');
        return false;
      }
      
      // Check for error pages
      const errorText = await this.page.evaluate(() => {
        return document.body.innerText.includes('Something went wrong') || 
               document.body.innerText.includes('Try again');
      });
      
      if (errorText) {
        logger.info('Page contains error message - not home page');
        return false;
      }
      
      // Check for home page elements
      const homeElements = [
        '[data-testid="primaryColumn"]',
        '[data-testid="sidebarColumn"]',
        '[data-testid="tweet"]',
        '[aria-label="Home timeline"]',
        'div[role="main"]'
      ];
      
      for (const selector of homeElements) {
        try {
          await this.page.waitForSelector(selector, { timeout: 2000 });
          logger.info(`Found home page element: ${selector}`);
          return true;
        } catch {
          // Continue to next selector
        }
      }
      
      // Check if we can find any tweets or timeline content
      const hasContent = await this.page.evaluate(() => {
        const tweets = document.querySelectorAll('[data-testid="tweet"]');
        const timeline = document.querySelector('[aria-label*="timeline"]');
        const sidebar = document.querySelector('[data-testid="sidebarColumn"]');
        
        return tweets.length > 0 || timeline || sidebar;
      });
      
      if (hasContent) {
        logger.info('Found timeline content - likely on home page');
        return true;
      }
      
      logger.warn('No home page indicators found');
      return false;
      
    } catch (error) {
      logger.error('Error checking home page:', error);
      return false;
    }
  }

  /**
   * Find tweets using adaptive selector system
   */
  async findTweetsAdaptive() {
    try {
      logger.info('🔍 Finding tweets with adaptive selector system...');
      
      const result = await this.adaptiveSelector.findElements(this.page, 'tweets', {
        maxRetries: 3,
        waitTime: 2000
      });

      if (!result.success) {
        logger.warn('❌ Adaptive selector failed to find tweets');
        return [];
      }

      // Extract tweet data from found elements
      const tweets = [];
      for (let i = 0; i < result.elements.length; i++) {
        try {
          const tweetData = await this.page.evaluate((element, index) => {
            // Extract text content
            const textElement = element.querySelector('[data-testid="tweetText"]') || 
                              element.querySelector('div[lang]') ||
                              element.querySelector('span[lang]') ||
                              element.querySelector('div[dir="auto"]');
            
            const text = textElement ? textElement.innerText.trim() : '';
            
            // Extract author
            const authorElement = element.querySelector('[data-testid="User-Name"]') ||
                                element.querySelector('a[role="link"] span') ||
                                element.querySelector('article a[href*="/"] span');
            
            const author = authorElement ? authorElement.innerText.trim() : '';
            
            // Extract time
            const timeElement = element.querySelector('time') ||
                              element.querySelector('[data-testid="Time"]');
            
            const time = timeElement ? timeElement.innerText.trim() : '';
            
            // Check for interaction buttons
            const replyButton = element.querySelector('[data-testid="reply"]') ||
                              element.querySelector('[aria-label*="Reply"]');
            
            const likeButton = element.querySelector('[data-testid="like"]') ||
                             element.querySelector('[aria-label*="Like"]');
            
            return {
              id: index,
              text: text,
              author: author,
              time: time,
              hasReplyButton: !!replyButton,
              hasLikeButton: !!likeButton,
              element: element
            };
          }, result.elements[i], i);

          if (tweetData.text && tweetData.text.length > 10) {
            tweets.push(tweetData);
          }
        } catch (error) {
          logger.warn(`Error extracting tweet data from element ${i}:`, error);
        }
      }

      logger.info(`✅ Found ${tweets.length} tweets using adaptive selector: ${result.selector}`);
      return tweets;

    } catch (error) {
      logger.error('Error finding tweets with adaptive selector:', error);
      return [];
    }
  }

  /**
   * Analyze page content and identify interactive elements
   */
  async analyzePage() {
    try {
      // Take screenshot for debugging
      await this.takeScreenshot('analyze-page-debug.png');
      
      const pageContent = await this.page.evaluate(() => {
        const posts = [];
        
        // Check if we're seeing an error message (not logged in)
        const errorMessage = document.querySelector('[data-testid="primaryColumn"]');
        if (errorMessage && errorMessage.innerText.includes('Something went wrong')) {
          console.log('Page shows error message - likely not logged in');
          return {
            posts: [],
            url: window.location.href,
            title: document.title,
            error: 'Not logged in or page error'
          };
        }
        
        // Debug: Log all available elements with data-testid
        const allTestIds = Array.from(document.querySelectorAll('[data-testid]')).map(el => el.getAttribute('data-testid'));
        console.log('Available data-testids:', [...new Set(allTestIds)]);
        
      // Comprehensive approach to find tweets on X
      let elements = [];

      // Strategy 1: Look for article elements (most common tweet container)
      const articles = document.querySelectorAll('article');
      if (articles.length > 0) {
        console.log(`Found ${articles.length} article elements`);
        elements = articles;
      }

      // Strategy 2: If no articles, look for divs with tweet-like structure
      if (elements.length === 0) {
        console.log('No articles found, looking for tweet-like divs...');

        const allDivs = document.querySelectorAll('div');
        elements = Array.from(allDivs).filter(div => {
          const text = div.innerText;
          const hasText = text && text.length > 20 && text.length < 1000;
          const hasAuthor = div.querySelector('a[role="link"] span, [data-testid="User-Name"]');
          const hasActions = div.querySelector('[data-testid="reply"], [data-testid="like"], [aria-label*="Reply"], [aria-label*="Like"]');
          const hasTime = div.querySelector('time, [data-testid="Time"]');

          // Must have text and at least one other indicator
          return hasText && (hasAuthor || hasActions || hasTime);
        });

        console.log(`Found ${elements.length} potential tweet divs`);
      }

      // Strategy 3: Look for any element with tweet text
      if (elements.length === 0) {
        console.log('No tweet containers found, looking for tweet text elements...');

        const textElements = document.querySelectorAll('*');
        elements = Array.from(textElements).filter(el => {
          const text = el.innerText;
          const hasText = text && text.length > 30 && text.length < 500;
          const isNotContainer = !el.querySelector('article, [role="article"]');
          const hasTweetStructure = text.includes('@') || text.includes('#') || text.includes('http');

          return hasText && isNotContainer && hasTweetStructure;
        });

        console.log(`Found ${elements.length} potential tweet text elements`);
      }

      // Strategy 4: Use adaptive selector strategies if still no elements found
      if (elements.length === 0) {
        console.log('No elements found with standard strategies, trying adaptive selectors...');
        
        // Try adaptive selector strategies
        const adaptiveSelectors = [
          'article[role="article"]',
          '[data-testid="tweet"]',
          'div[data-testid="cellInnerDiv"]',
          'div[data-testid="tweetText"]',
          'article div[lang]',
          'div[dir="auto"]'
        ];
        
        for (const selector of adaptiveSelectors) {
          const found = document.querySelectorAll(selector);
          if (found.length > 0) {
            console.log(`Found ${found.length} elements with adaptive selector: ${selector}`);
            elements = found;
            break;
          }
        }
      }
        
        console.log(`Total elements found: ${elements.length}`);
        
        // Process elements and assign consistent IDs
        const processedPosts = [];
        
        elements.forEach((element, index) => {
          // Extract text content - try multiple approaches
          let textContent = '';
          
          // Method 1: Look for specific tweet text selectors
          const textSelectors = [
            '[data-testid="tweetText"]',
            '[data-testid="tweetText"] span',
            'div[lang]',
            'span[lang]',
            '.css-901oao'
          ];
          
          for (const selector of textSelectors) {
            const textEl = element.querySelector(selector);
            if (textEl && textEl.innerText.trim()) {
              textContent = textEl.innerText.trim();
              break;
            }
          }
          
          // Method 2: If no specific text found, use element's own text
          if (!textContent) {
            textContent = element.innerText.trim();
          }
          
          // Method 3: Clean up the text (remove author, time, actions)
          if (textContent) {
            // Remove common non-tweet text patterns
            textContent = textContent
              .replace(/^@\w+\s*/, '') // Remove leading @username
              .replace(/\d+h\s*$/, '') // Remove trailing time
              .replace(/Show this thread.*$/, '') // Remove thread text
              .replace(/Replying to.*$/, '') // Remove reply context
              .trim();
          }
          
          // Extract author - try multiple approaches
          let author = 'Unknown';
          const authorSelectors = [
            '[data-testid="User-Name"]',
            '[data-testid="User-Name"] span',
            'a[role="link"] span',
            '.css-901oao.css-16my406.r-poiln3.r-bcqeeo.r-qvutc0'
          ];
          
          for (const selector of authorSelectors) {
            const authorEl = element.querySelector(selector);
            if (authorEl && authorEl.innerText.trim()) {
              author = authorEl.innerText.trim();
              break;
            }
          }
          
          // If no author found, try to extract from the element's text
          if (author === 'Unknown') {
            const fullText = element.innerText;
            const authorMatch = fullText.match(/^@(\w+)/);
            if (authorMatch) {
              author = '@' + authorMatch[1];
            }
          }
          
          // Check for interaction elements
          const hasReply = !!(
            element.querySelector('[data-testid="reply"]') ||
            element.querySelector('[aria-label*="Reply"]') ||
            element.querySelector('[aria-label*="reply"]')
          );
          
          // Only add if we have meaningful text content
          if (textContent && textContent.length > 10 && textContent.length < 1000) {
            processedPosts.push({
              element: element,
              text: textContent,
              author: author,
              hasReply: hasReply,
              debug: {
                textLength: textContent.length,
                authorFound: author !== 'Unknown',
                hasReply: hasReply,
                elementTag: element.tagName,
                elementClasses: element.className.substring(0, 100)
              }
            });
          }
        });
        
        // Assign consistent IDs based on page order
        processedPosts.forEach((postData, index) => {
          posts.push({
            id: index, // Consistent ID based on page order
            text: postData.text,
            author: postData.author,
            element: postData.element.outerHTML.substring(0, 500),
            hasReply: postData.hasReply,
            debug: postData.debug
          });
        });
        
        console.log(`Found ${posts.length} posts total`);
        posts.forEach((post, index) => {
          console.log(`Post ${index}:`, {
            text: post.text.substring(0, 100) + '...',
            author: post.author,
            debug: post.debug
          });
        });
        
        return {
          posts,
          url: window.location.href,
          title: document.title
        };
      });
      
      logger.info(`Page analysis complete. Found ${pageContent.posts.length} posts on ${pageContent.url}`);
      return pageContent;
    } catch (error) {
      logger.error('Page analysis error:', error);
      return null;
    }
  }

  /**
   * Use AI to decide which posts to interact with
   */
  async decideInteractions(pageContent) {
    try {
      return await this.aiService.analyzePosts(pageContent.posts);
    } catch (error) {
      logger.error('AI decision making error:', error);
      return [];
    }
  }

  /**
   * Generate a comment for a specific post (wrapper for aiService)
   */
  async generateComment(post) {
    return await this.aiService.generateComment(post);
  }

  /**
   * Generate a quote retweet for a specific post (wrapper for aiService)
   */
  async generateQuoteRetweet(post) {
    return await this.aiService.generateQuoteRetweet(post);
  }

  /**
   * Generate a comment for a specific post
   */
  async generateCommentOld(post) {
    try {
      return await this.aiService.generateComment(post);
    } catch (error) {
      logger.error('Comment generation error:', error);
      return null;
    }
  }

  /**
   * Generate a quote retweet for a specific post
   */
  async generateQuoteRetweet(post) {
    try {
      return await this.aiService.generateQuoteRetweet(post);
    } catch (error) {
      logger.error('Quote retweet generation error:', error);
      return null;
    }
  }

  /**
   * Interact with a specific post
   */
  async interactWithPost(postId, action, comment = null) {
    logger.info(`Interacting with post ${postId}: ${action}`);
    try {
      if (action === 'comment' && comment) {
        await this.commentOnPost(postId, comment);
      } else if (action === 'like') {
        await this.likePost(postId);
      } else if (action === 'retweet') {
        await this.retweetPost(postId);
      }
    } catch (error) {
      logger.error(`Error interacting with post ${postId}:`, error);
    }
  }

  /**
   * Quote retweet a specific post using adaptive selector
   */
  async quoteRetweetPost(postId, quoteText) {
    try {
      logger.info(`🔄 Quote retweeting post ${postId}...`);
      
      // Find retweet button using adaptive selector
      const retweetResult = await this.adaptiveSelector.findAndClick(this.page, 'retweetButton', {
        textContent: 'Retweet',
        index: postId
      });

      if (!retweetResult.success) {
        logger.warn('❌ Could not find retweet button with adaptive selector');
        return { success: false, error: 'Retweet button not found' };
      }

      // Wait for retweet modal to appear
      await this.page.waitForTimeout(2000);

      // Look for "Quote Tweet" option
      const quoteTweetResult = await this.adaptiveSelector.findAndClick(this.page, 'quoteTweetButton', {
        textContent: 'Quote Tweet'
      });

      if (!quoteTweetResult.success) {
        logger.warn('❌ Could not find Quote Tweet option');
        return { success: false, error: 'Quote Tweet option not found' };
      }

      // Wait for compose modal to appear
      await this.page.waitForTimeout(2000);

      // Find compose text area and add quote text
      const composeResult = await this.adaptiveSelector.findAndType(this.page, 'composeText', quoteText);

      if (!composeResult.success) {
        logger.warn('❌ Could not find compose text area for quote retweet');
        return { success: false, error: 'Compose text area not found' };
      }

      // Wait a bit before posting
      await this.page.waitForTimeout(1000);

      // Find and click post button
      const postResult = await this.adaptiveSelector.findAndClick(this.page, 'postButton', {
        textContent: 'Post'
      });

      if (!postResult.success) {
        logger.warn('❌ Could not find post button for quote retweet');
        return { success: false, error: 'Post button not found' };
      }

      logger.info(`✅ Successfully quote retweeted post ${postId}`);
      return { success: true };

    } catch (error) {
      logger.error('Error quote retweeting with adaptive selector:', error);
      
      // Analyze the failure and improve strategies
      await this.adaptiveSelector.analyzeAndImprove(this.page, 'retweetButton', error);
      
      return { success: false, error: error.message };
    }
  }

  /**
   * Comment on a specific post using adaptive selector
   */
  async commentOnPostAdaptive(postId, commentText) {
    try {
      logger.info(`💬 Commenting on post ${postId} using adaptive selector...`);
      
      // Find reply button using adaptive selector
      const replyResult = await this.adaptiveSelector.findAndClick(this.page, 'replyButton', {
        textContent: 'Reply',
        index: postId
      });

      if (!replyResult.success) {
        logger.warn('❌ Could not find reply button with adaptive selector');
        return { success: false, error: 'Reply button not found' };
      }

      // Wait for compose modal to appear
      await this.page.waitForTimeout(2000);

      // Find compose text area using adaptive selector
      const composeResult = await this.adaptiveSelector.findAndType(this.page, 'composeText', commentText);

      if (!composeResult.success) {
        logger.warn('❌ Could not find compose text area with adaptive selector');
        return { success: false, error: 'Compose text area not found' };
      }

      // Wait a bit before posting
      await this.page.waitForTimeout(1000);

      // Find and click post button
      const postResult = await this.adaptiveSelector.findAndClick(this.page, 'postButton', {
        textContent: 'Post'
      });

      if (!postResult.success) {
        logger.warn('❌ Could not find post button with adaptive selector');
        return { success: false, error: 'Post button not found' };
      }

      logger.info(`✅ Successfully commented on post ${postId} using adaptive selector`);
      return { success: true };

    } catch (error) {
      logger.error('Error commenting with adaptive selector:', error);
      
      // Analyze the failure and improve strategies
      await this.adaptiveSelector.analyzeAndImprove(this.page, 'replyButton', error);
      
      return { success: false, error: error.message };
    }
  }

  /**
   * Comment on a specific post
   */
  async commentOnPost(postId, comment) {
    try {
      // Find the post element
      const postElement = await this.page.$(`[data-testid="tweet"]:nth-child(${postId + 1})`);
      
      if (!postElement) {
        logger.warn(`Post ${postId} not found`);
        return;
      }

      // Click reply button
      const replyButton = await postElement.$('[data-testid="reply"]');
      if (replyButton) {
        await replyButton.click();
        
        // Wait for reply box
        await this.page.waitForSelector('[data-testid="tweetTextarea_0"]', { timeout: 5000 });
        
        // Type comment
        await this.selectors.safeType('[data-testid="tweetTextarea_0"]', comment);
        
        // Click tweet button
        await this.selectors.safeClick('[data-testid="tweetButton"]');
        
        logger.info(`Commented on post ${postId}: ${comment}`);
      }
    } catch (error) {
      logger.error(`Error commenting on post ${postId}:`, error);
    }
  }

  /**
   * Like a specific post
   */
  async likePost(postId) {
    try {
      const postElement = await this.page.$(`[data-testid="tweet"]:nth-child(${postId + 1})`);
      
      if (postElement) {
        const likeButton = await postElement.$('[data-testid="like"]');
        if (likeButton) {
          await likeButton.click();
          logger.info(`Liked post ${postId}`);
        }
      }
    } catch (error) {
      logger.error(`Error liking post ${postId}:`, error);
    }
  }

  /**
   * Retweet a specific post
   */
  async retweetPost(postId) {
    try {
      const postElement = await this.page.$(`[data-testid="tweet"]:nth-child(${postId + 1})`);
      
      if (postElement) {
        const retweetButton = await postElement.$('[data-testid="retweet"]');
        if (retweetButton) {
          await retweetButton.click();
          
          // Click confirm retweet
          await this.page.waitForSelector('[data-testid="retweetConfirm"]', { timeout: 3000 });
          await this.page.click('[data-testid="retweetConfirm"]');
          
          logger.info(`Retweeted post ${postId}`);
        }
      }
    } catch (error) {
      logger.error(`Error retweeting post ${postId}:`, error);
    }
  }

  /**
   * Navigate to trending topics
   */
  async navigateToTrending() {
    try {
      await this.page.goto('https://x.com/explore/tabs/trending', { waitUntil: 'networkidle2' });
      await this.page.waitForTimeout(3000);
      
      // Scroll to load more content
      await this.scrollToLoadMore();
      
      // Check if we're actually logged in and can see content
      const hasContent = await this.page.evaluate(() => {
        const errorMessage = document.querySelector('[data-testid="primaryColumn"]');
        if (errorMessage && errorMessage.innerText.includes('Something went wrong')) {
          return false;
        }
        
        // Look for any tweet-like content
        const tweets = document.querySelectorAll('[data-testid="tweet"], article[role="article"], [data-testid="cellInnerDiv"]');
        return tweets.length > 0;
      });
      
      if (!hasContent) {
        logger.warn('No content found on trending page - may need to login or page is loading');
        await this.takeScreenshot('trending-no-content.png');
        
        // Try refreshing the page
        await this.page.reload({ waitUntil: 'networkidle2' });
        await this.page.waitForTimeout(5000);
        
        // Scroll again after reload
        await this.scrollToLoadMore();
      }
      
      logger.info('Navigated to trending topics');
    } catch (error) {
      logger.error('Error navigating to trending:', error);
    }
  }

  /**
   * Navigate to home feed
   */
  async navigateToHome() {
    try {
      logger.info('Navigating to home feed...');
      
      // Ensure page is ready before navigation
      if (!await this.isPageReady()) {
        throw new Error('Page is not ready for navigation');
      }
      
      // Wait for any ongoing navigation to complete
      try {
        await this.page.waitForLoadState?.('networkidle') || await this.page.waitForTimeout(1000);
      } catch (e) {
        // Ignore if waitForLoadState is not available
      }
      
      // Navigate with retry logic
      let retries = 3;
      while (retries > 0) {
        try {
          await this.page.goto('https://x.com/home', { 
            waitUntil: 'networkidle2',
            timeout: 30000 
          });
          break;
        } catch (navError) {
          retries--;
          if (retries === 0) throw navError;
          logger.warn(`Navigation attempt failed, retrying... (${retries} left)`);
          await this.page.waitForTimeout(2000);
        }
      }
      
      // Wait for page to stabilize
      await this.page.waitForTimeout(3000);
      
      // Verify page is ready
      const currentUrl = await this.page.url();
      logger.info(`Successfully navigated to: ${currentUrl}`);
      
      // Scroll to load more content
      await this.scrollToLoadMore();
      
      logger.info('✅ Navigated to home feed successfully');
    } catch (error) {
      logger.error('❌ Error navigating to home:', error);
      throw error; // Re-throw to let caller handle
    }
  }

  /**
   * Scroll to load more posts
   */
  async scrollToLoadMore() {
    try {
      // Ensure page is ready before scrolling
      if (!this.page || this.page.isClosed()) {
        logger.warn('Page not available for scrolling');
        return;
      }
      
      // Wait for page to be ready
      await this.page.waitForTimeout(1000);
      
      await this.page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      
      // Wait for new content to load
      await this.page.waitForTimeout(2000);
      
      logger.info('✅ Scrolled to load more content');
    } catch (error) {
      logger.error('❌ Error scrolling:', error);
      // Don't throw - scrolling failure shouldn't stop the main flow
    }
  }

  /**
   * Take screenshot for debugging
   */
  async takeScreenshot(filename = 'screenshot.png') {
    try {
      const fs = await import('fs');
      const path = await import('path');
      
      // Ensure screenshots directory exists
      const screenshotsDir = path.join(process.cwd(), 'screenshots');
      if (!fs.existsSync(screenshotsDir)) {
        fs.mkdirSync(screenshotsDir, { recursive: true });
      }
      
      const screenshotPath = path.join(screenshotsDir, filename);
      await this.page.screenshot({ path: screenshotPath });
      logger.info(`Screenshot saved: ${screenshotPath}`);
    } catch (error) {
      logger.error('Screenshot error:', error);
    }
  }

  /**
   * Close the browser
   */
  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('Browser closed');
    }
  }
}

export default WebAgent;
