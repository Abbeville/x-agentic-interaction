import puppeteer from 'puppeteer';

async function quickTest() {
  let browser;
  
  try {
    console.log('🚀 Starting quick test...');
    
    browser = await puppeteer.launch({
      headless: false,
      defaultViewport: null
    });

    const page = await browser.newPage();
    
    console.log('📱 Please log in to X manually in the browser window...');
    console.log('🌐 Navigate to https://x.com/home');
    console.log('⏳ Wait for posts to load, then press Enter...');
    
    await new Promise(resolve => {
      process.stdin.once('data', () => resolve());
    });
    
    console.log('🔍 Analyzing page...');
    
    const result = await page.evaluate(() => {
      // Get all articles
      const articles = document.querySelectorAll('article');
      console.log(`Found ${articles.length} articles`);
      
      // Get all elements with data-testid
      const testIds = Array.from(document.querySelectorAll('[data-testid]')).map(el => el.getAttribute('data-testid'));
      const uniqueTestIds = [...new Set(testIds)];
      
      // Look for text content
      const textElements = Array.from(document.querySelectorAll('*')).filter(el => {
        const text = el.innerText;
        return text && text.length > 20 && text.length < 200 && 
               !text.includes('Home') && 
               !text.includes('Explore') &&
               !text.includes('Notifications');
      });
      
      return {
        articles: articles.length,
        testIds: uniqueTestIds,
        textElements: textElements.slice(0, 5).map(el => ({
          tag: el.tagName,
          text: el.innerText.substring(0, 100),
          testId: el.getAttribute('data-testid')
        }))
      };
    });
    
    console.log('📊 Results:');
    console.log(`- Articles found: ${result.articles}`);
    console.log(`- Available test IDs: ${result.testIds.join(', ')}`);
    console.log('- Sample text elements:');
    result.textElements.forEach((el, i) => {
      console.log(`  ${i + 1}. [${el.tag}] ${el.text}... (testid: ${el.testId})`);
    });
    
  } catch (error) {
    console.error('❌ Error:', error);
  } finally {
    if (browser) {
      console.log('🔄 Press Enter to close browser...');
      await new Promise(resolve => {
        process.stdin.once('data', () => resolve());
      });
      await browser.close();
    }
  }
}

quickTest();
