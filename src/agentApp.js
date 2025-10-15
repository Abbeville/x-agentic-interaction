import AgentController from './agentController.js';
import NotificationManager from './notificationManager.js';
import { config, validateConfig } from './config.js';
import logger from './logger.js';

class AgentApp {
  constructor() {
    this.agentController = new AgentController();
    this.notificationManager = new NotificationManager();
    this.isRunning = false;
  }

  /**
   * Initialize the application
   */
  async initialize() {
    try {
      logger.info('Initializing Agent App...');
      
      // Validate configuration
      validateConfig();
      
      // Initialize notification system (only if credentials are provided)
      if (process.env.TELEGRAM_TOKEN && process.env.TELEGRAM_CHAT_ID && 
          process.env.TELEGRAM_TOKEN !== 'your_telegram_bot_token') {
        const notificationsEnabled = await this.notificationManager.initialize(
          process.env.TELEGRAM_TOKEN,
          process.env.TELEGRAM_CHAT_ID
        );
        
        if (notificationsEnabled) {
          logger.info('Notification system enabled');
        } else {
          logger.warn('Notification system disabled');
        }
      } else {
        logger.info('Notification system skipped - no valid Telegram credentials');
      }
      
      logger.info('Agent App initialized successfully');
      return true;
    } catch (error) {
      logger.error('Failed to initialize Agent App:', error);
      return false;
    }
  }

  /**
   * Start the application
   */
  async start() {
    if (this.isRunning) {
      logger.warn('App is already running');
      return;
    }

    const initialized = await this.initialize();
    if (!initialized) {
      throw new Error('Failed to initialize application');
    }

    this.isRunning = true;
    logger.info('Starting Agent App...');

    // Get credentials from environment or prompt user
    const username = process.env.X_USERNAME || await this.promptUsername();
    const password = process.env.X_PASSWORD || await this.promptPassword();

    if (!username || !password) {
      throw new Error('X credentials are required');
    }

    try {
      // Start the agent controller
      await this.agentController.start(username, password);
      
      // Send startup notification
      await this.notificationManager.sendAlert('🚀 Agent started successfully!', 'success');
      
    } catch (error) {
      logger.error('Failed to start agent:', error);
      await this.notificationManager.sendError(error);
      throw error;
    }
  }

  /**
   * Stop the application
   */
  async stop() {
    if (!this.isRunning) {
      return;
    }

    this.isRunning = false;
    
    try {
      await this.agentController.stop();
      await this.notificationManager.sendAlert('🛑 Agent stopped', 'info');
      await this.notificationManager.stop();
      
      logger.info('Agent App stopped');
    } catch (error) {
      logger.error('Error stopping app:', error);
    }
  }

  /**
   * Prompt for username
   */
  async promptUsername() {
    // In a real implementation, you might want to use a proper input method
    // For now, we'll just return null and require environment variables
    logger.warn('X_USERNAME environment variable not set');
    return null;
  }

  /**
   * Prompt for password
   */
  async promptPassword() {
    // In a real implementation, you might want to use a proper input method
    // For now, we'll just return null and require environment variables
    logger.warn('X_PASSWORD environment variable not set');
    return null;
  }

  /**
   * Get application status
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      agentStatus: this.agentController.getStatus(),
      notificationsEnabled: this.notificationManager.isEnabled
    };
  }

  /**
   * Handle graceful shutdown
   */
  async shutdown() {
    logger.info('Shutting down Agent App...');
    await this.stop();
    logger.info('Agent App shutdown complete');
  }
}

// Create and start the app
const app = new AgentApp();

// Handle graceful shutdown
process.on('SIGINT', async () => {
  await app.shutdown();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await app.shutdown();
  process.exit(0);
});

// Start the app
app.start().catch(error => {
  logger.error('Failed to start Agent App:', error);
  process.exit(1);
});

export default AgentApp;
