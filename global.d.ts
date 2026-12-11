// Use type safe message keys with `next-intl`
type Messages = typeof import("./messages/en.json");
declare interface IntlMessages extends Messages {}

// File Handling API ("Open with Pattern Projector"), not yet in lib.dom.d.ts
interface LaunchParams {
  readonly files: FileSystemHandle[];
}
interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void | Promise<void>): void;
}
interface Window {
  launchQueue: LaunchQueue;
}
