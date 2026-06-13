export {};

declare global {
  interface Window {
    sugarDesktop?: {
      getPlatform: () => Promise<string>;
    };
  }
}
