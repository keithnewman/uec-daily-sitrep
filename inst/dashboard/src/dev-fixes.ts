// Development only. React's dev build logs each component render to the browser's
// performance timeline, and to do that it walks the component's props. React Aria
// passes collection nodes as props, and their `childNodes` getter deliberately
// throws. The walk then crashes React in the middle of a commit, which freezes
// controlled inputs such as the area picker after the first keystroke.
// React only does this logging when `console.timeStamp` exists, so hide it.
// Production builds don't contain the logging, so they are unaffected.
if (import.meta.env.DEV) {
  (console as { timeStamp?: unknown }).timeStamp = undefined;
}
