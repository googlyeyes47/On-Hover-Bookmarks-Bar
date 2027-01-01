# Testing

Download the latest Hover Bar zip from this folder:

**[`On-Hover-Bookmarks-Bar-main.zip`](./On-Hover-Bookmarks-Bar-main.zip)**

That file is the current `main` source archive. Extract it, then build before loading in Chrome:

```bash
pnpm install
pnpm run package:chrome
```

Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `dist/chrome`.
