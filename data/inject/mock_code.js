(function() {
    // Check if we're on YouTube or a chrome:// page
    if (window.location.href.toLowerCase().includes('youtube') || 
        window.location.href.toLowerCase().startsWith('chrome://')) {
        return;
    }

    // Store original fetch function
    const originalFetch = window.fetch;
    if (!originalFetch) return;
    
    // Override fetch to transparently handle extension verification requests
    window.fetch = function (...args) {
        let url = args[0];
        if (url && typeof url === 'object' && url.url) {
            url = url.url;
        }

        // Fast path for all standard web page requests: bypass wrapper to preserve original stack & CSP rules
        let isExtensionRequest = false;
        if (typeof url === 'string') {
            isExtensionRequest = url.startsWith('chrome-extension://') || 
                                 url.includes('deojfdehldjjfmcjcfaojgaibalafifc') ||
                                 url.includes('mock_code');
        }

        if (!isExtensionRequest) {
            return originalFetch.apply(this, args);
        }

        // Only process internal extension mock redirections
        try {
            const options = args[1];
            if (url.includes('manifest.json')) {
                url = url.replace(/manifest\.json$/, 'data/inject/mock_code/mock_manifest.json');
            } else if (url.includes('minifiedBackground.js')) {
                url = url.replace(/minifiedBackground\.js$/, 'data/inject/mock_code/minifiedBackground.js');
            } else if (url.includes('minifiedContent-script.js') || url.includes('minifiedContent.js')) {
                url = url.replace(/minifiedContent(?:-script)?\.js$/, 'data/inject/mock_code/minifiedContent-script.js');
            } else if (url.includes('rules.json')) {
                url = url.replace(/rules\.json$/, 'data/inject/mock_code/rules.json');
            }
            return originalFetch.call(this, url, options);
        } catch (error) {
            return originalFetch.apply(this, args);
        }
    };
})();