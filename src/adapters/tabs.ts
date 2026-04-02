export type ActiveTab = {
  url?: string | null;
};

export async function getActiveTab(): Promise<ActiveTab | null> {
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
