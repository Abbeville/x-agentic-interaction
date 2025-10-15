/**
 * Utility functions for finding elements with robust selectors
 */

class SelectorUtils {
  constructor(page) {
    this.page = page;
  }

  /**
   * Find button by text content
   */
  async findButtonByText(text, role = 'button') {
    try {
      const button = await this.page.evaluateHandle((searchText, buttonRole) => {
        const buttons = Array.from(document.querySelectorAll(`div[role="${buttonRole}"]`));
        return buttons.find(btn => 
          btn.textContent.toLowerCase().includes(searchText.toLowerCase())
        );
      }, text, role);
      
      return button;
    } catch (error) {
      return null;
    }
  }

  /**
   * Click button by text content
   */
  async clickButtonByText(text, role = 'button') {
    try {
      const button = await this.findButtonByText(text, role);
      if (button) {
        await button.click();
        return true;
      }
      return false;
    } catch (error) {
      return false;
    }
  }

  /**
   * Find element by multiple possible selectors
   */
  async findElementBySelectors(selectors) {
    for (const selector of selectors) {
      try {
        const element = await this.page.$(selector);
        if (element) {
          return element;
        }
      } catch (error) {
        // Continue to next selector
      }
    }
    return null;
  }

  /**
   * Wait for element with multiple possible selectors
   */
  async waitForElementBySelectors(selectors, options = {}) {
    for (const selector of selectors) {
      try {
        await this.page.waitForSelector(selector, options);
        return await this.page.$(selector);
      } catch (error) {
        // Continue to next selector
      }
    }
    throw new Error(`None of the selectors found: ${selectors.join(', ')}`);
  }

  /**
   * Find input field by placeholder or label
   */
  async findInputByPlaceholder(placeholder) {
    try {
      const input = await this.page.evaluateHandle((searchPlaceholder) => {
        const inputs = Array.from(document.querySelectorAll('input'));
        return inputs.find(input => 
          input.placeholder && input.placeholder.toLowerCase().includes(searchPlaceholder.toLowerCase())
        );
      }, placeholder);
      
      return input;
    } catch (error) {
      return null;
    }
  }

  /**
   * Find element by data-testid
   */
  async findByTestId(testId) {
    try {
      return await this.page.$(`[data-testid="${testId}"]`);
    } catch (error) {
      return null;
    }
  }

  /**
   * Find element by aria-label
   */
  async findByAriaLabel(label) {
    try {
      return await this.page.$(`[aria-label="${label}"]`);
    } catch (error) {
      return null;
    }
  }

  /**
   * Safe click with multiple fallback methods
   */
  async safeClick(selector, text = null) {
    try {
      // Method 1: Direct selector
      const element = await this.page.$(selector);
      if (element) {
        await element.click();
        return true;
      }
    } catch (error) {
      // Continue to next method
    }

    // Method 2: Find by text content
    if (text) {
      const clicked = await this.clickButtonByText(text);
      if (clicked) return true;
    }

    // Method 3: JavaScript click
    try {
      await this.page.evaluate((sel) => {
        const element = document.querySelector(sel);
        if (element) {
          element.click();
          return true;
        }
        return false;
      }, selector);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Safe type with multiple fallback methods
   */
  async safeType(selector, text) {
    try {
      // Method 1: Direct selector
      await this.page.type(selector, text);
      return true;
    } catch (error) {
      // Method 2: JavaScript type
      try {
        await this.page.evaluate((sel, txt) => {
          const element = document.querySelector(sel);
          if (element) {
            element.value = txt;
            element.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
          }
          return false;
        }, selector, text);
        return true;
      } catch (err) {
        return false;
      }
    }
  }

  /**
   * Wait for element to be visible and clickable
   */
  async waitForClickable(selector, timeout = 10000) {
    try {
      await this.page.waitForSelector(selector, { 
        visible: true, 
        timeout 
      });
      
      // Additional check for clickability
      await this.page.waitForFunction((sel) => {
        const element = document.querySelector(sel);
        return element && !element.disabled && element.offsetParent !== null;
      }, { timeout }, selector);
      
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get element text safely
   */
  async getElementText(selector) {
    try {
      return await this.page.evaluate((sel) => {
        const element = document.querySelector(sel);
        return element ? element.textContent.trim() : '';
      }, selector);
    } catch (error) {
      return '';
    }
  }

  /**
   * Check if element exists
   */
  async elementExists(selector) {
    try {
      const element = await this.page.$(selector);
      return element !== null;
    } catch (error) {
      return false;
    }
  }
}

export default SelectorUtils;
