// Use shared isMac variable if it exists, otherwise declare it
if (typeof window.isMac === 'undefined') {
    window.isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0 || 
                   navigator.userAgent.toUpperCase().indexOf('MAC') >= 0;
}

// Auto-answering mechanism
(function () {
  let editor;
  let codeLines = [];

  // Universal Editor Finder supporting focused element, Ace, Monaco, CodeMirror, Textarea, ContentEditable
  function findAnswerEditor() {
    const activeEl = document.activeElement;

    // 0. Check if activeElement is an Ace editor
    if (activeEl && typeof window.ace !== 'undefined') {
      try {
        const aceContainer = activeEl.closest('.ace_editor') || activeEl;
        if (aceContainer && aceContainer.classList && aceContainer.classList.contains('ace_editor')) {
          const ed = window.ace.edit(aceContainer);
          if (!ed.getReadOnly()) {
            return {
              type: 'ace',
              getValue: () => ed.getValue(),
              setValue: (val) => { ed.setValue(val); ed.clearSelection(); ed.navigateFileEnd(); }
            };
          }
        }
      } catch(e) {}
    }

    // 1. Check if activeElement is input / textarea / contenteditable
    if (activeEl && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT' || activeEl.isContentEditable)) {
      if (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT') {
        return {
          type: 'input',
          getValue: () => activeEl.value || '',
          setValue: (val) => {
            activeEl.value = val;
            activeEl.selectionStart = activeEl.selectionEnd = val.length;
            activeEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };
      } else if (activeEl.isContentEditable) {
        return {
          type: 'contenteditable',
          getValue: () => activeEl.innerText || '',
          setValue: (val) => {
            activeEl.innerText = val;
            activeEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };
      }
    }

    // 2. Try Ace Editor
    const aceEl = document.querySelector('[aria-labelledby="editor-answer"]') || document.querySelector('.ace_editor');
    if (aceEl && typeof window.ace !== 'undefined') {
      try {
        const ed = window.ace.edit(aceEl);
        if (!ed.getReadOnly()) {
          return {
            type: 'ace',
            getValue: () => ed.getValue(),
            setValue: (val) => { ed.setValue(val); ed.clearSelection(); ed.navigateFileEnd(); }
          };
        }
      } catch(e) {}
    }

    // 3. Try Monaco Editor (LeetCode, HackerRank, CodeChef, VS Code Web)
    if (typeof window.monaco !== 'undefined' && window.monaco.editor) {
      try {
        const editors = window.monaco.editor.getEditors();
        if (editors && editors.length > 0) {
          const ed = editors[0];
          return {
            type: 'monaco',
            getValue: () => ed.getValue(),
            setValue: (val) => {
              ed.setValue(val);
              const model = ed.getModel();
              if (model) {
                const lastLine = model.getLineCount();
                const maxCol = model.getLineMaxColumn(lastLine);
                ed.setPosition({ lineNumber: lastLine, column: maxCol });
              }
            }
          };
        }
      } catch(e) {}
    }

    // 4. Try CodeMirror 5
    const cmEl = document.querySelector('.CodeMirror');
    if (cmEl && cmEl.CodeMirror) {
      try {
        const cm = cmEl.CodeMirror;
        return {
          type: 'codemirror',
          getValue: () => cm.getValue(),
          setValue: (val) => { cm.setValue(val); cm.setCursor(cm.lineCount(), 0); }
        };
      } catch(e) {}
    }

    // 5. Fallback: Any textarea / contenteditable on the page
    const target = document.querySelector('textarea, [contenteditable="true"]');
    if (target) {
      if (target.tagName === 'TEXTAREA') {
        return {
          type: 'textarea',
          getValue: () => target.value,
          setValue: (val) => {
            target.value = val;
            target.selectionStart = target.selectionEnd = val.length;
            target.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };
      } else if (target.isContentEditable) {
        return {
          type: 'contenteditable',
          getValue: () => target.innerText,
          setValue: (val) => {
            target.innerText = val;
            target.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };
      }
    }

    return null;
  }

  let charIndex = 0;
  let lineIndex = 0;
  let currentCode = ""; // Store the current question's complete code
  let typedAccumulatedText = ""; // Accumulative text state to prevent auto-bracket and cascading indent bugs
  let isTyping = false; // Flag to track if currently typing
  let typingInitialized = false; // Flag to track if Cmd+Shift+T was pressed first
  let lastQuestionNumber = null; // Track the last question number to detect changes

  // Function to detect question changes and reset typing state
  function checkForQuestionChange() {
    const questionElement = document.querySelector("#content-left > content-left > div > div.t-h-full > testtaking-question > div > div.t-flex.t-items-center.t-justify-between.t-whitespace-nowrap.t-px-10.t-py-8.lg\\:t-py-8.lg\\:t-px-20.t-bg-primary\\/\\[0\\.1\\].t-border-b.t-border-solid.t-border-b-neutral-2.t-min-h-\\[30px\\].lg\\:t-min-h-\\[35px\\].ng-star-inserted > div:nth-child(1) > div > div");
    
    if (questionElement) {
      const questionText = questionElement.textContent;
      const match = questionText.match(/Question No : (\d+) \/ \d+/);
      const currentQuestionNumber = match ? match[1] : null;
      
      // If question changed, reset typing state
      if (currentQuestionNumber && currentQuestionNumber !== lastQuestionNumber) {
        lastQuestionNumber = currentQuestionNumber;
        isTyping = false;
        typingInitialized = false;
        typedAccumulatedText = "";
        
        const found = findAnswerEditor();
        if (found) editor = found;
      }
    }
  }

  // Safety Abort Protocol for Autotyping & Notifications
  function purgeAllToasts() {
    try {
      document.querySelectorAll('.neopass-toast, #neopass-toast, .toast-container, [id*="np-toast"], [class*="np-toast"], [id*="lwys-toast"]').forEach(el => el.remove());
    } catch(e) {}
  }

  function abortAutotypingAndPurgeToasts(reason = 'User physical activity') {
    if (isTyping || typingInitialized) {
      console.log(`[Safety Abort Protocol] ${reason} detected! Immediately aborting autotyping & purging notifications.`);
      isTyping = false;
      typingInitialized = false;
      typedAccumulatedText = "";
      purgeAllToasts();
    }
  }

  // Global physical user activity listeners
  (function initSafetyAbortListeners() {
    const onPhysicalUserActivity = (event) => {
      // Ignore modifier keypresses (Alt, Ctrl, Shift, Meta) and shortcut keys (Alt+T, Alt+H, Ctrl+.)
      if (event.type === 'keydown') {
        if (['Alt', 'Control', 'Shift', 'Meta'].includes(event.key)) return;
        if (event.altKey && (event.code === 'KeyT' || event.code === 'KeyH')) return;
        if (event.ctrlKey && event.code === 'Period') return;
      }

      if (isTyping) {
        abortAutotypingAndPurgeToasts(`Physical user ${event.type}`);
      }
    };

    // Listen only for deliberate user actions (mousedown, click, keydown) - NOT subtle mousemove drift
    const events = ['mousedown', 'click', 'dragstart', 'keydown'];
    events.forEach(evt => {
      window.addEventListener(evt, onPhysicalUserActivity, { capture: true, passive: true });
    });
  })();

  // Check for question changes periodically
  setInterval(checkForQuestionChange, 500);
  
  // Gaussian random delay calculator for humanized typing speed (mean ~110ms, stddev ~30ms)
  function getGaussianDelay(baseMean = 110, stdDev = 30) {
    let u1 = 0, u2 = 0;
    while (u1 === 0) u1 = Math.random();
    while (u2 === 0) u2 = Math.random();
    const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    const delay = Math.round(baseMean + z * stdDev);
    return Math.max(65, Math.min(220, delay));
  }

  // Function to type the next character with humanized delays
  function typeNextCharacter() {
    if (!isTyping || !editor) return;

    if (lineIndex < codeLines.length) {
      const currentLine = codeLines[lineIndex];

      if (currentLine.trim().startsWith("//")) {
        lineIndex++;
        charIndex = 0;
        setTimeout(typeNextCharacter, 150);
        return;
      }

      if (charIndex < currentLine.length) {
        const currentChar = currentLine[charIndex];

        // Human thinking pause before starting complex code logic (1.5s - 2.8s pause on key statements)
        if (charIndex === 0) {
          const lineTrimmed = currentLine.trim();
          if (/^(def|class|function|for|while|if|else|return|try|catch|public|private|static|int|void|switch)/i.test(lineTrimmed)) {
            const thinkingDelay = Math.floor(Math.random() * 1300 + 1500);
            typedAccumulatedText += currentChar;
            editor.setValue(typedAccumulatedText);
            charIndex++;
            setTimeout(typeNextCharacter, thinkingDelay);
            return;
          }
        }

        // Standard keystroke insertion using strict accumulative text
        typedAccumulatedText += currentChar;
        editor.setValue(typedAccumulatedText);
        charIndex++;

        // Calculate contextual pause based on character typed
        let nextDelay = getGaussianDelay(110, 30);
        if (currentChar === ';' || currentChar === '{' || currentChar === '}') {
          nextDelay += Math.floor(Math.random() * 350 + 250); // Pause on line/block ends
        } else if (currentChar === ',' || currentChar === '(' || currentChar === ')') {
          nextDelay += Math.floor(Math.random() * 120 + 80);
        }

        setTimeout(typeNextCharacter, nextDelay);
      } else {
        typedAccumulatedText += "\n";
        editor.setValue(typedAccumulatedText);
        lineIndex++;
        charIndex = 0;
        setTimeout(typeNextCharacter, getGaussianDelay(250, 60)); // Pause slightly on newline
      }
    } else {
      isTyping = false;
      typingInitialized = false; // Reset initialization when typing is complete
    }
  }

  // Receive storage sync from content.js (Isolated World)
  window.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'NEOPASS_STORAGE_SYNC') {
      if (event.data.neoPassClipboard) {
        window.neoPassClipboard = event.data.neoPassClipboard;
        window.neoPassLastGeneratedCode = event.data.neoPassClipboard;
      }
      if (event.data.ultraStealth !== undefined) {
        window.ultraStealth = event.data.ultraStealth;
      }
    }
  });

  // Event listener for keyboard shortcuts
  document.addEventListener("keydown", async function (event) {
    // Always check for question changes before handling shortcuts
    checkForQuestionChange();
    
    // Handle backspace or any manual keypress during typing to immediately abort
    if (isTyping && (event.key === "Backspace" || event.key === "Escape")) {
      console.log('[exam.js] Typing sequence aborted by user keypress:', event.key);
      isTyping = false;
      typingInitialized = false;
      return;
    }

  // Alt+H: Toggle Ultra-Stealth Mode (100% invisible mode - disables all visual dots)
  const primaryModifierH = event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey &&
                           (event.code === "KeyH" || (event.key && event.key.toLowerCase() === 'h'));
  if (primaryModifierH) {
    event.preventDefault();
    window.ultraStealth = !window.ultraStealth;
    const newState = window.ultraStealth;
    // Brief pulse dot to indicate mode toggle (Purple = Ultra-Stealth ON, Green = Normal)
    const pulse = document.createElement('div');
    pulse.style.position = 'fixed';
    pulse.style.bottom = '24px';
    pulse.style.right = '24px';
    pulse.style.width = '10px';
    pulse.style.height = '10px';
    pulse.style.borderRadius = '50%';
    pulse.style.backgroundColor = newState ? '#a855f7' : '#22c55e';
    pulse.style.boxShadow = newState ? '0 0 12px #a855f7' : '0 0 12px #22c55e';
    pulse.style.zIndex = '999999';
    document.body.appendChild(pulse);
    setTimeout(() => pulse.remove(), 600);
    return;
  }

  // Alt+T on Windows/Linux; Option+T on macOS.
  const primaryModifierT = event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey &&
                           (event.code === "KeyT" || (event.key && event.key.toLowerCase() === 't'));
  if (primaryModifierT) {
      event.preventDefault();
      
      // If already typing, toggle pause/continue
      if (typingInitialized && isTyping) {
        isTyping = false;
        console.log('[exam.js] Typing paused by Alt+T');
        return;
      }
      
      // If typing is initialized but paused, resume
      if (typingInitialized && !isTyping && currentCode) {
        if (lineIndex < codeLines.length) {
          isTyping = true;
          typeNextCharacter();
        }
        return;
      }

      // Read code to autotype from internal memory first
      let codeToType = window.neoPassClipboard || window.neoPassLastGeneratedCode || '';
      if (!codeToType) {
        window.dispatchEvent(new CustomEvent('NEOPASS_REQUEST_SYNC'));
        try {
          codeToType = await navigator.clipboard.readText();
        } catch(e) {}
      }

      if (codeToType) {
        console.log('[exam.js] Starting autotype of copied response on Alt+T, length:', codeToType.length);
        window._neopassStartTyping(codeToType);
      } else {
        console.log('[exam.js] No clipboard text found to autotype');
      }
      return;
    }
  });

  function fixCodeIndentation(codeText) {
    if (!codeText) return '';
    let lines = codeText.replace(/\r\n/g, '\n').replace(/\t/g, '    ').split('\n');
    while (lines.length > 0 && lines[0].trim() === '') lines.shift();
    while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
    if (lines.length === 0) return '';
    let minIndent = Infinity;
    for (let line of lines) {
      if (line.trim().length > 0) {
        let indent = line.search(/\S/);
        if (indent !== -1 && indent < minIndent) minIndent = indent;
      }
    }
    if (minIndent > 0 && minIndent !== Infinity) {
      lines = lines.map(line => line.trim().length > 0 ? line.slice(minIndent) : '');
    }
    return lines.map(l => l.trimEnd()).join('\n');
  }

  // Exposed for content.js to call via inline script injection (page context)
  window._neopassStartTyping = function(codeToType) {
    if (!codeToType) return;
    const cleanCode = fixCodeIndentation(codeToType);
    console.log('[exam.js] _neopassStartTyping called with normalized indentation, length:', cleanCode.length);
    const found = findAnswerEditor();
    if (found) {
      try {
        editor = found;
        currentCode = cleanCode;
        typedAccumulatedText = "";
        editor.setValue("");
        codeLines = currentCode.split("\n");
        charIndex = 0;
        lineIndex = 0;
        isTyping = true;
        typingInitialized = true;
        typeNextCharacter();
        console.log('[exam.js] Started humanized Gaussian typing sequence on editor type:', editor.type);
      } catch (error) {
        console.error('[exam.js] Error in _neopassStartTyping:', error);
      }
    } else {
      console.error('[exam.js] No editor found for typing');
    }
  };
})();
