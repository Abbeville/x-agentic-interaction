import { config, validateConfig } from './config.js';
import logger from './logger.js';

/**
 * Test script to verify agentic AI functionality
 */
async function testAgenticAI() {
  try {
    console.log('Testing Agentic AI System...');
    
    // Validate configuration
    console.log('1. Validating configuration...');
    validateConfig();
    console.log('✓ Configuration valid');
    
    // Test OpenAI API
    console.log('2. Testing OpenAI API...');
    const { OpenAI } = await import('openai');
    const openai = new OpenAI({
      apiKey: config.openai.apiKey,
    });
    
    const testResponse = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: [{ role: 'user', content: 'Hello, this is a test.' }],
      max_tokens: 10
    });
    console.log('✓ OpenAI API working');
    
    // Test Puppeteer
    console.log('3. Testing Puppeteer...');
    const puppeteer = await import('puppeteer');
    const browser = await puppeteer.default.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto('https://example.com');
    const title = await page.title();
    await browser.close();
    console.log(`✓ Puppeteer working. Test page title: ${title}`);
    
    // Test Telegram (if configured)
    if (config.notifications.telegramToken) {
      console.log('4. Testing Telegram integration...');
      const TelegramBot = await import('node-telegram-bot-api');
      const bot = new TelegramBot.default(config.notifications.telegramToken, { polling: false });
      console.log('✓ Telegram bot initialized');
    } else {
      console.log('4. Skipping Telegram test (not configured)');
    }
    
    console.log('\n🎉 All tests passed! The Agentic AI system is ready to run.');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Please check your configuration and API credentials.');
    process.exit(1);
  }
}

// Run tests
testAgenticAI();
