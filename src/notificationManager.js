import TelegramBot from 'node-telegram-bot-api';
import { config } from './config.js';
import logger from './logger.js';

class NotificationManager {
  constructor() {
    this.telegramBot = null;
    this.isEnabled = false;
    this.pendingActions = new Map();
  }

  /**
   * Initialize notification system
   */
  async initialize(telegramToken, chatId) {
    try {
      if (!telegramToken || !chatId) {
        logger.warn('Telegram credentials not provided, notifications disabled');
        return false;
      }

      this.telegramBot = new TelegramBot(telegramToken, { polling: true });
      this.chatId = chatId;
      this.isEnabled = true;

      // Set up message handlers
      this.setupMessageHandlers();

      logger.info('Notification system initialized');
      return true;
    } catch (error) {
      logger.error('Failed to initialize notification system:', error);
      return false;
    }
  }

  /**
   * Set up Telegram message handlers
   */
  setupMessageHandlers() {
    this.telegramBot.on('message', async (msg) => {
      const chatId = msg.chat.id;
      const text = msg.text;

      if (chatId.toString() !== this.chatId) {
        return;
      }

      // Handle verification codes
      if (text.match(/^\d{6}$/)) {
        await this.handleVerificationCode(text);
      }
      
      // Handle commands
      if (text.startsWith('/')) {
        await this.handleCommand(text, chatId);
      }
    });
  }

  /**
   * Handle verification code input
   */
  async handleVerificationCode(code) {
    try {
      // Find pending verification action
      const pendingAction = Array.from(this.pendingActions.values())
        .find(action => action.type === 'verification' && action.status === 'pending');

      if (pendingAction) {
        pendingAction.code = code;
        pendingAction.status = 'completed';
        pendingAction.resolve(code);
        
        await this.telegramBot.sendMessage(this.chatId, `✅ Verification code received: ${code}`);
        logger.info(`Verification code received: ${code}`);
      } else {
        await this.telegramBot.sendMessage(this.chatId, '❌ No pending verification found');
      }
    } catch (error) {
      logger.error('Error handling verification code:', error);
    }
  }

  /**
   * Handle commands
   */
  async handleCommand(command, chatId) {
    try {
      switch (command) {
        case '/status':
          await this.sendStatus(chatId);
          break;
        case '/screenshot':
          await this.requestScreenshot(chatId);
          break;
        case '/stop':
          await this.requestStop(chatId);
          break;
        case '/help':
          await this.sendHelp(chatId);
          break;
        default:
          await this.telegramBot.sendMessage(chatId, 'Unknown command. Use /help for available commands.');
      }
    } catch (error) {
      logger.error('Error handling command:', error);
    }
  }

  /**
   * Send status information
   */
  async sendStatus(chatId) {
    try {
      const status = {
        timestamp: new Date().toISOString(),
        pendingActions: this.pendingActions.size,
        isEnabled: this.isEnabled
      };

      await this.telegramBot.sendMessage(chatId, `📊 Bot Status:\n${JSON.stringify(status, null, 2)}`);
    } catch (error) {
      logger.error('Error sending status:', error);
    }
  }

  /**
   * Request screenshot
   */
  async requestScreenshot(chatId) {
    try {
      await this.telegramBot.sendMessage(chatId, '📸 Requesting screenshot...');
      // This would trigger a screenshot in the main bot
    } catch (error) {
      logger.error('Error requesting screenshot:', error);
    }
  }

  /**
   * Request bot stop
   */
  async requestStop(chatId) {
    try {
      await this.telegramBot.sendMessage(chatId, '🛑 Requesting bot stop...');
      // This would trigger a stop in the main bot
    } catch (error) {
      logger.error('Error requesting stop:', error);
    }
  }

  /**
   * Send help information
   */
  async sendHelp(chatId) {
    try {
      const helpText = `
🤖 Bot Commands:

/status - Get bot status
/screenshot - Request screenshot
/stop - Stop the bot
/help - Show this help

📱 Verification:
Send a 6-digit code to handle verification challenges.

⚠️ Emergency:
Send "STOP" to immediately stop the bot.
`;

      await this.telegramBot.sendMessage(chatId, helpText);
    } catch (error) {
      logger.error('Error sending help:', error);
    }
  }

  /**
   * Send verification request
   */
  async requestVerification(type) {
    if (!this.isEnabled) {
      logger.warn('Notifications not enabled, cannot request verification');
      return null;
    }

    try {
      const actionId = `verification_${Date.now()}`;
      const message = `🔐 Verification Required!\n\nType: ${type}\n\nPlease provide the verification code:`;

      await this.telegramBot.sendMessage(this.chatId, message);

      // Create pending action
      const pendingAction = {
        id: actionId,
        type: 'verification',
        status: 'pending',
        timestamp: Date.now()
      };

      // Return promise that resolves when code is received
      return new Promise((resolve) => {
        pendingAction.resolve = resolve;
        this.pendingActions.set(actionId, pendingAction);
      });

    } catch (error) {
      logger.error('Error requesting verification:', error);
      return null;
    }
  }

  /**
   * Send alert notification
   */
  async sendAlert(message, level = 'info') {
    if (!this.isEnabled) {
      logger.warn('Notifications not enabled, cannot send alert');
      return;
    }

    try {
      const emoji = {
        info: 'ℹ️',
        warning: '⚠️',
        error: '❌',
        success: '✅'
      };

      const alertMessage = `${emoji[level]} ${message}`;
      await this.telegramBot.sendMessage(this.chatId, alertMessage);
      
      logger.info(`Alert sent: ${message}`);
    } catch (error) {
      logger.error('Error sending alert:', error);
    }
  }

  /**
   * Send interaction summary
   */
  async sendInteractionSummary(summary) {
    if (!this.isEnabled) {
      return;
    }

    try {
      const message = `
📈 Interaction Summary:

🔄 Interactions: ${summary.interactions}
💬 Comments: ${summary.comments}
❤️ Likes: ${summary.likes}
🔄 Retweets: ${summary.retweets}

⏱️ Duration: ${summary.duration}
📊 Success Rate: ${summary.successRate}%
`;

      await this.telegramBot.sendMessage(this.chatId, message);
    } catch (error) {
      logger.error('Error sending interaction summary:', error);
    }
  }

  /**
   * Send error notification
   */
  async sendError(error) {
    if (!this.isEnabled) {
      return;
    }

    try {
      const message = `
❌ Bot Error:

${error.message}

Stack: ${error.stack}
`;

      await this.telegramBot.sendMessage(this.chatId, message);
    } catch (err) {
      logger.error('Error sending error notification:', err);
    }
  }

  /**
   * Clean up pending actions
   */
  cleanupPendingActions() {
    const now = Date.now();
    const timeout = 300000; // 5 minutes

    for (const [id, action] of this.pendingActions.entries()) {
      if (now - action.timestamp > timeout) {
        this.pendingActions.delete(id);
        logger.info(`Cleaned up expired action: ${id}`);
      }
    }
  }

  /**
   * Stop notification system
   */
  async stop() {
    if (this.telegramBot) {
      await this.telegramBot.stopPolling();
      logger.info('Notification system stopped');
    }
  }
}

export default NotificationManager;
