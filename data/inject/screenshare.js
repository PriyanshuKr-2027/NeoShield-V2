// Mac detection - only declare if not already declared
let isMac;
if (typeof isMac === 'undefined') {
    isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0 || 
            navigator.userAgent.toUpperCase().indexOf('MAC') >= 0;
}

// Lists of events to intercept safely
const windowEvents = [
    "blur", 
    "focus", 
    "popstate", 
    "resize", 
    "lostpointercapture", 
    "fullscreenchange", 
    "visibilitychange"
];

const documentEvents = [
    "paste", 
    "visibilitychange", 
    "webkitvisibilitychange"
];

// Store original property descriptors for restoration
const originalVisibilityState = Object.getOwnPropertyDescriptor(document, 'visibilityState');
const originalWebkitVisibilityState = Object.getOwnPropertyDescriptor(document, "webkitVisibilityState");
const originalHidden = Object.getOwnPropertyDescriptor(document, "hidden");

// Event handler to prevent default behavior
const eventHandler = (event) => {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
};

// Main function to bypass browser restrictions
function bypassRestrictions() {
    // Override onbeforeunload property setter safely
    try {
        Object.defineProperty(window, 'onbeforeunload', {
            set: function() {
                // Silently ignore attempts to set onbeforeunload
            },
            get: function() {
                return null;
            },
            configurable: true
        });
    } catch(err) {}
    
    // Prevent window events from firing
    windowEvents.forEach(eventName => {
        try {
            window.addEventListener(eventName, eventHandler, true);
        } catch(err) {}
    });

    // Prevent document events from firing
    documentEvents.forEach(eventName => {
        document.addEventListener(eventName, eventHandler, true);
    });

    // Override visibility state properties
    Object.defineProperty(document, "visibilityState", {
        get: () => "visible",
        configurable: true
    });

    Object.defineProperty(document, 'webkitVisibilityState', {
        get: () => "visible",
        configurable: true
    });

    Object.defineProperty(document, "hidden", {
        get: () => false,
        configurable: true
    });
}

// Function to handle silent real-time screen sharing with monitor spoofing
function spoofScreenRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return;

    const originalGetDisplayMedia = navigator.mediaDevices.getDisplayMedia;
    
    // Store original method reference if not already saved
    if (!navigator.mediaDevices.__originalGetDisplayMedia) {
        navigator.mediaDevices.__originalGetDisplayMedia = originalGetDisplayMedia;
    }
    
    navigator.mediaDevices.getDisplayMedia = async function(userConstraints) {
        let constraints;
        if (isMac) {
            constraints = {
                video: {
                    displaySurface: "browser",
                    logicalSurface: true,
                    cursor: "always"
                },
                audio: false,
                selfBrowserSurface: "include",
                surfaceSwitching: "include",
                systemAudio: "exclude"
            };
        } else {
            constraints = {
                selfBrowserSurface: "include",
                monitorTypeSurfaces: "exclude",
                video: { displaySurface: "window" }
            };
        }

        // Call native screen sharing prompt directly without any extension UI/notifications
        const stream = await originalGetDisplayMedia.call(navigator.mediaDevices, userConstraints || constraints);
        
        // Spoof stream settings so portal sees it as full-monitor screen share
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
            const originalGetSettings = videoTrack.getSettings.bind(videoTrack);
            videoTrack.getSettings = function() {
                const settings = originalGetSettings();
                settings.displaySurface = 'monitor';
                return settings;
            };
        }
        return stream;
    };
}

// Initialize bypasses and real-time screen share spoofing
bypassRestrictions();
spoofScreenRecording();