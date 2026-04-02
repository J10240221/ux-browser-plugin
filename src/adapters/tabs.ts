export type ActiveTab = {
  url?: string | null;
};

export async function getActiveTab(): Promise<ActiveTab | null> {
  return await new Promise((resolve) => {
    chrome.tabs.query(
      {
        active: true,
        currentWindow: true
      },
      (tabs) => {
        resolve(tabs[0] ?? null);
      }
    );
  });
}
