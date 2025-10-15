import puppeteer from 'puppeteer';
import { config } from './src/config.js';

async function debugPostDetection() {
  let browser;
  
  try {
    console.log('Starting post detection debug...');
    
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
    
    console.log('Navigating to X trending...');
    await page.goto('https://x.com/explore/tabs/trending', { waitUntil: 'networkidle2' });
    
    console.log('Waiting for content to load...');
    await page.waitForTimeout(5000);
    
    console.log('Taking screenshot...');
    await page.screenshot({ path: 'debug-trending-page.png' });
    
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
        '[role="article"]'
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
               !text.includes('Sign up');
      });
      
      return {
        uniqueTestIds,
        selectorResults: results,
        textElements: textElements.slice(0, 10).map(el => ({
          tag: el.tagName,
          text: el.innerText.substring(0, 100),
          classes: el.className,
          testId: el.getAttribute('data-testid')
        })),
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
    console.log('\nPotential text elements:');
    analysis.textElements.forEach((el, i) => {
      console.log(`${i + 1}. [${el.tag}] ${el.text}... (testid: ${el.testId})`);
    });
    
  } catch (error) {
    console.error('Debug error:', error);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

debugPostDetection();
