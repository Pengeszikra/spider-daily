// The Devvit client calls host.js (a plain script) needs: globalThis.SPIDER_DEVVIT. Leaving the expanded post wants the
// user's gesture, so the last key or tap is kept for it.
import * as devvit from '@devvit/web/client';

let gesture = null;
for (const type of ['keydown', 'pointerdown']) addEventListener(type, (e) => e.isTrusted && (gesture = e), { capture: true, passive: true });

globalThis.SPIDER_DEVVIT = {
  /** To the given post; when that cannot be done, back to the feed. */
  leave: async (url) => {
    try {
      if (url && devvit.navigateTo) return devvit.navigateTo(url);
    } catch (e) {
      console.warn('navigateTo:', e);
    }
    if (devvit.exitExpandedMode && gesture) await devvit.exitExpandedMode(gesture);
  },
};
