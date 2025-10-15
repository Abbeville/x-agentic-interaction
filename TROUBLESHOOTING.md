# Troubleshooting Guide

## Common Errors and Solutions

### 1. Invalid Selector Errors

**Error**: `Failed to execute 'querySelectorAll' on 'Document': 'div[role="button"]:has-text("Next")' is not a valid selector.`

**Cause**: Using invalid CSS selectors like `:has-text()` which don't exist in CSS.

**Solution**: Use the `SelectorUtils` class which provides robust element finding methods:

```javascript
// ❌ Wrong - Invalid selector
await this.page.click('div[role="button"]:has-text("Next")');

// ✅ Correct - Using SelectorUtils
await this.selectors.clickButtonByText('Next');
```

### 2. Element Not Found Errors

**Error**: `Next button not found` or `Log in button not found`

**Cause**: X/Twitter changes their UI frequently, breaking selectors.

**Solution**: Use multiple fallback methods:

```javascript
// Try multiple selectors
const selectors = [
  '[data-testid="next"]',
  'button[type="submit"]',
  'div[role="button"]'
];

const element = await this.selectors.findElementBySelectors(selectors);
```

### 3. Login Failures

**Error**: `Failed to login to X`

**Causes**:
- Wrong credentials
- 2FA enabled
- CAPTCHA required
- Rate limiting

**Solutions**:
1. **Check credentials** in `.env` file
2. **Disable 2FA** temporarily for testing
3. **Handle CAPTCHA** manually when prompted
4. **Add delays** between login attempts

### 4. Telegram Bot Errors

**Error**: `ETELEGRAM: 404 Not Found`

**Cause**: Invalid Telegram bot token or chat ID.

**Solution**:
1. Create bot via [@BotFather](https://t.me/botfather)
2. Get your chat ID from [@userinfobot](https://t.me/userinfobot)
3. Update `.env` file with correct values

### 5. Rate Limiting

**Error**: `Rate limit exceeded`

**Cause**: Too many requests to X.

**Solution**:
- Increase delays between actions
- Reduce `MAX_INTERACTIONS_PER_HOUR`
- Add random delays

### 6. Browser Launch Errors

**Error**: `Failed to launch browser`

**Causes**:
- Missing Chrome/Chromium
- Insufficient permissions
- Antivirus blocking

**Solutions**:
1. **Install Chrome** or let Puppeteer download Chromium
2. **Run as administrator** if needed
3. **Add antivirus exception**
4. **Use headless mode**: `HEADLESS=true`

## Debugging Tips

### 1. Enable Visual Mode
```bash
# Set in .env
HEADLESS=false
```

This opens a browser window so you can see what's happening.

### 2. Take Screenshots
```javascript
await this.webAgent.takeScreenshot('debug.png');
```

### 3. Check Logs
```bash
# View logs
tail -f logs/combined.log
```

### 4. Test Selectors Manually
```javascript
// Test if selector works
const exists = await this.selectors.elementExists('[data-testid="reply"]');
console.log('Reply button exists:', exists);
```

## Best Practices

### 1. Use Robust Selectors
```javascript
// ❌ Fragile
await this.page.click('div[class="css-1dbjc4n"]');

// ✅ Robust
await this.selectors.clickButtonByText('Reply');
```

### 2. Add Error Handling
```javascript
try {
  await this.selectors.clickButtonByText('Next');
} catch (error) {
  logger.error('Failed to click Next button:', error);
  // Fallback action
}
```

### 3. Use Wait Strategies
```javascript
// Wait for element to be ready
await this.selectors.waitForClickable('[data-testid="reply"]');
```

### 4. Implement Retries
```javascript
async function retryAction(action, maxRetries = 3) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await action();
    } catch (error) {
      if (i === maxRetries - 1) throw error;
      await this.delay(1000);
    }
  }
}
```

## Environment Setup

### Required Environment Variables
```env
# Essential
OPENAI_API_KEY=your_key
X_USERNAME=your_username
X_PASSWORD=your_password

# Optional but recommended
TELEGRAM_TOKEN=your_bot_token
TELEGRAM_CHAT_ID=your_chat_id
HEADLESS=false
```

### Testing Configuration
```bash
# Test the setup
npm test
```

## Getting Help

1. **Check logs** in `logs/` directory
2. **Take screenshots** for visual debugging
3. **Test with headless=false** to see browser
4. **Verify credentials** and API keys
5. **Check X/Twitter status** for outages

## Common X/Twitter Selectors

### Login Page
- Username: `input[name="text"]`
- Password: `input[name="password"]`
- Next Button: Look for text "Next"
- Login Button: Look for text "Log in"

### Tweet Interactions
- Reply: `[data-testid="reply"]`
- Like: `[data-testid="like"]`
- Retweet: `[data-testid="retweet"]`
- Tweet Text: `[data-testid="tweetText"]`

### Navigation
- Home: `[data-testid="AppTabBar_Home_Link"]`
- Explore: `[data-testid="AppTabBar_Explore_Link"]`
- Notifications: `[data-testid="AppTabBar_Notifications_Link"]`

Remember: X/Twitter changes their selectors frequently, so always use robust fallback methods!
