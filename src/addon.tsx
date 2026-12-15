import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AddonContext, AddonEnableFunction } from "@wealthfolio/addon-sdk";
import { BondsPage } from "./pages/BondsPage";
import { runSync } from "./lib/sync";

const ADDON_ID = "polish-treasury-bonds";
const STARTUP_DELAY_MS = 5_000;

// The host mounts the route component itself, without the addon context, so keep it here.
let addonCtx: AddonContext | undefined;

const AddonRoute = () => (
  <QueryClientProvider client={addonCtx!.api.query.getClient() as QueryClient}>
    <BondsPage ctx={addonCtx!} />
  </QueryClientProvider>
);

async function syncOnStartup(ctx: AddonContext) {
  try {
    const { result } = await runSync(ctx.api);
    if (result.written) {
      ctx.api.logger.info(`Polish treasury bonds: ${result.written} quotes written`);
      ctx.api.toast.success(`Obligacje skarbowe: zapisano kursów: ${result.written}`);
    }
    if (result.coupons.length) {
      ctx.api.toast.info(
        `Obligacje skarbowe: kupony COI do zapisania: ${result.coupons.length} (szczegóły na stronie dodatku)`,
      );
    }
    if (result.errors.length) {
      for (const error of result.errors) ctx.api.logger.warn(error);
      const more = result.errors.length > 1 ? ` (+${result.errors.length - 1})` : "";
      ctx.api.toast.warning(`Obligacje skarbowe: ${result.errors[0]}${more}`);
    }
  } catch (error) {
    ctx.api.logger.error(`Polish treasury bonds: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const enable: AddonEnableFunction = (ctx) => {
  addonCtx = ctx;

  // Registered at runtime (not under "contributes" in manifest.json) so that the addon is loaded
  // at startup and brings prices up to date without its page being opened.
  ctx.router.add({ id: ADDON_ID, path: `/addons/${ADDON_ID}`, component: AddonRoute });
  const sidebar = ctx.sidebar.addItem({
    id: ADDON_ID,
    label: "Obligacje skarbowe",
    icon: "bank",
    route: `/addons/${ADDON_ID}`,
    order: 100,
  });

  const timer = setTimeout(() => void syncOnStartup(ctx), STARTUP_DELAY_MS);

  ctx.onDisable(() => {
    clearTimeout(timer);
    sidebar.remove();
    addonCtx = undefined;
  });
};

export default enable;
