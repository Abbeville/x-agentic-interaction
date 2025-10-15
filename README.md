# Twitter Agentic AI

An advanced AI-powered web agent that can browse X (Twitter) like a human, automatically login, solve captchas, handle verification, and intelligently interact with posts. The agent uses web automation to drive engagement and build followers on your X account.

## Features

### **🤖 Advanced Web Agent**
- **Human-like Browsing**: Uses Puppeteer to browse X like a real user
- **Automatic Login**: Handles login with your X credentials
- **CAPTCHA Solving**: Can solve CAPTCHAs and handle verification
- **Smart Interactions**: AI decides which posts to engage with

### **🧠 AI-Powered Intelligence**
- **Post Analysis**: Uses OpenAI to analyze posts and determine engagement value
- **Smart Commenting**: Generates contextually appropriate comments
- **Engagement Optimization**: Focuses on posts that will drive followers
- **Natural Behavior**: Mimics human interaction patterns

### **📱 Human Intervention Support**
- **Telegram Notifications**: Get notified when verification is needed
- **Remote Control**: Control the agent via Telegram commands
- **Screenshot Debugging**: Take screenshots for troubleshooting
- **Real-time Monitoring**: Monitor agent activity remotely

### **🛡️ Safety & Compliance**
- **Rate Limiting**: Respects X's rate limits to avoid suspension
- **Natural Delays**: Random delays between actions
- **Error Handling**: Graceful error recovery and reporting
- **Human Oversight**: Always allows human intervention

## Setup

### 1. Prerequisites

- Node.js (v16 or higher)
- X (Twitter) account credentials
- OpenAI API account
- Telegram account (optional, for notifications)

### 2. Installation

```bash
# Navigate to agentic-ai directory
cd agentic-ai

# Install dependencies
npm install

# Create environment file
cp env.example .env
```

### 3. Configuration

Edit the `.env` file with your credentials:

#### AI Provider Setup

The agent supports both OpenAI and Google Gemini. You need at least one configured:

**Option 1: OpenAI (Recommended)**
1. Get your API key from [OpenAI Platform](https://platform.openai.com/api-keys)
2. Add it to `.env` as `OPENAI_API_KEY=your_key_here`

**Option 2: Google Gemini (Free Alternative)**
1. Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Create a new API key
3. Add it to `.env` as `GOOGLE_API_KEY=your_key_here`

**Note**: The agent will automatically fallback to Google Gemini if OpenAI credits are insufficient.

```env
# AI Provider Configuration (at least one required)
OPENAI_API_KEY=your_openai_api_key
GOOGLE_API_KEY=your_google_api_key

# X Account Credentials
X_USERNAME=your_x_username
X_PASSWORD=your_x_password

# Agent Configuration
CHECK_INTERVAL_MINUTES=5
MAX_INTERACTIONS_PER_HOUR=30
INTERACTION_DELAY=2000
HEADLESS=false

# Safety Settings
ENABLE_AUTO_COMMENTING=true
MIN_POST_ENGAGEMENT=10
DISCLOSE_AI=true

# Telegram Notifications (Optional)
TELEGRAM_TOKEN=your_telegram_bot_token
TELEGRAM_CHAT_ID=your_telegram_chat_id
ENABLE_ALERTS=true
```

### 4. OpenAI API Setup

1. Go to [OpenAI Platform](https://platform.openai.com/)
2. Create an API key
3. Add the key to your environment variables

### 5. Telegram Setup (Optional)

1. Create a Telegram bot via [@BotFather](https://t.me/botfather)
2. Get your bot token
3. Get your chat ID by messaging [@userinfobot](https://t.me/userinfobot)
4. Add both to your environment variables

### 6. Running the Agent

```bash
# Start the web agent
npm start

# Run in development mode
npm run dev
```

## How It Works

1. **Launches Browser** - Opens a real browser window (or headless)
2. **Logs into X** - Uses your credentials to login automatically
3. **Handles Verification** - Notifies you via Telegram when verification is needed
4. **Analyzes Posts** - AI scans posts and identifies engagement opportunities
5. **Interacts Intelligently** - Comments, likes, retweets based on AI decisions
6. **Drives Engagement** - Focuses on posts that will help grow your following

## Telegram Commands

- `/status` - Get bot status
- `/screenshot` - Request screenshot
- `/stop` - Stop the bot
- `/help` - Show help information

## Configuration Options

### Agent Behavior
- `CHECK_INTERVAL_MINUTES`: How often to check for new posts (default: 5)
- `MAX_INTERACTIONS_PER_HOUR`: Maximum interactions per hour (default: 30)
- `INTERACTION_DELAY`: Delay between interactions in ms (default: 2000)
- `HEADLESS`: Run browser in headless mode (default: false)

### Safety Features
- `ENABLE_AUTO_COMMENTING`: Enable/disable automatic commenting
- `MIN_POST_ENGAGEMENT`: Minimum engagement required to comment (default: 10)
- `DISCLOSE_AI`: Whether to mention being an AI in comments

### Rate Limiting
- `MAX_COMMENTS_PER_HOUR`: Maximum comments per hour (default: 10)
- `MAX_LIKES_PER_HOUR`: Maximum likes per hour (default: 50)
- `MAX_RETWEETS_PER_HOUR`: Maximum retweets per hour (default: 20)

## Safety Features

- **Rate Limiting**: Respects X's API limits and prevents spam
- **Natural Delays**: Random delays between actions to appear human
- **Error Recovery**: Graceful handling of errors and network issues
- **Human Oversight**: Always allows human intervention via Telegram
- **Screenshot Debugging**: Automatic screenshots on errors for troubleshooting

## Legal and Ethical Considerations

### **X/Twitter Compliance:**
- **Terms of Service**: Ensure compliance with Twitter's Terms of Service
- **Rate Limits**: Respect API rate limits to avoid suspension
- **Transparency**: **REQUIRED** - The agent must clearly disclose it's automated
- **Account Bio**: Should indicate "AI Assistant" or "Automated Account"
- **Content**: The agent is designed to be helpful and non-controversial
- **Monitoring**: Regularly monitor the agent's behavior and adjust as needed

### **Required Disclosures:**
- Set `DISCLOSE_AI=true` in your environment variables
- Use a clear bio indicating the account is automated
- Consider adding "🤖 AI Assistant" to your bot's username
- Be transparent about automated responses when appropriate

## Troubleshooting

### Common Issues

1. **Login Failures**: Check your X credentials and enable 2FA if needed
2. **Verification Required**: The agent will notify you via Telegram
3. **Rate Limits**: Reduce `MAX_INTERACTIONS_PER_HOUR` if hitting limits
4. **Browser Issues**: Try setting `HEADLESS=false` for debugging

### Debug Mode

Set `HEADLESS=false` to see the browser window and debug issues visually.

## Support

For issues or questions:
1. Check the logs in `logs/` directory
2. Take screenshots for debugging
3. Use Telegram commands to monitor status
4. Review the configuration settings

## License

MIT License - see LICENSE file for details.
