/**
 * Listen (text to speech) for web pages: the script the in-app browsers inject to read a page's
 * main text, title and image. It posts {title, content, imageUrl} or {error} back through
 * window.ReactNativeWebView. Used by app/web-view.tsx and the link card (components/linkViewer).
 */
export const EXTRACT_TEXT_SCRIPT = `
(function() {
  function extractMainContent() {
    try {
      // Work on a copy so the page itself is left as it is.
      const root = document.body.cloneNode(true);
      // Remove scripts, styles, etc.
      const elementsToRemove = root.querySelectorAll('script, style, nav, header, footer, aside, [role="complementary"], [role="banner"], [role="navigation"], .nav, .navigation, .menu, .sidebar, .comments, .ad, .ads, .advertisement');
      elementsToRemove.forEach(el => {
        try { el.remove(); } catch(e) {}
      });
      
      // Try to get article content
      let content = '';
      const article = root.querySelector('article') || 
                    root.querySelector('.article') || 
                    root.querySelector('.post') || 
                    root.querySelector('[role="main"]') || 
                    root.querySelector('main');
                    
      if (article) {
        content = article.innerText || article.textContent || '';
      } else {
        // Fallback to paragraphs
        const paragraphs = root.querySelectorAll('p');
        content = Array.from(paragraphs).map(p => p.innerText || p.textContent || '').join('\\n\\n');
        
        // If still no content, get all text
        if (!content.trim()) {
          // Get all text nodes directly
          const walker = document.createTreeWalker(
            root,
            NodeFilter.SHOW_TEXT,
            null,
            false
          );
          
          let textNodes = [];
          let node;
          while (node = walker.nextNode()) {
            const text = node.nodeValue.trim();
            if (text && text.length > 20) { // Only consider substantial text
              textNodes.push(text);
            }
          }
          
          content = textNodes.join('\\n\\n');
          
          // Last resort: just get body text
          if (!content.trim()) {
            content = root.innerText || root.textContent || '';
          }
        }
      }
      
      // Process content to make it more TTS-friendly
      content = content
        .replace(/\\s+/g, ' ')                 // Replace multiple spaces with single space
        .replace(/\\n+/g, '\\n')               // Replace multiple newlines with single newline
        .replace(/([.!?])\\s+/g, '$1\\n')      // Add newlines after sentences for TTS pausing
        .replace(/([\\w])- ([\\w])/g, '$1$2')  // Fix hyphenated words
        .trim();
      
      // Get the title and image
      const title = document.title || '';
      
      // Find main image
      let imageUrl = '';
      const ogImage = document.querySelector('meta[property="og:image"]');
      if (ogImage && ogImage.content) {
        imageUrl = ogImage.content;
      } else {
        const firstImg = document.querySelector('article img, .post img, main img');
        if (firstImg && firstImg.src) {
          imageUrl = firstImg.src;
        }
      }
      
      // Combine data
      const result = {
        title: title,
        content: content,
        imageUrl: imageUrl
      };
      
      // Send data back to React Native
      window.ReactNativeWebView.postMessage(JSON.stringify(result));
    } catch (error) {
      // Send error information back
      window.ReactNativeWebView.postMessage(JSON.stringify({
        error: 'Error extracting content: ' + error.message
      }));
    }
  }
  
  // Run after a delay to ensure the page is fully loaded
  setTimeout(extractMainContent, 1500);
})();
`;
