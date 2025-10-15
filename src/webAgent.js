/***********************************************************************
 * WebAgent – Puppeteer‑based browser controller for X (Twitter)
 *
 *   •  One‑time async initialization (`await webAgent.init()`).
 *   •  Centralised navigation & interaction helpers.
 *   •  Proper password‑field detection.
 *   •  Clean JSON‑only AI integration via `aiService`.
 *   •  Minor refactors for readability and maintainability.
 ***********************************************************************/
import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';

import { config } from './config.js';
import logger from './logger.js';
import SelectorUtils from './selectorUtils.js';
import AdaptiveSelector from './adaptiveSelector.js';
import AIService from './aiService.js';

class WebAgent {
  /* ------------------------------------------------------------------*/
  /*   Construction – nothing async                                 */
  /* ------------------------------------------------------------------*/
  constructor() {
    /* Browser / page */
    this.browser = null;
    this.page = null;

    /* Session handling */
    this.userDataDir = './browser-session';
    this.isLoggedIn = false;

    /* Helper utilities */
    this.selectors = null;        // instantiated after the page is ready
    this.adaptiveSelector = new AdaptiveSelector();
    this.aiService = new AIService();
  }

  /* ------------------------------------------------------------------*/
  /*   One‑time async initialisation                                 */
  /* ------------------------------------------------------------------*/
  async init() {
    /* 1️⃣  Prepare session folder  */
    this.ensureSessionDirectory();

    /* 2️⃣  Launch Puppeteer */
    this.browser = await puppeteer.launch({
      headless: config.agent.headless,
      defaultViewport: null,
      userDataDir: this.userDataDir,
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
        '--disable-default-apps',
      ],
    });

    /* 3️⃣  Create first page & set stealth tweaks  */
    this.page = await this.browser.newPage();

    /* User‑agent & viewport */
    await this.page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    await this.page.setViewport({ width: 1920, height: 1080 });

    /* Minimal anti‑detection tweaks (matches the old code) */
    await this.page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
      });
      window.chrome = { runtime: {} };
    });

    /* 4️⃣  Initialise helper utilities */
    this.selectors = new SelectorUtils(this.page);

    /* 5️⃣  Initialise the AI layer */
    await this.aiService.init();

    logger.info('WebAgent ready – browser launched, page created, helpers initialised');
  }

  /* ------------------------------------------------------------------*/
  /*   Session folder helpers                                         */
  /* ------------------------------------------------------------------*/
  ensureSessionDirectory() {
    if (!fs.existsSync(this.userDataDir)) {
      fs.mkdirSync(this.userDataDir, { recursive: true });
      logger.info(`Created browser session directory: ${this.userDataDir}`);
    } else {
      logger.info(`Using existing browser session directory: ${this.userDataDir}`);
    }
  }

  /**
   * Remove the entire session dir – useful for a fresh start.
   */
  clearSession() {
    if (fs.existsSync(this.userDataDir)) {
      fs.rmSync(this.userDataDir, { recursive: true, force: true });
      logger.info(`Cleared browser session directory: ${this.userDataDir}`);
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Page readiness helpers                                        */
  /* ------------------------------------------------------------------*/
  async isPageReady() {
    try {
      if (!this.page || this.page.isClosed()) return false;
      const ready = await this.page.evaluate(() => document.readyState === 'complete');
      return !!ready;
    } catch (e) {
      logger.warn('Error checking page readiness:', e);
      return false;
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Login helpers – they mimic the original logic               */
  /* ------------------------------------------------------------------*/
  async loginToX(username, password) {
    logger.info('Starting X login process…');
    try {
      /* 1️⃣  Check if already logged in – fast exit */
      if (await this.checkExistingLogin()) {
        logger.info('✅ Already logged in');
        return true;
      }

      /* 2️⃣  Navigate to the login form */
      const loginUrls = [
        'https://x.com/login',
        'https://twitter.com/login',
        'https://x.com/i/flow/login',
        'https://twitter.com/i/flow/login',
      ];

      let loggedIn = false;
      for (const url of loginUrls) {
        try {
          logger.info(`Trying login URL: ${url}`);
          await this.page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
          loggedIn = true;
          break;
        } catch (e) {
          logger.warn(`Failed to load ${url}: ${e.message}`);
          await this.delay(2000);
        }
      }

      if (!loggedIn) throw new Error('Could not navigate to any login page');

      /* 3️⃣  Enter username & hit Next */
      await this.selectors.safeType('input[name="text"]', username);
      await this.takeScreenshot('login-username-typed.png');
      if (!(await this.findAndClickNextButton())) {
        await this.takeScreenshot('next-button-failure.png');
        throw new Error('Next button not found');
      }

      /* 4️⃣  Await password field */
      if (!(await this.waitForPasswordField())) {
        const curUrl = this.page.url();
        if (/home|twitter\.com/.test(curUrl)) {
          logger.info('Login seemed to complete automatically – assuming success');
          this.isLoggedIn = true;
          return true;
        }
        await this.takeScreenshot('no-password-field.png');
        throw new Error('Password field could not be located');
      }

      /* 5️⃣  Enter password & hit Log In */
      await this.selectors.safeType('input[name="password"]', password);
      await this.takeScreenshot('login-password-typed.png');
      if (!(await this.findAndClickLoginButton())) {
        await this.takeScreenshot('login-button-failure.png');
        throw new Error('Login button not found');
      }

      /* 6️⃣  Wait for the home page to settle */
      await this.handleVerification();            // Cloudflare / 2‑FA
      await this.page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 60000 });

      /* 7️⃣  Final sanity check */
      if (!(await this.isOnHomePage())) {
        logger.warn('Login flow ended but still not on home page');
        return false;
      }

      this.isLoggedIn = true;
      logger.info('✅ Logged into X successfully');
      return true;
    } catch (e) {
      logger.error('Login error:', e);
      return false;
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Helpers that deal with specific UI actions (Next, Login…)      */
  /* ------------------------------------------------------------------*/

  async findAndClickNextButton() {
    /* Strategy 1: button with "Next" text */
    if (await this.selectors.clickButtonByText('Next')) return true;

    /* Strategy 2: button with "Continue" text */
    if (await this.selectors.clickButtonByText('Continue')) return true;

    /* Strategy 3: generic submit button */
    if (await this.selectors.safeClick('button[type="submit"]')) return true;

    /* Strategy 4: data‑test‑id "next" */
    if (await this.selectors.safeClick('[data-testid="next"]')) return true;

    /* Strategy 5: JS search */
    const jsClicked = await this.page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
      const nextBtn = btns.find(
        el => /next|continue|submit/i.test(el.textContent?.toLowerCase().trim() || '')
      );
      if (nextBtn) {
        nextBtn.click();
        return true;
      }
      return false;
    });
    if (jsClicked) return true;

    /* Strategy 6: press Enter */
    await this.page.keyboard.press('Enter');
    await this.page.waitForTimeout(2000);
    const pwdField = await this.page.$('input[name="password"]');
    if (pwdField) return true;

    logger.warn('All strategies to click “Next” button failed');
    return false;
  }

  async findAndClickLoginButton() {
    /* Strategy 1: button with "Log in" text */
    if (await this.selectors.clickButtonByText('Log in')) return true;

    /* Strategy 2: button with "Sign in" text */
    if (await this.selectors.clickButtonByText('Sign in')) return true;

    /* Strategy 3: generic submit button */
    if (await this.selectors.safeClick('button[type="submit"]')) return true;

    /* Strategy 4: data‑test‑id "login" */
    if (await this.selectors.safeClick('[data-testid="login"]')) return true;

    /* Strategy 5: JS search */
    const jsClicked = await this.page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
      const loginBtn = btns.find(
        el =>
          /log\s?in|sign\s?in|login/i.test(el.textContent?.toLowerCase().trim() || '')
      );
      if (loginBtn) {
        loginBtn.click();
        return true;
      }
      return false;
    });
    if (jsClicked) return true;

    /* Strategy 6: press Enter */
    await this.page.keyboard.press('Enter');
    await this.page.waitForTimeout(2000);
    const homeLink = await this.page.$('a[href="/home"]');
    if (homeLink) return true;

    logger.warn('All strategies to click “Log in” button failed');
    return false;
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

  async waitForPasswordField() {
    /* 1️⃣  Standard selector */
    const standard = await this.page.waitForSelector('input[name="password"]', {
      timeout: 3000,
    }).catch(() => null);
    if (standard) return true;

    /* 2️⃣  Type‑based selector */
    const typeBased = await this.page.waitForSelector('input[type="password"]', {
      timeout: 3000,
    }).catch(() => null);
    if (typeBased) return true;

    /* 3️⃣  Data‑test‑id selector */
    const dataTestId = await this.page.waitForSelector('[data-testid="password"]', {
      timeout: 3000,
    }).catch(() => null);
    if (dataTestId) return true;

    /* 4️⃣  JS search (only booleans, can’t return element handles) */
    const found = await this.page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input'));
      return inputs.some(
        input =>
          input.type === 'password' ||
          input.name === 'password' ||
          input.placeholder?.toLowerCase().includes('password')
      );
    });
    if (found) return true;

    return false;
  }

  /* ------------------------------------------------------------------*/
  /*   Home navigation helpers                                       */
  /* ------------------------------------------------------------------*/

  /**
   * Go to the X home timeline
   * Uses the standard navigation + wait‑for‑selectors strategy
   */
  async navigateToHome() {
    if (!await this.isPageReady()) throw new Error('Page not ready for navigation');

    try {
      await this.page.goto('https://x.com/home', {
        waitUntil: 'networkidle2',
        timeout: 30000,
      });

      /* Small wait for dynamic content to settle  */
      await this.page.waitForTimeout(3000);

      /* Quick sanity check – make sure we’re really on the home page */
      if (!(await this.isOnHomePage())) {
        throw new Error('Navigation did not land on the home page');
      }

      await this.scrollToLoadMore(); // pre‑load a bit of content
      logger.info('✅ Navigated to home page');
    } catch (e) {
      logger.error('navigateToHome error:', e);
      throw e;
    }
  }

  /**
   * Go to the X Trending page
   */
  async navigateToTrending() {
    try {
      await this.page.goto('https://x.com/explore/tabs/trending', {
        waitUntil: 'networkidle2',
        timeout: 30000,
      });
      await this.page.waitForTimeout(3000);
      await this.scrollToLoadMore();
      logger.info('✅ Navigated to trending page');
    } catch (e) {
      logger.error('navigateToTrending error:', e);
      throw e;
    }
  }

  /**
   * Check whether the current page looks like the logged‑in home page.
   * (A handful of heuristics that work on X at the time of writing.)
   */
  async isOnHomePage() {
    const url = this.page.url();
    if (/home/.test(url) || /twitter\.com/.test(url)) {
      const hasTimeline = await this.page.$('[data-testid="primaryColumn"]')
        .then(el => !!el)
        .catch(() => false);
      if (hasTimeline) return true;
    }

    /* Fallback – look for a tweet container */
    const hasTweet = await this.page.$('[data-testid="tweet"]').then(el => !!el).catch(() => false);
    if (hasTweet) return true;

    return false;
  }

  /* ------------------------------------------------------------------*/
  /*   Scraping helpers – tweets / page content                       */
  /* ------------------------------------------------------------------*/

  async analyzePage() {
    await this.takeScreenshot('analyze-page-before.png');
    try {
      const pageContent = await this.page.evaluate(() => {
        /* -------  Helper: element list helpers ----------------------- */
        const asArray = arr => Array.from(arr);

        /* -------  1️⃣  Grab all tweets (article nodes) -------------- */
        const articles = asArray(document.querySelectorAll('article'));
        const posts = [];
        articles.forEach((article, idx) => {
          const txtEl = article.querySelector(
            '[data-testid="tweetText"]' ||
              'div[lang]' ||
              'span[lang]' ||
              'div[dir="auto"]'
          );
          const text = txtEl?.innerText?.trim() ?? '';

          const authorEl = article.querySelector(
            '[data-testid="User-Name"]' ||
              'a[role="link"] span' ||
              'span[aria-label]::text'
          );
          const author = authorEl?.innerText?.trim() ?? '';

          const timeEl = article.querySelector('time') || article.querySelector('[data-testid="Time"]');
          const time = timeEl?.innerText?.trim() ?? '';

          const hasLike = !!article.querySelector('[data-testid="like"]');
          const hasReply = !!article.querySelector('[data-testid="reply"]');

          if (text.length > 10 && text.length < 2000) {
            posts.push({
              id: idx,
              text,
              author,
              time,
              liked: hasLike,
              replied: hasReply,
              debug: {
                tag: article.tagName,
                classes: article.className,
              },
            });
          }
        });

        /* -------  2️⃣  Return plain JS object  ----------------------- */
        return {
          posts,
          url: document.location.href,
          title: document.title,
        };
      });

      logger.info(`analyzePage: ${pageContent.posts.length} posts found`);
      return pageContent;
    } catch (e) {
      logger.error('analyzePage error:', e);
      return { posts: [], url: '', title: '' };
    }
  }

  /**
   * Find tweets with the AdaptiveSelector system and map them
   * to an array that the rest of the bot can use.
   */
  async findTweetsAdaptive() {
    try {
      const res = await this.adaptiveSelector.findElements(this.page, 'tweets', {
        maxRetries: 3,
        waitTime: 2000,
      });

      if (!res.success) {
        logger.warn('Adaptive selector failed to find tweets');
        return [];
      }

      /* Build the array of tweet data */
      const tweets = await Promise.all(
        res.elements.map(async (el, idx) => {
          return this.page.evaluate(
            (node, i) => {
              const textNode =
                node.querySelector('[data-testid="tweetText"]') ||
                node.querySelector('div[lang]') ||
                node.querySelector('span[lang]') ||
                node.querySelector('div[dir="auto"]');
              const text = textNode?.innerText?.trim() ?? '';

              const authorNode =
                node.querySelector('[data-testid="User-Name"]') ||
                node.querySelector('a[role="link"] span') ||
                node.querySelector('div[role="link"] span');
              const author = authorNode?.innerText?.trim() ?? '';

              const timeNode = node.querySelector('time') || node.querySelector('[data-testid="Time"]');
              const time = timeNode?.innerText?.trim() ?? '';

              return {
                id: i,
                text,
                author,
                time,
                debug: { tag: node.tagName, classes: node.className },
              };
            },
            el,
            idx
          );
        })
      );

      logger.info(`✅ ${tweets.length} tweets returned by adaptive selector`);
      return tweets;
    } catch (e) {
      logger.error('findTweetsAdaptive error:', e);
      return [];
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Interaction helpers – comment, like, retweet, quote‑retweet     */
  /* ------------------------------------------------------------------*/

  async commentOnPost(postIdx, comment) {
    try {
      const selector = `[data-testid="tweet"]:nth-child(${postIdx + 1})`;
      const postEl = await this.page.$(selector);
      if (!postEl) {
        logger.warn(`Tweet ${postIdx} not found`);
        return false;
      }

      const replyBtn = await postEl.$('[data-testid="reply"]');
      if (!replyBtn) return false;

      await replyBtn.click();
      await this.page.waitForSelector('[data-testid="tweetTextarea_0"]', { timeout: 5000 });
      await this.selectors.safeType('[data-testid="tweetTextarea_0"]', comment);
      await this.selectors.safeClick('[data-testid="tweetButton"]');
      logger.info(`✅ Commented on tweet ${postIdx}`);
      return true;
    } catch (e) {
      logger.error(`commentOnPost error (tweet ${postIdx}):`, e);
      return false;
    }
  }

  async likePost(postIdx) {
    try {
      const selector = `[data-testid="tweet"]:nth-child(${postIdx + 1})`;
      const postEl = await this.page.$(selector);
      if (!postEl) return false;

      const likeBtn = await postEl.$('[data-testid="like"]');
      if (!likeBtn) return false;

      await likeBtn.click();
      logger.info(`✅ Liked tweet ${postIdx}`);
      return true;
    } catch (e) {
      logger.error(`likePost error (tweet ${postIdx}):`, e);
      return false;
    }
  }

  async retweetPost(postIdx) {
    try {
      const selector = `[data-testid="tweet"]:nth-child(${postIdx + 1})`;
      const postEl = await this.page.$(selector);
      if (!postEl) return false;

      const retweetBtn = await postEl.$('[data-testid="retweet"]');
      if (!retweetBtn) return false;

      await retweetBtn.click();
      await this.page.waitForSelector('[data-testid="retweetConfirm"]', { timeout: 5000 });
      await this.selectors.safeClick('[data-testid="retweetConfirm"]');
      logger.info(`✅ Retweeted tweet ${postIdx}`);
      return true;
    } catch (e) {
      logger.error(`retweetPost error (tweet ${postIdx}):`, e);
      return false;
    }
  }

  /**
   * Quote‑retweet with an optional comment.
   * Uses the adaptive selector system to find the UI elements.
   */
  async quoteRetweetPost(twinIdx, quoteText) {
    try {
      logger.info(`🔄 Quote‑retweeting tweet ${twinIdx}...`);

      /* 1️⃣  Find retweet button */
      const retweetResult = await this.adaptiveSelector.findAndClick(
        this.page,
        'retweetButton',
        { textContent: 'Retweet', index: twinIdx }
      );
      if (!retweetResult.success) {
        logger.warn('❌ Unable to locate the Retweet button');
        return { success: false, error: 'Retweet button not found' };
      }
      await this.page.waitForTimeout(2000);

      /* 2️⃣  Find Quote Tweet button */
      const quoteResult = await this.adaptiveSelector.findAndClick(
        this.page,
        'quoteTweetButton',
        { textContent: 'Quote Tweet' }
      );
      if (!quoteResult.success) {
        logger.warn('❌ Unable to locate the Quote Tweet button');
        return { success: false, error: 'Quote Tweet button not found' };
      }
      await this.page.waitForTimeout(2000);

      /* 3️⃣  Type the quote into the compose box */
      const typeResult = await this.adaptiveSelector.findAndType(
        this.page,
        'composeText',
        quoteText
      );
      if (!typeResult.success) {
        logger.warn('❌ Unable to type quote text');
        return { success: false, error: 'Compose field not found' };
      }
      await this.page.waitForTimeout(1000);

      /* 4️⃣  Post the tweet */
      const postResult = await this.adaptiveSelector.findAndClick(
        this.page,
        'postButton',
        { textContent: 'Post' }
      );
      if (!postResult.success) {
        logger.warn('❌ Unable to click the Post button');
        return { success: false, error: 'Post button not found' };
      }

      logger.info(`✅ Quote‑retweeted tweet ${twinIdx}`);
      return { success: true };
    } catch (e) {
      logger.error(`quoteRetweetPost error (tweet ${twinIdx}):`, e);
      return { success: false, error: e.message };
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Navigation helpers – scrolling, screenshots, etc.               */
  /* ------------------------------------------------------------------*/

  async scrollToLoadMore() {
    if (!this.page || this.page.isClosed()) {
      logger.warn('Cannot scroll – page closed');
      return;
    }
    try {
      await this.page.evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      });
      await this.delay(2000);
      logger.info('✅ Scrolled to bottom to load more content');
    } catch (e) {
      logger.warn('scrollToLoadMore error:', e);
    }
  }

  async takeScreenshot(filename = 'screenshot.png') {
    try {
      const dir = path.join(process.cwd(), 'screenshots');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      const pathOut = path.join(dir, filename);
      await this.page.screenshot({ path: pathOut });
      logger.info(`Screenshot saved to ${pathOut}`);
    } catch (e) {
      logger.error('takeScreenshot error:', e);
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Misc helpers – delay, status, cleanup                         */
  /* ------------------------------------------------------------------*/

  async delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  getStatus() {
    return {
      pageLoaded: !!this.page && !this.page.isClosed(),
      isLoggedIn: this.isLoggedIn,
      sessionDir: this.userDataDir,
    };
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      logger.info('Browser closed');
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
}

export default WebAgent;
