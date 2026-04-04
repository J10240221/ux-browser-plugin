export type ActiveTab = {
  url?: string | null;
};

// Returns the current window's active tab, or null when no tab is available.
export async function getCurrentWindowActiveTab(): Promise<ActiveTab | null> {
  return await new Promise((resolve, reject) => {
    chrome.tabs.query(
      {
        active: true,
        currentWindow: true
      },
      (tabs) => {
        const error = chrome.runtime.lastError;
        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve(tabs[0] ?? null);
      }
    );
  });
}
