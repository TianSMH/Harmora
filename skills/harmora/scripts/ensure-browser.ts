import { ensureBrowser } from "@remotion/renderer";

async function main() {
  await ensureBrowser({
    onBrowserDownload: () => {
      console.log("[harmora] Downloading headless Chromium for Remotion...");
      return {
        version: null,
        onProgress: ({ percent }) => {
          if (Math.round(percent * 100) % 25 === 0) {
            process.stdout.write(`.`);
          }
        },
      };
    },
  });
  console.log("\n[harmora] Remotion browser is ready.");
}

main().catch((err) => {
  console.error("[harmora] Failed to ensure browser:", err);
  process.exit(1);
});
