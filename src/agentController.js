/***********************************************************************
 * AgentController – High‑level orchestrator for the X‑bot
 *
 *   •  Starts the browser, logs in, then enters an endless interaction
 *       loop until `stop()` is called.
 *   •  Uses `WebAgent` for page manipulation and `AIService` for
 *       post‑analysis + content generation.
 *   •  Keeps a simple rate‑limiter per‑action and an interaction history
 *       to avoid repeats.
 ***********************************************************************/
import WebAgent from './webAgent.js';
import { config } from './config.js';
import logger from './logger.js';

class AgentController {
  constructor() {
    /* ------------------------------------------------------------------*/
    /*   Core components                                              */
    /* ------------------------------------------------------------------*/
    this.webAgent = new WebAgent();   // Handles Puppeteer
    this.isRunning = false;           // Loop flag

    /* ------------------------------------------------------------------*/
    /*   Interaction bookkeeping                                      */
    /* ------------------------------------------------------------------*/
    this.interactionHistory = new Set(); // `${postId}_${action}`

    /* ------------------------------------------------------------------*/
    /*   Rate limiting – counters reset every hour per action   */
    /* ------------------------------------------------------------------*/
    const now = Date.now();
    this.rateLimiter = {
      comments: { count: 0, resetTime: now },
      comment: { count: 0, resetTime: now },
      likes: { count: 0, resetTime: now },
      like: { count: 0, resetTime: now },
      retweets: { count: 0, resetTime: now },
      retweet: { count: 0, resetTime: now },
      quote_retweet: { count: 0, resetTime: now },
    };
  }

  /* ------------------------------------------------------------------*/
  /*   Public API – start / stop / status / cleanup                        */
  /* ------------------------------------------------------------------*/
  async start(username, password) {
    try {
      logger.info('Starting AgentController...');
      await this.webAgent.init();               // Browser + AI init

      /* ---- Login ------------------------------------------------------ */
      const loggedIn = await this.webAgent.loginToX(username, password);
      if (!loggedIn) {
        throw new Error('Login to X failed – aborting');
      }
      // await this.webAgent.waitForStableLogin();

      this.isRunning = true;
      logger.info('AgentController started – entering main loop');

      /* The loop will keep running until `stop()` is called. */
      await this.mainLoop();

      logger.info('AgentController main loop exited');
    } catch (e) {
      logger.error('AgentController failed to start:', e);
      throw e;
    }
  }

  stop() {
    this.isRunning = false;
    logger.info('AgentController stop requested');
  }

  getStatus() {
    return {
      isRunning: this.isRunning,
      isLoggedIn: this.webAgent.isLoggedIn,
      interactions: this.interactionHistory.size,
      rateLimits: this.rateLimiter,
      sessionDir: this.webAgent.userDataDir,
    };
  }

  /**
   * Remove old interaction history when it grows too large
   */
  cleanupHistory() {
    if (this.interactionHistory.size > 1000) {
      const keep = 500;
      const entries = Array.from(this.interactionHistory).slice(-keep);
      this.interactionHistory = new Set(entries);
      logger.info(
        `Cleaned interaction history – kept ${keep} recent entries`
      );
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Core loop – runs until stop() is called                         */
  /* ------------------------------------------------------------------*/
  async mainLoop() {
    while (this.isRunning) {
      try {
        logger.info('--- Interaction cycle start ---');

        /* ---- 1️⃣  Navigate to the home feed ------------------------ */
        await this.webAgent.navigateToHome();
        await this.delay(10000);

        /* ---- 2️⃣  Analyse current page ------------------------------ */
        const pageContent = await this.webAgent.analyzePage();
        if (!pageContent || pageContent.posts.length === 0) {
          logger.warn('No posts found – will retry after delay');
          await this.delay(10000);
          continue;
        }

        /* ---- 3️⃣  Ask AI which posts to act on --------------------- */
        const interactions = await this.webAgent.decideInteractions(
          pageContent.posts
        );
        logger.info(
          `📝 Detected ${interactions.length} interactions to perform`
        );

        /* ---- 4️⃣  Execute interactions -------------------------------- */
        for (let i = 0; i < interactions.length && this.isRunning; i++) {
          const { id, action, reason } = interactions[i];
          const post = pageContent.posts[id];
          if (!post) {
            logger.warn(`Post ${id} not in current page snapshot – skipping`);
            continue;
          }

          let content = null;
          if (action === 'comment') {
            content = await this.webAgent.generateComment(post);
          } else if (action === 'quote_retweet') {
            content = await this.webAgent.generateQuoteRetweet(post);
          }

          await this.webAgent.interactWithPost(id, action, content);

          /* 10s pause between actions (configurable if desired) */
          if (i < interactions.length - 1 && this.isRunning) {
            await this.delay(10000);
          }
        }

        /* ---- 5️⃣  Scroll & wait for next cycle --------------------- */
        await this.webAgent.scrollToLoadMore();
        await this.delay(
          config.agent.checkIntervalMinutes * 60 * 1000
        );
      } catch (e) {
        logger.error('Error in main loop:', e);
        await this.delay(10000);
      }
    }
  }

  /* ------------------------------------------------------------------*/
  /*   Helper – simple millisecond delay                             */
  /* ------------------------------------------------------------------*/
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export default AgentController;
