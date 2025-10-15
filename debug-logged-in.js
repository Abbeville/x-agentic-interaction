import puppeteer from 'puppeteer';

async function debugLoggedInPage() {
  let browser;
  
  try {
    console.log('Starting logged-in page debug...');
    
    browser = await puppeteer.launch({
      headless: false,
      defaultViewport: null,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu'
      ]
    });

    const page = await browser.newPage();
    
    // Set user agent
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    console.log('Please log in manually in the browser window that opens...');
    console.log('Press Enter after you have logged in and are on the X home page...');
    
    // Wait for user to log in manually
    await new Promise(resolve => {
      process.stdin.once('data', () => resolve());
    });
    
    console.log('Navigating to trending...');
    await page.goto('https://x.com/explore/tabs/trending', { waitUntil: 'networkidle2' });
    await page.waitForTimeout(5000);
    
    console.log('Taking screenshot...');
    await page.screenshot({ path: 'debug-logged-in-trending.png' });
    
    console.log('Analyzing page structure...');
    const analysis = await page.evaluate(() => {
      // Get all elements with data-testid
      const allTestIds = Array.from(document.querySelectorAll('[data-testid]')).map(el => el.getAttribute('data-testid'));
      const uniqueTestIds = [...new Set(allTestIds)];
      
      // Try different selectors
      const selectors = [
        '[data-testid="tweet"]',
        '[data-testid="tweetText"]',
        'article[role="article"]',
        '[data-testid="cellInnerDiv"]',
        'div[data-testid="tweetText"]',
        '[data-testid="User-Name"]',
        'article',
        '[role="article"]',
        '[data-testid="primaryColumn"]',
        '[data-testid="tweetText"] span',
        'div[lang]',
        'span[lang]'
      ];
      
      const results = {};
      selectors.forEach(selector => {
        const elements = document.querySelectorAll(selector);
        results[selector] = elements.length;
      });
      
      // Look for any text content that might be tweets
      const textElements = Array.from(document.querySelectorAll('*')).filter(el => {
        const text = el.innerText;
        return text && text.length > 10 && text.length < 500 && 
               !text.includes('Trending') && 
               !text.includes('Show more') &&
               !text.includes('Follow') &&
               !text.includes('Sign up') &&
               !text.includes('Something went wrong') &&
               !text.includes('Retry');
      });
      
      // Look specifically for tweet-like structures
      const potentialTweets = Array.from(document.querySelectorAll('article, [role="article"], [data-testid="cellInnerDiv"]')).map(el => {
        const text = el.innerText;
        const hasText = text && text.length > 10 && text.length < 1000;
        const hasAuthor = el.querySelector('a[role="link"] span, [data-testid="User-Name"]');
        const hasActions = el.querySelector('[data-testid="reply"], [data-testid="like"], [aria-label*="Reply"]');
        
        return {
          tag: el.tagName,
          text: hasText ? text.substring(0, 200) : 'No text',
          hasAuthor: !!hasAuthor,
          hasActions: !!hasActions,
          classes: el.className,
          testId: el.getAttribute('data-testid'),
          role: el.getAttribute('role')
        };
      }).filter(tweet => tweet.hasText);
      
      return {
        uniqueTestIds,
        selectorResults: results,
        textElements: textElements.slice(0, 10).map(el => ({
          tag: el.tagName,
          text: el.innerText.substring(0, 100),
          classes: el.className,
          testId: el.getAttribute('data-testid')
        })),
        potentialTweets,
        url: window.location.href,
        title: document.title
      };
    });
    
    console.log('Analysis Results:');
    console.log('================');
    console.log('URL:', analysis.url);
    console.log('Title:', analysis.title);
    console.log('\nAvailable data-testids:', analysis.uniqueTestIds);
    console.log('\nSelector results:', analysis.selectorResults);
    console.log('\nPotential tweets found:', analysis.potentialTweets.length);
    analysis.potentialTweets.forEach((tweet, i) => {
      console.log(`${i + 1}. [${tweet.tag}] ${tweet.text}... (author: ${tweet.hasAuthor}, actions: ${tweet.hasActions})`);
    });
    
  } catch (error) {
    console.error('Debug error:', error);
  } finally {
    if (browser) {
      console.log('Press Enter to close browser...');
      await new Promise(resolve => {
        process.stdin.once('data', () => resolve());
      });
      await browser.close();
    }
  }
}

debugLoggedInPage();
